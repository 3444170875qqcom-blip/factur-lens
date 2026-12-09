import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { constants, deflateSync } from 'node:zlib';
import * as engine from '../src/lib/facturlens.js';
import worker from '../worker/index.js';

const { SAMPLES, extractXmlFromPdfA3, parseInvoiceXml, validateEn16931, inspectInput,
  autoRepairInvoice, generateCiiXml, generateUblXml, generateFacturXPdfA3, parseOrdersCsv,
  formatValidationMarkdown } = engine;
const factur = () => parseInvoiceXml(SAMPLES.validFacturXCiiXml);
const peppol = () => parseInvoiceXml(SAMPLES.validPeppolUblXml);
const german = () => autoRepairInvoice(parseInvoiceXml(SAMPLES.brokenXrechnungXml)).repaired;
const passes = (invoice, options) => {
  const report = validateEn16931(invoice, options);
  assert.deepEqual(report.errors, []);
  assert.equal(report.status, 'PASS');
  assert.ok(report.checkedRules >= 20);
};
const fails = (invoice, code, options) => {
  const report = validateEn16931(invoice, options);
  assert.equal(report.status, 'FAIL');
  assert.ok(report.errors.some(finding => finding.code === code), JSON.stringify(report.errors));
};
const request = (path, body, type = 'application/xml') => worker.fetch(new Request(
  'https://local.invalid' + path,
  body === undefined ? {} : { method: 'POST', body, headers: { 'Content-Type': type } }
));
const cli = (...args) => spawnSync(process.execPath, ['bin/facturlens.mjs', ...args], { encoding: 'utf8' });

test('Factur-X CII fixture validates and carries seller, line and tax data', () => {
  const invoice = factur();
  assert.equal(invoice.syntax, 'CII');
  assert.equal(invoice.seller.siret.length, 14);
  assert.ok(invoice.lines.length > 1);
  assert.ok(invoice.taxBreakdown.length > 1);
  passes(invoice);
});
test('PEPPOL UBL fixture validates with routing and payment details', () => {
  const invoice = peppol();
  assert.equal(invoice.syntax, 'UBL');
  assert.ok(invoice.seller.endpointId);
  assert.ok(invoice.buyer.endpointId);
  assert.ok(invoice.payment.iban);
  passes(invoice);
});
test('XRechnung 3.0 CII and UBL generation round trip', () => {
  for (const generate of [generateCiiXml, generateUblXml]) {
    const invoice = parseInvoiceXml(generate(german(), { profile: 'XRECHNUNG' }));
    assert.equal(invoice.profile, 'XRECHNUNG');
    assert.match(invoice.guidelineId, /xrechnung_3\.0/);
    passes(invoice, { strictGerman: true });
  }
});
for (const [name, mutate, code] of [
  ['invoice number', i => { i.id = ''; }, 'BR-02'],
  ['guideline', i => { i.guidelineId = ''; }, 'BR-01'],
  ['calendar date', i => { i.issueDate = '2025-02-29'; }, 'BR-03'],
  ['type', i => { i.typeCode = '999'; }, 'BR-04'],
  ['currency', i => { i.currency = 'ZZZ'; }, 'BR-05'],
  ['seller name', i => { i.seller.name = ''; }, 'BR-06'],
  ['buyer country', i => { i.buyer.address.country = 'ZZ'; }, 'BR-11'],
  ['line cardinality', i => { i.lines = []; }, 'BR-16'],
  ['sum of lines', i => { i.totals.lineTotal += 0.01; }, 'BR-CO-10'],
  ['tax basis', i => { i.totals.taxBasisTotal += 0.01; }, 'BR-CO-13'],
  ['gross total', i => { i.totals.grandTotal = (i.totals.grandTotal + 0.01).toFixed(2); }, 'BR-CO-15'],
  ['payable', i => { i.totals.duePayable += 0.01; }, 'BR-CO-16'],
  ['VAT amount', i => { i.taxBreakdown[0].taxAmount += 0.01; }, 'BR-S-08'],
  ['VAT basis', i => { i.taxBreakdown[0].basisAmount += 0.01; }, 'BR-S-08'],
  ['line extension', i => { i.lines[0].lineNetAmount += 0.01; }, 'BR-LINE-MATH'],
  ['IBAN checksum', i => { i.payment.iban = 'DE00370400440532013000'; }, 'IBAN-MOD97'],
  ['VAT IDs', i => { i.seller.vatId = 'FR12ABC345678'; }, 'VAT-FORMAT'],
  ['SIRET checksum', i => { i.seller.siret = '73282932000075'; }, 'SIRET-LUHN'],
]) {
  test('rejects invalid ' + name, () => {
    const invoice = factur();
    mutate(invoice);
    fails(invoice, code);
  });
}
test('rejects missing, malformed and wrong-checksum Leitweg IDs', () => {
  for (const value of ['', 'invalid', '04011000-12345ABCDEF-81']) {
    const invoice = german();
    invoice.buyerReference = value;
    invoice.leitwegId = value;
    fails(invoice, 'BR-DE-15');
  }
});
test('XRechnung publishes an advisory telephone finding separately from blocking errors', () => {
  const invoice = german();
  invoice.seller.phone = '12';
  const report = validateEn16931(invoice);
  assert.equal(report.status, 'WARN');
  assert.equal(report.valid, true);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(report.warnings.map(finding => finding.rule), ['BR-DE-27']);
});
test('rejects malformed XML, multiple roots, invalid entities and external DTDs', () => {
  for (const xml of ['<Invoice><ID></Invoice>', '<Invoice/><Invoice/>', '<Invoice>&bogus;</Invoice>',
    '<!DOCTYPE Invoice SYSTEM "https://local.invalid/evil"><Invoice/>',
    '<Invoice bad=no/>', '<Invoice><x:ID/></Invoice>']) {
    assert.throws(() => parseInvoiceXml(xml), /XML/i);
  }
});
test('parses equivalent prefixes, CDATA and numeric entities', () => {
  const xml = SAMPLES.validPeppolUblXml.replaceAll('cbc:', 'b:').replace('xmlns:cbc=', 'xmlns:b=')
    .replace(/<b:ID>[^<]+<\/b:ID>/, '<b:ID><![CDATA[PO<&]]>&#49;</b:ID>');
  assert.equal(parseInvoiceXml(xml).id, 'PO<&1');
});
test('repairs arithmetic, promotes explicit source payment/reference data and is idempotent', () => {
  const invoice = parseInvoiceXml(SAMPLES.brokenXrechnungXml);
  fails(invoice, 'BR-CO-15');
  fails(invoice, 'BR-DE-15');
  fails(invoice, 'IBAN-MOD97');
  const { repaired, fixes } = autoRepairInvoice(invoice);
  assert.notEqual(repaired, invoice);
  assert.ok(fixes.length >= 3);
  passes(repaired, { strictGerman: true });
  assert.deepEqual(autoRepairInvoice(repaired).fixes, []);
  assert.match(formatValidationMarkdown(validateEn16931(invoice)), /BR-CO-15/);
});
test('repair never invents an account or buyer reference', () => {
  const invoice = german();
  invoice.payment.iban = 'DE00370400440532013000';
  invoice.buyerReference = '';
  invoice.leitwegId = '';
  invoice.buyer.endpointId = '';
  const { repaired } = autoRepairInvoice(invoice);
  fails(repaired, 'IBAN-MOD97');
  fails(repaired, 'BR-DE-15');
});
for (const [label, sample, generate] of [
  ['CII to UBL', factur, generateUblXml], ['UBL to CII', peppol, generateCiiXml]
]) {
  test(label + ' preserves invoice number, cent totals and escaped item text', () => {
    const invoice = sample();
    invoice.lines[0].name = 'Café & <service> “München”';
    const parsed = parseInvoiceXml(generate(invoice));
    assert.equal(parsed.id, invoice.id);
    assert.equal(parsed.lines[0].name, invoice.lines[0].name);
    assert.deepEqual(parsed.totals, invoice.totals);
    passes(parsed);
  });
}
test('UBL credit note uses the credit note root and positive quantity', () => {
  const invoice = peppol();
  invoice.typeCode = '381';
  const xml = generateUblXml(invoice);
  assert.match(xml, /<CreditNote[ >]/);
  assert.match(xml, /<cbc:CreditedQuantity /);
  const parsed = parseInvoiceXml(xml);
  assert.equal(parsed.typeCode, '381');
  assert.deepEqual(parsed.lines, invoice.lines);
  passes(parsed);
});
test('PDF/A-3 attachment and XMP are linked, xref offsets are exact, round trip passes', () => {
  const pdf = generateFacturXPdfA3(factur());
  const text = Buffer.from(pdf.pdfBytes).toString('latin1');
  assert.match(text, /^%PDF-1\.7/);
  for (const marker of ['/AF [', '/EmbeddedFile', 'factur-x.xml', 'pdfaid:part', '/OutputIntents', '/FontFile2']) {
    assert.ok(text.includes(marker), marker);
  }
  const xref = Number(/startxref\n(\d+)/.exec(text)[1]);
  assert.equal(text.slice(xref, xref + 4), 'xref');
  for (const [index, entry] of [...text.slice(xref).matchAll(/^(\d{10}) 00000 n /gm)].entries()) {
    assert.ok(text.slice(Number(entry[1])).startsWith((index + 1) + ' 0 obj\n'));
  }
  assert.deepEqual(extractXmlFromPdfA3(pdf.pdfBytes), { xml: pdf.xml, filename: 'factur-x.xml', pdfA3Detected: true });
  const inspected = inspectInput(pdf.pdfBytes, pdf.fileName);
  assert.equal(inspected.extractedFileName, 'factur-x.xml');
  passes(inspected.invoice);
  writeFileSync(new URL('../samples/sample_facturx_pdfa3.pdf', import.meta.url), pdf.pdfBytes);
});
test('extracts a FlateDecode stream with an indirect length and alternate filename', () => {
  const xml = SAMPLES.validFacturXCiiXml;
  const packed = deflateSync(Buffer.from(xml));
  const pdf = Buffer.concat([
    Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Filespec /F (zugferd-invoice.xml) /EF << /F 2 0 R >> >>\nendobj\n' +
      '2 0 obj\n<< /Type /EmbeddedFile /Length 3 0 R /Filter [/FlateDecode] >>\nstream\r\n'),
    packed, Buffer.from('\r\nendstream\nendobj\n3 0 obj\n' + packed.length + '\nendobj\n%%EOF')
  ]);
  const result = extractXmlFromPdfA3(pdf);
  assert.equal(result.filename, 'zugferd-invoice.xml');
  assert.equal(result.xml, xml);
  assert.equal(result.pdfA3Detected, false);
});
test('plain PDF yields an explicit diagnostic', () => {
  const result = extractXmlFromPdfA3(Buffer.from('%PDF-1.7\n%%EOF'));
  assert.equal(result.xml, null);
  assert.match(result.error, /embedded/i);
});
test('PDF extraction handles compressed Filespec objects, UTF-16 filename and stored/fixed DEFLATE blocks', () => {
  const xml = SAMPLES.validFacturXCiiXml;
  const stored = deflateSync(xml, { level: 0 });
  const objectText = '4 0 << /Type /Filespec /UF <FEFF00780072006500630068006E0075006E0067002E0078006D006C> /EF << /UF 5 0 R >> >>';
  const objectStream = deflateSync(objectText, { strategy: constants.Z_FIXED });
  const xmp = deflateSync('<rdf:Description xmlns:z="http://www.aiim.org/pdfa/ns/id/" z:conformance="B" z:part="3"/>');
  const pdf = Buffer.concat([
    Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ' + objectStream.length + ' >>\nstream\n'),
    objectStream, Buffer.from('\nendstream\nendobj\n5 0 obj\n<< /Type /EmbeddedFile /Filter /FlateDecode /Length ' +
      stored.length + ' >>\nstream\n'),
    stored, Buffer.from('\nendstream\nendobj\n6 0 obj\n<< /Type /Metadata /Subtype /XML /Filter /FlateDecode /Length ' +
      xmp.length + ' >>\nstream\n'),
    xmp, Buffer.from('\nendstream\nendobj\n%%EOF'),
  ]);
  const bytes = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength);
  assert.deepEqual(extractXmlFromPdfA3(bytes), { xml, filename: 'xrechnung.xml', pdfA3Detected: true });
});
test('PDF extraction reports a corrupt zlib checksum without returning partial XML', () => {
  const data = deflateSync(SAMPLES.validFacturXCiiXml);
  data[data.length - 1] ^= 1;
  const pdf = Buffer.concat([
    Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /EmbeddedFile /F (factur-x.xml) /Filter /FlateDecode /Length ' +
      data.length + ' >>\nstream\n'),
    data, Buffer.from('\nendstream\nendobj\n%%EOF'),
  ]);
  const result = extractXmlFromPdfA3(pdf);
  assert.equal(result.xml, null);
  assert.match(result.error, /Adler-32/);
});
test('fractional prices, price base quantity, line allowances and payable rounding use exact cents', () => {
  const invoice = factur();
  invoice.lines = [{ id: '1', name: 'Usage', quantity: '3.5', unitCode: 'HUR', unitPrice: '4.56789', baseQuantity: 2,
    lineNetAmount: 0, adjustments: [{ charge: false, amount: 0.25, reason: 'Discount' }], vatCategory: 'S', vatRate: 20 }];
  invoice.adjustments = [];
  invoice.totals.prepaidAmount = 1;
  const { repaired } = autoRepairInvoice(invoice);
  assert.equal(repaired.lines[0].lineNetAmount, 7.74);
  assert.equal(repaired.totals.taxTotal, 1.55);
  assert.equal(repaired.totals.duePayable, 8.3);
  for (const generate of [generateCiiXml, generateUblXml]) passes(parseInvoiceXml(generate(repaired)));
});
test('large invoices paginate and preserve the final line in the attachment', () => {
  const invoice = factur();
  invoice.lines = Array.from({ length: 95 }, (_, index) => ({
    ...invoice.lines[0], name: 'Equipment service ' + (index + 1), id: String(index + 1),
  }));
  const { repaired } = autoRepairInvoice(invoice);
  const pdf = generateFacturXPdfA3(repaired);
  assert.ok([...Buffer.from(pdf.pdfBytes).toString('latin1').matchAll(/\/Type \/Page\b/g)].length >= 3);
  const extracted = inspectInput(pdf.pdfBytes);
  assert.equal(extracted.invoice.lines.at(-1).name, 'Equipment service 95');
  passes(extracted.invoice);
});
test('Stripe CSV groups repeated order IDs and computes dry-run totals', () => {
  const batch = parseOrdersCsv(SAMPLES.stripeOrdersCsv);
  assert.equal(batch.preset, 'stripe');
  assert.equal(batch.invoices.length, 2);
  assert.equal(batch.invoices[0].lines.length, 2);
  batch.invoices.forEach(invoice => passes(invoice));
});
test('Shopify continuation rows inherit order data and preserve quoted commas', () => {
  const batch = parseOrdersCsv('Name,Created at,Currency,Billing Name,Billing Country,Lineitem name,Lineitem quantity,Lineitem price,Tax 1 Name\r\n' +
    '#41,2026-01-18 09:00:00 +0100,EUR,Buyer,DE,"Café, 1 kg",2,1.55,VAT 19%\r\n' +
    '#41,,,,,Delivery,1,2.00,VAT 19%', { seller: factur().seller, dueDate: '2026-02-17' });
  assert.equal(batch.preset, 'shopify');
  assert.equal(batch.invoices.length, 1);
  assert.deepEqual(batch.invoices[0].lines.map(line => line.name), ['Café, 1 kg', 'Delivery']);
  assert.equal(batch.invoices[0].totals.grandTotal, 6.07);
  passes(batch.invoices[0]);
});
test('Worker health returns all five advertised standards', async () => {
  const response = await request('/health');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, service: 'facturlens-api', version: '0.5.0',
    standards: ['EN16931', 'Factur-X', 'ZUGFeRD-2.3', 'XRechnung-3.0', 'PEPPOL-UBL-2.1'] });
});
test('Worker validates XML, JSON and binary hybrid PDF via Fetch API', async () => {
  for (const [body, type] of [[SAMPLES.validFacturXCiiXml, 'application/xml'],
    [JSON.stringify({ xml: SAMPLES.validFacturXCiiXml }), 'application/json'],
    [generateFacturXPdfA3(factur()).pdfBytes, 'application/pdf']]) {
    const response = await request('/v1/validate', body, type);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal((await response.json()).status, 'PASS');
  }
});
test('Worker PDF returns an attachment that validates after binary extraction', async () => {
  const response = await request('/v1/generate/facturx', SAMPLES.validFacturXCiiXml);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/pdf');
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="invoice.pdf"');
  passes(inspectInput(await response.arrayBuffer()).invoice);
});
test('Worker UBL, XRechnung, repair and batch return usable output', async () => {
  const ubl = await request('/v1/generate/ubl', JSON.stringify(factur()), 'application/json');
  assert.equal(ubl.status, 200);
  passes(parseInvoiceXml(await ubl.text()));
  const xrechnung = await request('/v1/generate/xrechnung', JSON.stringify({ invoice: german() }), 'application/json');
  assert.equal(xrechnung.status, 200);
  passes(parseInvoiceXml(await xrechnung.text()));
  const repair = await request('/v1/repair', SAMPLES.brokenXrechnungXml);
  const data = await repair.json();
  assert.equal(repair.status, 200);
  assert.ok(data.fixes.length >= 3);
  passes(parseInvoiceXml(data.xml));
  const batch = await request('/v1/batch/csv', SAMPLES.stripeOrdersCsv, 'text/csv');
  assert.equal(batch.status, 200);
  const result = await batch.json();
  assert.equal(result.summary.passed, 2);
  result.invoices.forEach(item => passes(parseInvoiceXml(item.xml)));
});
test('Worker rejects malformed XML, oversized bodies and unknown routes', async () => {
  assert.equal((await request('/v1/validate', '<Invoice>')).status, 400);
  assert.equal((await request('/v1/validate', 'a'.repeat(9 * 1024 * 1024))).status, 413);
  assert.equal((await request('/unknown', 'a')).status, 404);
});
test('Worker preflight succeeds and invalid generation returns 422 with rule findings', async () => {
  const preflight = await worker.fetch(new Request('https://local.invalid/v1/validate', { method: 'OPTIONS' }));
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-methods'), /POST/);
  const invalid = await request('/v1/generate/xrechnung', SAMPLES.brokenXrechnungXml);
  assert.equal(invalid.status, 422);
  assert.ok((await invalid.json()).validation.errors.some(error => error.code === 'BR-DE-15'));
  const plain = await request('/v1/validate', Buffer.from('%PDF-1.7\n%%EOF'), 'application/pdf');
  assert.equal(plain.status, 400);
  assert.match((await plain.json()).error, /No embedded/);
});
test('CLI validate exits 0 on PASS and 1 on FAIL', () => {
  const valid = cli('validate', 'samples/valid_facturx_cii.xml', '--format', 'json');
  const invalid = cli('validate', 'samples/broken_xrechnung.xml', '--strict-de');
  assert.equal(valid.status, 0, valid.stderr);
  assert.equal(JSON.parse(valid.stdout).status, 'PASS');
  assert.equal(invalid.status, 1);
  assert.match(invalid.stdout, /BR-DE-15/);
});
test('CLI repairs, generates, extracts and converts via actual files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'facturlens-'));
  try {
    const repaired = join(dir, 'repair.xml');
    const converted = join(dir, 'ubl.xml');
    const pdf = join(dir, 'out.pdf');
    const extracted = join(dir, 'extracted.xml');
    for (const args of [
      ['repair', 'samples/broken_xrechnung.xml', '--out', repaired],
      ['convert', repaired, '--to', 'ubl', '--out', converted],
      ['generate', 'samples/stripe_eu_orders.csv', '--format', 'facturx', '--out', pdf],
      ['extract-pdf', pdf, '--out', extracted],
    ]) {
      const result = cli(...args);
      assert.equal(result.status, 0, result.stderr);
    }
    passes(parseInvoiceXml(readFileSync(converted, 'utf8')));
    passes(parseInvoiceXml(readFileSync(extracted, 'utf8')));
    const next = join(dir, 'out-002-in_202601002.pdf');
    assert.equal(inspectInput(readFileSync(next)).invoice.id, 'in_202601002');
  } finally {
    for (const entry of readdirSync(dir)) unlinkSync(join(dir, entry));
    rmdirSync(dir);
  }
});
const rpc = (id, method, params = {}) => ({ jsonrpc: '2.0', id, method, params });
test('MCP JSON lines initialize, list exactly five tools and validate real XML', () => {
  const messages = [rpc(1, 'initialize', { protocolVersion: '2024-11-05' }), rpc(2, 'tools/list'),
    rpc(3, 'tools/call', { name: 'validate_einvoice', arguments: { xml: SAMPLES.validFacturXCiiXml } })];
  const processResult = spawnSync(process.execPath, ['bin/facturlens-mcp.mjs'], {
    input: messages.map(message => JSON.stringify(message)).join('\n') + '\n', encoding: 'utf8'
  });
  assert.equal(processResult.status, 0, processResult.stderr);
  const [init, list, call] = processResult.stdout.trim().split('\n').map(JSON.parse);
  assert.equal(init.result.protocolVersion, '2024-11-05');
  assert.deepEqual(list.result.tools.map(tool => tool.name), ['validate_einvoice', 'extract_facturx_pdf',
    'repair_einvoice', 'generate_einvoice', 'batch_csv_to_einvoice']);
  assert.equal(JSON.parse(call.result.content[0].text).status, 'PASS');
});
test('MCP Content-Length honors UTF-8 byte counts and returns an extractable PDF', () => {
  const argument = JSON.stringify(rpc(1, 'tools/call', { name: 'generate_einvoice',
    arguments: { invoice: factur(), format: 'facturx' } }));
  const processResult = spawnSync(process.execPath, ['bin/facturlens-mcp.mjs'], {
    input: 'Content-Length: ' + Buffer.byteLength(argument) + '\r\n\r\n' + argument
  });
  assert.equal(processResult.status, 0, processResult.stderr.toString());
  const separator = processResult.stdout.indexOf('\r\n\r\n');
  const body = processResult.stdout.subarray(separator + 4);
  assert.equal(processResult.stdout.subarray(0, separator).toString(), 'Content-Length: ' + body.length);
  const payload = JSON.parse(JSON.parse(body).result.content[0].text);
  passes(inspectInput(Buffer.from(payload.pdfBase64, 'base64')).invoice);
});
test('browser engine entry is byte-identical to source', () => {
  assert.deepEqual(readFileSync('src/lib/facturlens.js'), readFileSync('landing/engine/facturlens.js'));
  for (const file of readdirSync('landing/engine')) {
    assert.deepEqual(readFileSync('src/lib/' + file), readFileSync('landing/engine/' + file), file);
  }
});

function parseStoredZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8');
  const files = new Map();
  const offsets = new Map();
  let pos = 0;
  while (pos + 4 <= bytes.length && view.getUint32(pos, true) === 0x04034b50) {
    const startOffset = pos;
    const flags = view.getUint16(pos + 6, true);
    const method = view.getUint16(pos + 8, true);
    const storedCrc = view.getUint32(pos + 14, true);
    const size = view.getUint32(pos + 18, true);
    const nameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    assert.equal(method, 0);
    assert.equal(flags & 0x0800, 0x0800);
    const name = decoder.decode(bytes.subarray(pos + 30, pos + 30 + nameLen));
    const dataStart = pos + 30 + nameLen + extraLen;
    const data = bytes.subarray(dataStart, dataStart + size);
    assert.equal(engine.crc32(data), storedCrc, name);
    files.set(name, data);
    offsets.set(name, { offset: startOffset, crc: storedCrc, size });
    pos = dataStart + size;
  }
  const cdStart = pos;
  let cdCount = 0;
  while (pos + 4 <= bytes.length && view.getUint32(pos, true) === 0x02014b50) {
    const cdCrc = view.getUint32(pos + 16, true);
    const cdSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    const expected = offsets.get(name);
    assert.ok(expected, 'central directory references existing file: ' + name);
    assert.equal(localOffset, expected.offset, 'central directory offset for ' + name);
    assert.equal(cdCrc, expected.crc, 'central directory crc for ' + name);
    assert.equal(cdSize, expected.size, 'central directory size for ' + name);
    pos += 46 + nameLen + extraLen + commentLen;
    cdCount++;
  }
  const cdSize = pos - cdStart;
  assert.equal(cdCount, files.size);
  assert.equal(pos, bytes.length - 22);
  assert.equal(view.getUint32(pos, true), 0x06054b50);
  assert.equal(view.getUint16(pos + 8, true), files.size);
  assert.equal(view.getUint16(pos + 10, true), files.size);
  assert.equal(view.getUint32(pos + 12, true), cdSize);
  assert.equal(view.getUint32(pos + 16, true), cdStart);
  return files;
}

test('buildZipArchive produces valid PKZIP store archives with IEEE CRC-32, case-insensitive deduplication, and sanitization', () => {
  // Known IEEE 802.3 CRC-32 test vector for ASCII "123456789"
  assert.equal(engine.crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const archive = engine.buildZipArchive([
    { name: '../unsafe/./Doc.txt', data: 'Hallo €19.00' },
    { name: 'unsafe/doc.txt', data: 'duplicate-case' },
    { name: 'bin/raw.bin', data: new Uint8Array([0, 1, 2, 255]) },
  ]);
  const extracted = parseStoredZip(archive);
  assert.deepEqual([...extracted.keys()], ['unsafe/Doc.txt', 'unsafe/doc-2.txt', 'bin/raw.bin']);
  assert.equal(new TextDecoder().decode(extracted.get('unsafe/Doc.txt')), 'Hallo €19.00');
  assert.equal(new TextDecoder().decode(extracted.get('unsafe/doc-2.txt')), 'duplicate-case');
  assert.deepEqual([...extracted.get('bin/raw.bin')], [0, 1, 2, 255]);
});

test('buildBatchExportZip packages validated Stripe CSV orders into Factur-X PDF/A-3 + XML + audit ZIP', () => {
  const result = engine.buildBatchExportZip(engine.SAMPLES.stripeOrdersCsv, { format: 'facturx' });
  assert.equal(result.summary.exported, 2);
  assert.equal(result.summary.failed, 0);
  const extracted = parseStoredZip(result.zipBytes);
  assert.ok(extracted.has('batch-audit-report.md'));
  assert.ok(extracted.has('invoices/in_202601001.pdf'));
  assert.ok(extracted.has('xml/in_202601001-facturx.xml'));
  assert.ok(extracted.has('invoices/in_202601002.pdf'));
  const roundtrip = engine.inspectInput(extracted.get('invoices/in_202601001.pdf'));
  assert.equal(roundtrip.invoice.id, 'in_202601001');
  assert.equal(roundtrip.validation.valid, true);
});

test('buildBatchExportZip supports UBL batch export and rejects unsupported formats', () => {
  const ublZip = engine.buildBatchExportZip(engine.SAMPLES.stripeOrdersCsv, { format: 'ubl' });
  assert.equal(ublZip.summary.exported, 2);
  const extracted = parseStoredZip(ublZip.zipBytes);
  const xmlText = new TextDecoder().decode(extracted.get('xml/in_202601001-ubl.xml'));
  assert.ok(xmlText.includes('urn:oasis:names:specification:ubl:schema:xsd:Invoice-2'));
  assert.throws(() => engine.buildBatchExportZip(engine.SAMPLES.stripeOrdersCsv, { format: 'invalid' }), RangeError);
});

