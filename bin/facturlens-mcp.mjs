#!/usr/bin/env node
import { extractXmlFromPdfA3, validateEn16931 } from '../src/lib/facturlens.js';
import { batchReport, generateOutput, InvoiceValidationError, invoiceFrom, repairInvoice } from '../src/lib/service.js';

const text = description => ({ type: 'string', description });
const object = (properties, required = []) => ({ type: 'object', properties, required });
const xml = text('UN/CEFACT CII or OASIS UBL invoice XML');
const pdfBase64 = text('Base64-encoded PDF bytes');
const invoice = { type: 'object', description: 'FacturLens InvoiceModel' };
const options = { type: 'object', description: 'FacturLens output or CSV mapping options' };
const fromArgs = args => args.pdfBase64 ? decodePdf(args.pdfBase64) : args.xml ?? args.invoice;
const tool = (description, inputSchema, run) => ({ description, inputSchema, run });

function decodePdf(value) {
  if (typeof value !== 'string' || !value || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new TypeError('Expected base64-encoded PDF bytes.');
  }
  return Buffer.from(value, 'base64');
}

const definitions = new Map([
  ['validate_einvoice', tool('Validate invoice XML, hybrid PDF or a normalized invoice.', object({
    xml, pdfBase64, invoice, strictGerman: { type: 'boolean' },
  }), args => validateEn16931(invoiceFrom(fromArgs(args)), { strictGerman: args.strictGerman === true }))],
  ['extract_facturx_pdf', tool('Extract locally embedded invoice XML from a hybrid PDF.', object({ pdfBase64 }, ['pdfBase64']), args => {
    const result = extractXmlFromPdfA3(decodePdf(args.pdfBase64));
    if (result.error) throw new SyntaxError(result.error);
    return result;
  })],
  ['repair_einvoice', tool('Repair fixable invoice data and return XML with a fix audit trail.', object({ xml, pdfBase64, invoice }),
    args => repairInvoice(fromArgs(args)))],
  ['generate_einvoice', tool('Generate an invoice as CII, XRechnung, UBL, or base64 Factur-X PDF.', object({
    xml, pdfBase64, invoice, options, format: { type: 'string', enum: ['facturx', 'cii', 'xrechnung', 'ubl'] },
  }, ['format']), args => {
    const { pdfBytes, ...output } = generateOutput(invoiceFrom(fromArgs(args)), args.format, args.options);
    return pdfBytes ? { ...output, pdfBase64: Buffer.from(pdfBytes).toString('base64') } : output;
  })],
  ['batch_csv_to_einvoice', tool('Dry-run CSV orders and generate XML for valid invoices.', object({
    csv: text('Stripe, Shopify or generic order CSV'), options,
  }, ['csv']), args => batchReport(args.csv, args.options))],
]);
const published = [...definitions].map(([name, { description, inputSchema }]) => ({ name, description, inputSchema }));

const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
const content = (value, isError = false) => ({ content: [{ type: 'text', text: JSON.stringify(value) }], isError });

function dispatch(message) {
  if (Array.isArray(message)) {
    if (!message.length) return rpcError(null, -32600, 'Invalid Request');
    const results = message.map(dispatch).filter(result => result !== undefined);
    return results.length ? results : undefined;
  }
  if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return rpcError(null, -32600, 'Invalid Request');
  if (!Object.hasOwn(message, 'id')) return undefined;
  const { id, method, params } = message;
  if (method === 'initialize') {
    const supported = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];
    return rpcResult(id, { protocolVersion: supported.includes(params?.protocolVersion) ? params.protocolVersion : supported.at(-1),
      capabilities: { tools: {} }, serverInfo: { name: 'facturlens', version: '0.5.0' } });
  }
  if (method === 'ping') return rpcResult(id, {});
  if (method === 'tools/list') return rpcResult(id, { tools: published });
  if (method !== 'tools/call') return rpcError(id, -32601, 'Method not found');
  const definition = definitions.get(params?.name);
  if (!definition) return rpcError(id, -32602, 'Unknown tool');
  const args = params.arguments ?? {};
  if (typeof args !== 'object' || Array.isArray(args)) return rpcError(id, -32602, 'Tool arguments must be an object');
  try {
    return rpcResult(id, content(definition.run(args)));
  } catch (error) {
    const payload = { error: error.message };
    if (error instanceof InvoiceValidationError) payload.validation = error.report;
    return rpcResult(id, content(payload, true));
  }
}

const maxFrame = 16 * 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true });
let pending = Buffer.alloc(0);
let rejected = false;
const send = (message, framed) => {
  if (message === undefined) return;
  const data = JSON.stringify(message);
  process.stdout.write(framed ? 'Content-Length: ' + Buffer.byteLength(data) + '\r\n\r\n' + data : data + '\n');
};

function receive(frame, framed) {
  let message;
  try {
    message = JSON.parse(decoder.decode(frame));
  } catch (error) {
    send(rpcError(null, -32700, 'Parse error: ' + error.message), framed);
    return;
  }
  send(dispatch(message), framed);
}

function frameError(message, framed) {
  send(rpcError(null, -32700, message), framed);
  rejected = true;
  process.exitCode = 1;
  process.stdin.pause();
}

function readFrames() {
  while (pending.length) {
    const peek = pending.subarray(0, 15).toString().toLowerCase();
    if ('content-length:'.startsWith(peek) && peek.length < 15) return;
    if (peek === 'content-length:') {
      const ending = /\r?\n\r?\n/.exec(pending.subarray(0, 4096).toString('ascii'));
      if (!ending) {
        if (pending.length >= 4096) frameError('Content-Length header is too large', true);
        return;
      }
      const start = ending.index + ending[0].length;
      const header = pending.subarray(0, ending.index).toString('ascii');
      const lengths = [...header.matchAll(/^Content-Length:[ \t]*(\d+)[ \t]*\r?$/gim)];
      const length = Number(lengths[0]?.[1]);
      if (lengths.length !== 1 || !Number.isSafeInteger(length) || length < 1 || length > maxFrame) {
        frameError('Invalid Content-Length', true);
        return;
      }
      if (pending.length < start + length) return;
      receive(pending.subarray(start, start + length), true);
      pending = pending.subarray(start + length);
    } else {
      const end = pending.indexOf(10);
      if (end < 0) {
        if (pending.length > maxFrame) frameError('JSON line is too large', false);
        return;
      }
      if (end > maxFrame) {
        frameError('JSON line is too large', false);
        return;
      }
      const frame = pending.subarray(0, end);
      if (frame.toString().trim()) receive(frame, false);
      pending = pending.subarray(end + 1);
    }
  }
}

process.stdin.on('data', chunk => {
  if (rejected) return;
  pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
  readFrames();
});
process.stdin.on('end', () => {
  if (rejected || !pending.length) return;
  if (/^content-length:/i.test(pending.subarray(0, 15).toString())) frameError('Truncated Content-Length frame', true);
  else if (pending.toString().trim()) receive(pending, false);
});

