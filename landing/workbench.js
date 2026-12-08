import {
  SAMPLES, autoRepairInvoice, formatValidationMarkdown, generateCiiXml, generateFacturXPdfA3,
  generateUblXml, inspectInput, parseInvoiceXml, parseOrdersCsv, validateEn16931,
} from './engine/facturlens.js';

const element = id => document.getElementById(id);
const tabs = [...document.querySelectorAll('.fl-tab[data-mode]')];
const input = element('flInputText');
const output = element('flOutputCode');
const drop = element('flDropZone');
const picker = element('flFileInput');
const banner = element('flStatusBanner');
const findings = element('flFindingsList');
const summary = element('flSummaryView');
let activeMode = 'validate';
let inputText = '';
let copyText = '';
let revision = 0;
let timer;

const put = (node, value) => { if (node) node.textContent = value; };
const putId = (id, value) => put(element(id), value);
const on = (id, event, callback) => element(id)?.addEventListener(event, callback);
const status = (text, state = '') => {
  put(banner, text);
  if (banner) banner.dataset.status = state;
};
const localTime = (action, start, state) =>
  status(action + ' locally in ' + (performance.now() - start).toFixed(1) + ' ms · 0 bytes uploaded', state);

function outputText(text) {
  copyText = text;
  put(output, text);
}

function kpis(state, errors, warnings, total) {
  const statusNode = element('flKpiStatus');
  put(statusNode, state);
  if (statusNode) {
    statusNode.dataset.status = state;
    statusNode.classList.remove('pass', 'fail', 'warn');
    if (['PASS', 'FAIL', 'WARN'].includes(state)) statusNode.classList.add(state.toLowerCase());
  }
  putId('flKpiErrors', errors);
  putId('flKpiWarnings', warnings);
  putId('flKpiTotal', total);
}

function displayFindings(items, success) {
  if (!findings) return;
  const rows = items.map(item => {
    const row = document.createElement('div');
    row.className = 'finding ' + item.severity;
    row.dataset.severity = item.severity;
    const badge = document.createElement('span');
    badge.className = 'finding-code badge ' + item.severity;
    badge.textContent = item.code;
    row.append(badge, document.createTextNode(' ' + item.message));
    return row;
  });
  if (!rows.length && success) {
    const row = document.createElement('div');
    row.className = 'finding pass';
    row.textContent = success;
    rows.push(row);
  }
  findings.replaceChildren(...rows);
}

function renderTable(rows) {
  if (!summary) return;
  const table = document.createElement('table');
  const body = document.createElement('tbody');
  for (const [label, text] of rows) {
    const row = body.insertRow();
    const header = document.createElement('th');
    header.scope = 'row';
    header.textContent = label;
    row.append(header);
    row.insertCell().textContent = text ?? '—';
  }
  table.append(body);
  summary.replaceChildren(table);
}

function money(amount, currency) {
  if (amount == null || amount === '' || !Number.isFinite(Number(amount))) return '—';
  return Number(amount).toFixed(2) + (currency ? ' ' + currency : '');
}

function showInvoice(invoice, report) {
  const rows = [
    ['Invoice', invoice.id], ['Syntax / profile', invoice.syntax + ' / ' + invoice.profile],
    ['Issue / due date', [invoice.issueDate, invoice.dueDate].filter(Boolean).join(' / ')],
    ['Seller', [invoice.seller.name, invoice.seller.address?.country, invoice.seller.vatId].filter(Boolean).join(' · ')],
    ['Buyer', [invoice.buyer.name, invoice.buyer.address?.country].filter(Boolean).join(' · ')],
    ['Buyer reference', invoice.buyerReference || '—'],
    ...invoice.lines.slice(0, 75).map(line => ['Line ' + line.id,
      line.name + ' · ' + line.quantity + ' ' + line.unitCode + ' · ' + money(line.lineNetAmount, invoice.currency)]),
    ['Net', money(invoice.totals.taxBasisTotal, invoice.currency)],
    ['VAT', money(invoice.totals.taxTotal, invoice.currency)],
    ['Total due', money(invoice.totals.duePayable, invoice.currency)],
  ];
  if (invoice.lines.length > 75) rows.splice(-3, 0, ['Additional lines', invoice.lines.length - 75]);
  renderTable(rows);
  kpis(report.status, report.errors.length, report.warnings.length, money(invoice.totals.grandTotal, invoice.currency));
  displayFindings([...report.errors, ...report.warnings], 'All checked rules passed.');
  outputText(formatValidationMarkdown(report));
}

function showBatch(text) {
  const batch = parseOrdersCsv(text);
  const orders = batch.invoices.map(invoice => ({ invoice, report: validateEn16931(invoice) }));
  const errors = orders.reduce((count, item) => count + item.report.errors.length, 0);
  const failed = orders.filter(item => !item.report.valid).length;
  const warnings = batch.warnings.length + orders.reduce((count, item) => count + item.report.warnings.length, 0);
  const state = failed ? 'FAIL' : warnings ? 'WARN' : 'PASS';
  kpis(state, errors, warnings, orders.length + (orders.length === 1 ? ' invoice' : ' invoices'));
  displayFindings(batch.warnings.slice(0, 30).map(message => ({ code: 'CSV', severity: 'warning', message })),
    orders.length ? 'All orders passed the checked rules.' : 'No orders found.');
  renderTable(orders.slice(0, 75).map(({ invoice, report }) => [invoice.id,
    invoice.buyer.name + ' · ' + money(invoice.totals.grandTotal, invoice.currency) + ' · ' + report.status]));
  const preview = orders.find(item => item.report.valid);
  const report = ['# CSV dry run', '', 'Preset: ' + batch.preset + ' · ' + (orders.length - failed) + '/' + orders.length + ' passed.',
    ...batch.warnings.map(warning => '- ' + warning), '',
    ...orders.map(({ invoice, report }) => '- ' + invoice.id + ' · ' + money(invoice.totals.grandTotal, invoice.currency) +
      ' · ' + report.summary + (report.errors.length ? ' · ' + report.errors.map(error => error.code).join(', ') : ''))];
  if (preview) report.push('', 'First valid invoice (CII XML)', '', generateCiiXml(preview.invoice));
  outputText(report.join('\n'));
  return state;
}

function clearResult() {
  kpis('—', 0, 0, '—');
  findings?.replaceChildren();
  summary?.replaceChildren();
  outputText('');
}

function showError(error, clear = true) {
  if (clear) {
    clearResult();
    kpis('FAIL', 1, 0, '—');
    displayFindings([{ code: 'INPUT', severity: 'error', message: error.message }]);
    outputText('Error: ' + error.message);
  }
  status('Error: ' + error.message, 'FAIL');
}

function selectMode(mode) {
  activeMode = mode;
  for (const tab of tabs) {
    const selected = tab.dataset.mode === mode;
    tab.classList.toggle('active', selected);
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
}

function renderText(action = 'Validated') {
  const started = performance.now();
  const text = inputText.trim();
  if (!text) {
    clearResult();
    status('Drop a PDF, XML, or CSV file or load a sample.');
    return;
  }
  try {
    if (activeMode === 'batch') {
      if (text.startsWith('<')) {
        clearResult();
        status('Choose a CSV file or load the orders sample to preview a batch.');
        return;
      }
      localTime('Previewed CSV', started, showBatch(text));
    } else if (!text.startsWith('<')) {
      clearResult();
      status('Load an XML or PDF invoice in this mode, or choose Batch CSV Dry-Run.');
    } else {
      const result = inspectInput(text);
      showInvoice(result.invoice, result.validation);
      localTime(action, started, result.validation.status);
    }
  } catch (error) {
    showError(error);
  }
}

function setInput(text, mode, action) {
  revision++;
  clearTimeout(timer);
  inputText = text;
  if (input) input.value = text;
  selectMode(mode);
  renderText(action);
}

async function loadFile(file) {
  if (!file) return;
  clearTimeout(timer);
  const current = ++revision;
  const started = performance.now();
  status('Reading ' + file.name + ' locally.');
  try {
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
      const bytes = await file.arrayBuffer();
      if (revision !== current) return;
      const result = inspectInput(bytes, file.name);
      selectMode('validate');
      inputText = result.invoice.rawXml;
      if (input) input.value = inputText;
      showInvoice(result.invoice, result.validation);
      localTime('Extracted ' + result.extractedFileName + ' and validated', started, result.validation.status);
    } else {
      const text = await file.text();
      if (revision !== current) return;
      setInput(text, /\.csv$/i.test(file.name) || !text.trimStart().startsWith('<') ? 'batch' : 'validate');
    }
  } catch (error) {
    if (revision === current) {
      inputText = '';
      if (input) input.value = '';
      showError(error);
    }
  }
}

function currentInvoice() {
  if (activeMode === 'batch') throw new Error('Load an individual invoice to generate or repair it.');
  return parseInvoiceXml(inputText.trim());
}

function download(data, filename, mime) {
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function generate(format) {
  clearTimeout(timer);
  const started = performance.now();
  try {
    const invoice = currentInvoice();
    selectMode('generate');
    const xml = format === 'ubl' ? generateUblXml(invoice) :
      generateCiiXml(invoice, { profile: format === 'xrechnung' ? 'XRECHNUNG' : 'EN16931' });
    const parsed = parseInvoiceXml(xml);
    const report = validateEn16931(parsed);
    if (!report.valid) {
      showInvoice(parsed, report);
      status('Resolve the findings to download this format.', 'FAIL');
      return;
    }
    let fileName;
    if (format === 'facturx') {
      const pdf = generateFacturXPdfA3(invoice);
      fileName = pdf.fileName;
      download(pdf.pdfBytes, fileName, 'application/pdf');
    } else {
      const safeId = invoice.id.replace(/[^a-z0-9._-]/gi, '_').slice(0, 100);
      fileName = (safeId || 'invoice') + '-' + format + '.xml';
      download(xml, fileName, 'application/xml');
    }
    showInvoice(parsed, report);
    outputText(xml);
    localTime('Generated ' + fileName, started, report.status);
  } catch (error) {
    showError(error, false);
  }
}

for (const tab of tabs) {
  tab.addEventListener('click', () => {
    clearTimeout(timer);
    selectMode(tab.dataset.mode);
    renderText();
  });
}
document.querySelector('.wb-tabs')?.addEventListener('keydown', event => {
  const index = tabs.indexOf(document.activeElement);
  if (index < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
    (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  tabs[next].focus();
  tabs[next].click();
});
input?.addEventListener('input', () => {
  revision++;
  inputText = input.value;
  clearTimeout(timer);
  timer = setTimeout(() => {
    const text = inputText.trimStart();
    if (text.startsWith('<') && activeMode === 'batch') selectMode('validate');
    if (text && !text.startsWith('<')) selectMode('batch');
    renderText();
  }, 160);
});
picker?.addEventListener('change', () => {
  const file = picker.files?.[0];
  picker.value = '';
  void loadFile(file);
});
drop?.addEventListener('dragover', event => {
  event.preventDefault();
  drop.classList.add('dragover');
});
drop?.addEventListener('dragleave', event => {
  if (!drop.contains(event.relatedTarget)) drop.classList.remove('dragover');
});
drop?.addEventListener('drop', event => {
  event.preventDefault();
  drop.classList.remove('dragover');
  void loadFile(event.dataTransfer?.files?.[0]);
});

for (const [id, sample, mode] of [
  ['flSampleBroken', 'brokenXrechnungXml', 'validate'], ['flSampleFacturX', 'validFacturXCiiXml', 'validate'],
  ['flSampleUbl', 'validPeppolUblXml', 'validate'], ['flSampleCsv', 'stripeOrdersCsv', 'batch'],
]) on(id, 'click', () => setInput(SAMPLES[sample], mode));

on('flBtnAutoFix', 'click', () => {
  const started = performance.now();
  try {
    const { repaired, fixes } = autoRepairInvoice(currentInvoice());
    const report = validateEn16931(repaired);
    const xml = repaired.syntax === 'CII' ? generateCiiXml(repaired) :
      generateUblXml(repaired, { profile: ['PEPPOL', 'XRECHNUNG'].includes(repaired.profile) ? repaired.profile : 'EN16931' });
    setInput(xml, 'generate', 'Repaired');
    outputText(['# Repair audit', '', ...(fixes.length ? fixes.map(fix => '- ' + fix) : ['No changes needed.']), '',
      formatValidationMarkdown(report), xml].join('\n'));
    localTime('Applied ' + fixes.length + (fixes.length === 1 ? ' fix' : ' fixes'), started, report.status);
  } catch (error) {
    showError(error, false);
  }
});
on('flBtnGenFacturX', 'click', () => generate('facturx'));
on('flBtnGenXRechnung', 'click', () => generate('xrechnung'));
on('flBtnGenUbl', 'click', () => generate('ubl'));
on('flBtnCopyReport', 'click', async () => {
  try {
    if (!copyText) throw new Error('There is no report or output to copy.');
    await navigator.clipboard.writeText(copyText);
    status('Copied locally to the clipboard.');
  } catch (error) {
    showError(error, false);
  }
});

if (input?.value.trim()) setInput(input.value, input.value.trimStart().startsWith('<') ? 'validate' : 'batch');
else setInput(SAMPLES.brokenXrechnungXml, 'validate');

