import { parseInvoiceXml, generateCiiXml, generateUblXml } from './xml.js';
import { validateEn16931 } from './rules.js';
import { extractXmlFromPdfA3, generateFacturXPdfA3 } from './pdf.js';
import { parseOrdersCsv } from './csv.js';
import { buildZipArchive } from './zip.js';

export { parseInvoiceXml, generateCiiXml, generateUblXml } from './xml.js';
export { validateEn16931, autoRepairInvoice } from './rules.js';
export { extractXmlFromPdfA3, generateFacturXPdfA3 } from './pdf.js';
export { parseOrdersCsv } from './csv.js';
export { SAMPLES } from './fixtures.js';
export { buildZipArchive, crc32 } from './zip.js';

export function inspectInput(input, fileName = '') {
  try {
    const pdf = typeof input !== 'string';
    const sourceType = pdf ? 'pdf' : 'xml';
    const extracted = pdf ? extractXmlFromPdfA3(input) : null;
    if (extracted?.error) throw new SyntaxError(extracted.error);
    const invoice = parseInvoiceXml(extracted?.xml ?? input);
    return {
      sourceType, extractedFileName: extracted?.filename ?? null, invoice, validation: validateEn16931(invoice),
    };
  } catch (error) {
    if (!fileName) throw error;
    throw new Error(fileName + ': ' + error.message, { cause: error });
  }
}

const markdownValue = value => String(value ?? '').replace(/[\r\n]+/g, ' ').replace(/[\\\x60<>&*_|]/g, '\\$&');

export function formatValidationMarkdown(report) {
  const rows = ['# FacturLens validation', '', '**' + markdownValue(report.summary) + '**', '',
    '- Profile: ' + markdownValue(report.profile), '- Syntax: ' + markdownValue(report.syntax),
    '- Rules checked: ' + report.checkedRules];
  for (const [title, findings] of [['Errors', report.errors], ['Warnings', report.warnings]]) {
    if (!findings.length) continue;
    rows.push('', '## ' + title, '');
    for (const item of findings) {
      const code = item.rule && item.rule !== item.code ? item.code + ' / ' + item.rule : item.code;
      rows.push('- **' + markdownValue(code) + '** ' + markdownValue(item.message) +
        (item.path ? ' (' + markdownValue(item.path) + ')' : ''));
    }
  }
  return rows.join('\n') + '\n';
}

export function buildBatchExportZip(csvText, options = {}) {
  const format = options.format ?? 'facturx';
  if (!['facturx', 'xrechnung', 'ubl'].includes(format)) {
    throw new RangeError('Batch ZIP format must be facturx, xrechnung, or ubl.');
  }
  const batch = parseOrdersCsv(csvText, options);
  const entries = [];
  const auditRows = [
    '# FacturLens Batch Compliance Export Audit',
    '',
    '- Preset: ' + markdownValue(batch.preset),
    '- Export format: ' + markdownValue(format),
    '- Source invoices: ' + batch.invoices.length,
    '',
  ];
  if (batch.warnings.length) {
    auditRows.push('## CSV Warnings', '');
    for (const warning of batch.warnings) auditRows.push('- ' + markdownValue(warning));
    auditRows.push('');
  }
  auditRows.push('## Invoice Results', '');

  let exported = 0;
  let failed = 0;
  const usedIdsLower = new Set();
  const safeCodeLabel = value => String(value ?? '').replace(/[\r\n`]+/g, ' ').trim();
  const uniqueSafeId = (rawId, index) => {
    const base = String(rawId || `invoice-${index + 1}`).replace(/[^a-z0-9._-]/gi, '_').slice(0, 80) || `invoice-${index + 1}`;
    let candidate = base;
    let suffix = 2;
    while (usedIdsLower.has(candidate.toLowerCase())) {
      candidate = `${base}-${suffix++}`;
    }
    usedIdsLower.add(candidate.toLowerCase());
    return candidate;
  };

  for (let i = 0; i < batch.invoices.length; i++) {
    const invoice = batch.invoices[i];
    const hasPeppolRouting = Boolean(
      (invoice.buyerReference || invoice.orderReference) &&
      invoice.seller?.endpoint?.id &&
      invoice.buyer?.endpoint?.id
    );
    const targetXml = format === 'ubl'
      ? generateUblXml(invoice, { profile: options.profile ?? (hasPeppolRouting ? 'PEPPOL' : 'EN16931') })
      : generateCiiXml(invoice, { profile: format === 'xrechnung' ? 'XRECHNUNG' : 'EN16931' });
    const parsed = parseInvoiceXml(targetXml);
    const report = validateEn16931(parsed, { strictGerman: format === 'xrechnung' });
    if (!report.valid) {
      failed++;
      const codes = report.errors.map(err => err.code).join(', ');
      auditRows.push(`- **SKIPPED** ${markdownValue(safeCodeLabel(invoice.id))} (${markdownValue(report.summary)}: ${markdownValue(codes)})`);
      continue;
    }
    exported++;
    const safeId = uniqueSafeId(invoice.id, i);
    if (format === 'facturx') {
      const pdf = generateFacturXPdfA3(invoice, { fileName: safeId });
      const pdfPath = `invoices/${pdf.fileName}`;
      const xmlPath = `xml/${safeId}-facturx.xml`;
      entries.push({ name: pdfPath, data: pdf.pdfBytes });
      entries.push({ name: xmlPath, data: pdf.xml });
      auditRows.push(`- **EXPORTED** ${markdownValue(safeCodeLabel(invoice.id))} -> ${markdownValue(pdfPath)} + ${markdownValue(xmlPath)} (${markdownValue(report.summary)})`);
    } else {
      const xmlName = `xml/${safeId}-${format}.xml`;
      entries.push({ name: xmlName, data: targetXml });
      auditRows.push(`- **EXPORTED** ${markdownValue(safeCodeLabel(invoice.id))} -> ${markdownValue(xmlName)} (${markdownValue(report.summary)})`);
    }
  }

  if (exported === 0) {
    throw new Error('No invoices in the CSV passed EN 16931 validation for ' + format + ' export.');
  }

  entries.push({ name: 'batch-audit-report.md', data: auditRows.join('\n') + '\n' });
  const zipBytes = buildZipArchive(entries, { date: options.date });
  const fileName = `facturlens-batch-${format}-${exported}-invoices.zip`;
  return {
    zipBytes,
    fileName,
    entries: entries.map(item => item.name),
    summary: {
      preset: batch.preset,
      format,
      total: batch.invoices.length,
      exported,
      failed,
      warnings: batch.warnings.length,
    },
  };
}
