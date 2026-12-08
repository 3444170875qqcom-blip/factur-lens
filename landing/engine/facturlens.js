import { parseInvoiceXml } from './xml.js';
import { validateEn16931 } from './rules.js';
import { extractXmlFromPdfA3 } from './pdf.js';

export { parseInvoiceXml, generateCiiXml, generateUblXml } from './xml.js';
export { validateEn16931, autoRepairInvoice } from './rules.js';
export { extractXmlFromPdfA3, generateFacturXPdfA3 } from './pdf.js';
export { parseOrdersCsv } from './csv.js';
export { SAMPLES } from './fixtures.js';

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

