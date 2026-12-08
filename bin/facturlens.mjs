#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';
import { extractXmlFromPdfA3, formatValidationMarkdown, parseOrdersCsv, validateEn16931 } from '../src/lib/facturlens.js';
import { generateOutput, InvoiceValidationError, invoiceFrom, repairInvoice } from '../src/lib/service.js';

const usage = [
  'facturlens validate <file.xml|pdf> [--strict-de] [--format md|json]',
  'facturlens repair <in.xml> --out <out.xml>',
  'facturlens generate <in.json|csv> --format facturx|cii|xrechnung|ubl --out <path>',
  'facturlens extract-pdf <in.pdf> [--out factur-x.xml]',
  'facturlens convert <in.xml> --to ubl|cii --out <out.xml>',
].join('\n');

const flagsByCommand = {
  validate: ['strict-de', 'format'], repair: ['out'], generate: ['format', 'out'],
  'extract-pdf': ['out'], convert: ['to', 'out'],
};

function flags(command, args) {
  const values = {};
  for (let i = 0; i < args.length; i++) {
    const match = /^--([a-z-]+)$/.exec(args[i]);
    const key = match?.[1];
    if (!flagsByCommand[command].includes(key) || Object.hasOwn(values, key)) {
      throw new SyntaxError('Unexpected or repeated option ' + args[i]);
    }
    if (key === 'strict-de') values[key] = true;
    else {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new SyntaxError('A value is required for --' + key);
      values[key] = value;
    }
  }
  return values;
}

function writeOut(path, data) {
  writeFileSync(path, data);
  process.stderr.write(path + '\n');
}

function run(args) {
  if (!args.length || args[0] === '--help' || args[0] === '-h') {
    process.stdout.write(usage + '\n');
    return 0;
  }
  const [command, file, ...rest] = args;
  if (!Object.hasOwn(flagsByCommand, command) || !file || file.startsWith('--')) throw new SyntaxError(usage);
  const opts = flags(command, rest);
  if (['repair', 'generate', 'convert'].includes(command) && !opts.out) throw new SyntaxError('--out is required.');
  if (command === 'validate') {
    const format = opts.format ?? 'md';
    if (!['md', 'json'].includes(format)) throw new SyntaxError('Validation format must be md or json.');
    const input = readFileSync(file);
    const pdf = extname(file).toLowerCase() === '.pdf' || input.subarray(0, 5).toString() === '%PDF-';
    const report = validateEn16931(invoiceFrom(pdf ? input : input.toString('utf8')), { strictGerman: opts['strict-de'] });
    process.stdout.write(format === 'json' ? JSON.stringify(report, null, 2) + '\n' : formatValidationMarkdown(report));
    return report.valid ? 0 : 1;
  }
  if (command === 'extract-pdf') {
    const extracted = extractXmlFromPdfA3(readFileSync(file));
    if (extracted.error) throw new SyntaxError(extracted.error);
    if (opts.out) writeOut(opts.out, extracted.xml);
    else process.stdout.write(extracted.xml + (extracted.xml.endsWith('\n') ? '' : '\n'));
    return 0;
  }
  const input = readFileSync(file, 'utf8');
  if (command === 'repair') {
    const output = repairInvoice(input);
    writeOut(opts.out, output.xml);
    process.stdout.write(JSON.stringify({ fixes: output.fixes, validation: output.validation }, null, 2) + '\n');
    return output.validation.valid ? 0 : 1;
  }
  if (command === 'convert') {
    if (!['ubl', 'cii'].includes(opts.to)) throw new SyntaxError('--to must be ubl or cii.');
    const output = generateOutput(invoiceFrom(input), opts.to, opts.to === 'cii' ? { profile: 'EN16931' } : {});
    writeOut(opts.out, output.xml);
    return 0;
  }
  if (!['facturx', 'cii', 'xrechnung', 'ubl'].includes(opts.format)) throw new SyntaxError('--format must be facturx, cii, xrechnung, or ubl.');
  const batch = extname(file).toLowerCase() === '.csv' ? parseOrdersCsv(input) : null;
  const invoices = batch ? batch.invoices : [invoiceFrom(JSON.parse(input))];
  if (!invoices.length) throw new SyntaxError(batch.warnings.join(' '));
  if (batch?.warnings.length) process.stderr.write(batch.warnings.join('\n') + '\n');
  const extension = extname(opts.out);
  const stem = extension ? opts.out.slice(0, -extension.length) : opts.out;
  const outputs = invoices.map((invoice, index) => {
    const output = generateOutput(invoice, opts.format);
    const suffix = String(index + 1).padStart(3, '0') + '-' + String(invoice.id).replace(/[^a-z\d_-]+/gi, '_').slice(0, 80);
    const path = index ? stem + '-' + suffix + (extension || (output.pdfBytes ? '.pdf' : '.xml')) : opts.out;
    return { path, data: output.pdfBytes ?? output.xml };
  });
  for (const { path, data } of outputs) writeOut(path, data);
  return 0;
}

try {
  process.exitCode = run(process.argv.slice(2));
} catch (error) {
  process.stderr.write(error.message + '\n');
  if (error instanceof InvoiceValidationError) process.stderr.write(formatValidationMarkdown(error.report));
  process.exitCode = 1;
}

