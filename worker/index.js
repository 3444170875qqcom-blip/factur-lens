import { validateEn16931 } from '../src/lib/facturlens.js';
import { batchReport, generateOutput, InvoiceValidationError, invoiceFrom, repairInvoice } from '../src/lib/service.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Expose-Headers': 'Content-Disposition',
  'Access-Control-Max-Age': '86400',
};
const maximumBody = 8 * 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true });
const paths = new Set(['/v1/validate', '/v1/repair', '/v1/generate/facturx', '/v1/generate/xrechnung', '/v1/generate/ubl', '/v1/batch/csv']);

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function reply(body, status, type, headers = {}) {
  return new Response(body, { status, headers: { ...cors, 'Content-Type': type, 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', ...headers } });
}
const json = (body, status = 200) => reply(JSON.stringify(body), status, 'application/json; charset=utf-8');

async function payload(request) {
  if (Number(request.headers.get('content-length')) > maximumBody) throw new RequestError(413, 'Request body exceeds 8 MiB.');
  if (!request.body) throw new RequestError(400, 'Request body is required.');
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > maximumBody) {
        await reader.cancel();
        throw new RequestError(413, 'Request body exceeds 8 MiB.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const mime = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (mime === 'application/pdf') return bytes;
  const text = decoder.decode(bytes);
  return mime === 'application/json' ? JSON.parse(text) : text;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (pathname === '/health' && request.method === 'GET') return json({
      ok: true, service: 'facturlens-api', version: '0.5.0',
      standards: ['EN16931', 'Factur-X', 'ZUGFeRD-2.3', 'XRechnung-3.0', 'PEPPOL-UBL-2.1'],
    });
    if (pathname !== '/health' && !paths.has(pathname)) return json({ error: 'Unknown endpoint.' }, 404);
    if (pathname === '/health' || request.method !== 'POST') {
      return reply(JSON.stringify({ error: 'Method not allowed.' }), 405, 'application/json; charset=utf-8',
        { Allow: pathname === '/health' ? 'GET, OPTIONS' : 'POST, OPTIONS' });
    }
    try {
      const input = await payload(request);
      if (pathname === '/v1/batch/csv') {
        const csv = typeof input === 'string' ? input : input?.csv;
        return json(batchReport(csv, input?.options));
      }
      if (pathname === '/v1/validate') {
        return json(validateEn16931(invoiceFrom(input), { strictGerman: url.searchParams.get('strictGerman') === 'true' || input?.strictGerman === true }));
      }
      if (pathname === '/v1/repair') return json(repairInvoice(input));
      const output = generateOutput(invoiceFrom(input), pathname.split('/').at(-1), input?.options);
      if (output.pdfBytes) return reply(output.pdfBytes, 200, 'application/pdf',
        { 'Content-Disposition': 'attachment; filename="invoice.pdf"' });
      return reply(output.xml, 200, 'application/xml; charset=utf-8');
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      if (error instanceof InvoiceValidationError) return json({ error: error.message, validation: error.report }, 422);
      if (error instanceof SyntaxError || error instanceof TypeError || error instanceof RangeError) return json({ error: error.message }, 400);
      return json({ error: 'Internal processing error.' }, 500);
    }
  },
};

