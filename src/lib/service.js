import { autoRepairInvoice, generateCiiXml, generateFacturXPdfA3, generateUblXml,
  inspectInput, parseInvoiceXml, parseOrdersCsv, validateEn16931 } from './facturlens.js';

export class InvoiceValidationError extends Error {
  constructor(report) {
    super('Generated invoice is invalid: ' + report.summary);
    this.name = 'InvoiceValidationError';
    this.report = report;
  }
}

export function invoiceFrom(input) {
  if (typeof input === 'string' || input instanceof Uint8Array || input instanceof ArrayBuffer) {
    return inspectInput(input).invoice;
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Expected XML, PDF bytes, or an InvoiceModel.');
  if (Object.hasOwn(input, 'xml')) return parseInvoiceXml(input.xml);
  const invoice = Object.hasOwn(input, 'invoice') ? input.invoice : input;
  if (!invoice || typeof invoice !== 'object' || !Array.isArray(invoice.lines)) {
    throw new TypeError('Expected an InvoiceModel with a lines array.');
  }
  return invoice;
}

export function serializeInvoice(invoice) {
  if (invoice.syntax === 'UBL') {
    const profile = ['PEPPOL', 'XRECHNUNG'].includes(invoice.profile) ? invoice.profile : 'EN16931';
    return generateUblXml(invoice, { profile });
  }
  return generateCiiXml(invoice);
}

export function repairInvoice(input) {
  const { repaired, fixes } = autoRepairInvoice(invoiceFrom(input));
  return { repaired, xml: serializeInvoice(repaired), fixes, validation: validateEn16931(repaired) };
}

export function generateOutput(invoice, format, options = {}) {
  let xml;
  let pdf;
  switch (format) {
    case 'facturx':
      // Validate the attachment before rendering a potentially large visual document.
      xml = generateCiiXml(invoice, { profile: options.profile ?? 'EN16931' });
      break;
    case 'cii':
      xml = generateCiiXml(invoice, options);
      break;
    case 'xrechnung':
      xml = options.syntax === 'UBL' ? generateUblXml(invoice, { profile: 'XRECHNUNG' }) :
        generateCiiXml(invoice, { profile: 'XRECHNUNG' });
      break;
    case 'ubl':
      xml = generateUblXml(invoice, options);
      break;
    default:
      throw new RangeError('Unsupported output format: ' + format);
  }
  const validation = validateEn16931(parseInvoiceXml(xml), { strictGerman: options.strictGerman });
  if (!validation.valid) throw new InvoiceValidationError(validation);
  if (format === 'facturx') pdf = generateFacturXPdfA3(invoice, options);
  return { xml, validation, ...pdf };
}

export function batchReport(csv, options = {}) {
  const format = options.format ?? 'cii';
  if (!['cii', 'xrechnung', 'ubl'].includes(format)) throw new RangeError('Batch format must be cii, xrechnung, or ubl.');
  const batch = parseOrdersCsv(csv, options);
  const invoices = batch.invoices.map(invoice => {
    const validation = validateEn16931(invoice, options);
    if (!validation.valid) return { id: invoice.id, invoice, validation, xml: null };
    try {
      const outputProfile = format === 'cii' && ['BASIC', 'EN16931', 'XRECHNUNG'].includes(options.profile) ? options.profile : undefined;
      const output = generateOutput(invoice, format, { ...options, profile: outputProfile });
      return { id: invoice.id, invoice, validation: output.validation, xml: output.xml };
    } catch (error) {
      if (!(error instanceof InvoiceValidationError)) throw error;
      return { id: invoice.id, invoice, validation: error.report, xml: null };
    }
  });
  const passed = invoices.filter(item => item.xml !== null).length;
  return {
    preset: batch.preset, warnings: batch.warnings,
    summary: { total: invoices.length, passed, failed: invoices.length - passed }, invoices,
  };
}

