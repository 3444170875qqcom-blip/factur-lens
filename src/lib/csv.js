import { autoRepairInvoice, validateEn16931 } from './rules.js';
import { BUSINESS_PROCESS, GUIDELINES, normalizeDate, xmlNumber } from './xml.js';

function delimiterFor(text) {
  const separators = new Map([[',', 0], [';', 0], ['\t', 0]]);
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    if (quoted) continue;
    if (char === '\n' || char === '\r') break;
    if (separators.has(char)) separators.set(char, separators.get(char) + 1);
  }
  return [...separators].sort((a, b) => b[1] - a[1])[0][0];
}

function csvRows(text, separator) {
  const rows = [];
  let row = [];
  let value = '';
  let inQuote = false;
  let afterQuote = false;
  const cell = () => {
    row.push(value.trim());
    value = '';
    afterQuote = false;
  };
  const line = () => {
    cell();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inQuote) {
      if (char !== '"') value += char;
      else if (text[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        inQuote = false;
        afterQuote = true;
      }
    } else if (char === separator) cell();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      line();
    } else if (char === '"' && !value && !afterQuote) inQuote = true;
    else if (char !== ' ' || !afterQuote) {
      if (afterQuote || char === '"') throw new SyntaxError('Malformed quotation in CSV record ' + (rows.length + 1));
      value += char;
    }
  }
  if (inQuote) throw new SyntaxError('CSV ends in an unclosed quoted field');
  if (row.length || value || afterQuote) line();
  return rows;
}

const key = header => header.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[\u2010-\u2015]/g, '-');
const aliases = {
  id: ['invoice id', 'invoice number', 'invoice_id', 'invoice', 'order id', 'order_id', 'order number', 'order_number', 'id', 'payment intent', 'name'],
  issueDate: ['issue date', 'issue_date', 'invoice date', 'created date (utc)', 'created at', 'created', 'date'],
  dueDate: ['due date', 'due_date'],
  currency: ['currency', 'currency code', 'currency_code', 'invoice currency'],
  buyerReference: ['buyer reference', 'buyer_reference', 'leitweg-id', 'purchase order', 'po number'],
  buyerName: ['billing name', 'billing company', 'customer name', 'customer_name', 'buyer name', 'buyer_name', 'customer description'],
  buyerEmail: ['billing email', 'customer email', 'customer_email', 'buyer email', 'buyer_email', 'email'],
  buyerCountry: ['billing country', 'billing country code', 'customer country', 'buyer country', 'buyer_country', 'country', 'country code'],
  buyerVatId: ['billing vat number', 'customer tax id', 'buyer vat id', 'buyer_vat_id'],
  buyerEndpoint: ['buyer endpoint id', 'buyer_endpoint_id'],
  buyerScheme: ['buyer endpoint scheme', 'buyer_endpoint_scheme'],
  buyerStreet: ['billing street', 'billing address1', 'billing address 1', 'buyer street', 'buyer_street'],
  buyerCity: ['billing city', 'buyer city', 'buyer_city'],
  buyerZip: ['billing zip', 'billing postal code', 'buyer postal code', 'buyer_postal_code'],
  sellerName: ['seller name', 'seller_name', 'business name', 'merchant name'],
  sellerCountry: ['seller country', 'seller_country', 'business country', 'merchant country'],
  sellerVatId: ['seller vat id', 'seller_vat_id', 'merchant vat id'],
  sellerStreet: ['seller street', 'seller_street'],
  sellerCity: ['seller city', 'seller_city'],
  sellerZip: ['seller postal code', 'seller_postal_code'],
  item: ['lineitem name', 'line item name', 'item name', 'item_name', 'product name', 'line description', 'description', 'item'],
  lineId: ['line id', 'line_id', 'lineitem sku', 'sku'],
  quantity: ['lineitem quantity', 'quantity', 'qty'],
  unit: ['unit code', 'unit_code', 'unit'],
  price: ['lineitem price', 'unit price', 'unit_price', 'unit amount excluding tax', 'unit amount', 'unit_amount', 'price'],
  net: ['line net amount', 'line_net_amount', 'amount excluding tax', 'subtotal'],
  gross: ['amount', 'total'],
  vat: ['vat rate', 'vat_rate', 'tax rate', 'tax_rate', 'tax percent', 'tax 1 name'],
  vatCategory: ['vat category', 'vat_category'],
  taxAmount: ['tax amount', 'tax_amount', 'tax 1 value'],
  terms: ['payment terms', 'payment_terms'],
  means: ['payment means code', 'payment_means_code'],
  iban: ['iban', 'seller iban'],
  bic: ['bic', 'seller bic'],
  paid: ['amount paid', 'amount_paid', 'prepaid amount', 'prepaid_amount'],
};
const countryAliases = {
  austria: 'AT', belgium: 'BE', bulgaria: 'BG', croatia: 'HR', cyprus: 'CY', czechia: 'CZ', 'czech republic': 'CZ',
  denmark: 'DK', estonia: 'EE', finland: 'FI', france: 'FR', germany: 'DE', deutschland: 'DE', greece: 'GR',
  hungary: 'HU', ireland: 'IE', italy: 'IT', latvia: 'LV', lithuania: 'LT', luxembourg: 'LU', malta: 'MT',
  netherlands: 'NL', poland: 'PL', portugal: 'PT', romania: 'RO', slovakia: 'SK', slovenia: 'SI',
  spain: 'ES', sweden: 'SE', switzerland: 'CH', norway: 'NO', 'united kingdom': 'GB', 'united states': 'US',
};
const country = input => countryAliases[String(input ?? '').toLowerCase()] ?? String(input ?? '').toUpperCase();
const rateValue = text => {
  const match = /(?:^|\s)([+-]?\d+(?:[.,]\d+)?)\s*%?$/.exec(String(text).trim());
  return match ? xmlNumber(match[1].replace(',', '.')) : null;
};

export function parseOrdersCsv(csvText, options = {}) {
  if (typeof csvText !== 'string') throw new TypeError('Expected CSV text');
  const text = csvText.replace(/^\uFEFF/, '');
  const separator = options.delimiter ?? delimiterFor(text);
  if (![',', ';', '\t'].includes(separator)) throw new RangeError('CSV delimiter must be a comma, semicolon, or tab');
  const [header, ...rows] = csvRows(text, separator);
  if (!header?.length || header.length < 2) throw new SyntaxError('CSV needs a header row with at least two columns');
  const headers = header.map(key);
  if (new Set(headers.filter(Boolean)).size !== headers.filter(Boolean).length) throw new SyntaxError('CSV contains duplicate column headers');
  const shopify = headers.includes('lineitem name') || headers.includes('lineitem quantity');
  const stripe = headers.some(name => ['created date (utc)', 'payment intent', 'stripe id'].includes(name)) ||
    rows.slice(0, 5).some(row => row.some(value => /^(?:ch|pi|in)_[a-z0-9]/i.test(value)));
  const preset = options.preset ?? (shopify ? 'shopify' : stripe ? 'stripe' : 'generic');
  if (!['generic', 'stripe', 'shopify'].includes(preset)) throw new RangeError('Unsupported CSV preset: ' + preset);
  const columns = Object.fromEntries(Object.entries(aliases).map(([field, names]) => {
    const configured = options.columns?.[field];
    if (configured && !headers.includes(key(configured))) throw new SyntaxError('CSV column not found for ' + field + ': ' + configured);
    const candidates = configured ? [key(configured)] : field === 'id' && preset === 'shopify' ? ['name', ...names] : names;
    return [field, candidates.map(name => headers.indexOf(name)).filter(index => index >= 0)];
  }));
  const lookup = (row, field) => columns[field].map(index => row[index]).find(Boolean) ?? '';
  const money = input => xmlNumber(separator === ';' && /^-?\d+,\d+$/.test(input) ? input.replace(',', '.') : input);
  const orders = new Map();
  const warnings = [];
  let previousId = '';
  for (const [index, row] of rows.entries()) {
    const rowNo = index + 2;
    if (row.length > headers.length) throw new SyntaxError('CSV record ' + rowNo + ' has extra columns');
    const get = field => lookup(row, field);
    const id = get('id') || (preset === 'shopify' ? previousId : '');
    if (!id) {
      warnings.push('CSV record ' + rowNo + ' has no invoice/order ID and was omitted.');
      continue;
    }
    previousId = id;
    if (!orders.has(id)) orders.set(id, { fields: {}, lines: [], vatDefault: null });
    const order = orders.get(id);
    for (const field of ['issueDate', 'dueDate', 'currency', 'buyerReference', 'buyerName', 'buyerEmail', 'buyerCountry',
      'buyerVatId', 'buyerEndpoint', 'buyerScheme', 'buyerStreet', 'buyerCity', 'buyerZip', 'sellerName', 'sellerCountry', 'sellerVatId',
      'sellerStreet', 'sellerCity', 'sellerZip', 'terms', 'means', 'iban', 'bic', 'paid']) {
      const supplied = get(field);
      if (!supplied) continue;
      if (order.fields[field] && order.fields[field] !== supplied) {
        warnings.push('Order ' + id + ', record ' + rowNo + ' conflicts with its first ' + field + ' value.');
      } else order.fields[field] = supplied;
    }
    const item = get('item');
    if (!item && !get('price') && !get('net') && !get('gross')) continue;
    const explicitRate = rateValue(get('vat'));
    if (explicitRate !== null && order.vatDefault === null) order.vatDefault = explicitRate;
    const quantity = money(get('quantity')) ?? 1;
    const price = money(get('price'));
    const net = money(get('net'));
    const gross = money(get('gross'));
    const tax = money(get('taxAmount'));
    const ratio = (numerator, denominator) => typeof numerator === 'number' && typeof denominator === 'number' && denominator !== 0 ?
      Number((numerator / denominator).toFixed(10)) : null;
    const inferredRate = typeof tax === 'number' && typeof net === 'number' ? ratio(tax * 100, net) : null;
    const netFromGross = typeof gross === 'number' && typeof tax === 'number' ? Number((gross - tax).toFixed(2)) : null;
    const unitPrice = price ?? ratio(net ?? netFromGross, quantity) ??
      (options.amountIncludesTax === false ? ratio(gross, quantity) : null);
    order.lines.push({
      id: get('lineId') || String(order.lines.length + 1), name: item, quantity,
      unitCode: get('unit') || options.unitCode || 'C62', unitPrice, lineNetAmount: net,
      vatCategory: get('vatCategory'), vatRate: explicitRate ?? inferredRate, adjustments: [],
    });
  }
  const invoices = [];
  for (const [id, order] of orders) {
    const fields = order.fields;
    for (const line of order.lines) {
      line.vatRate ??= options.vatRate ?? (preset === 'shopify' ? order.vatDefault : null);
      line.vatCategory ||= options.vatCategory || (line.vatRate === null ? '' : Number(line.vatRate) === 0 ? 'Z' : 'S');
    }
    const configured = options.seller ?? {};
    const configuredAddress = configured.address ?? {};
    const profile = options.profile ?? 'EN16931';
    if (!Object.hasOwn(GUIDELINES, profile)) throw new RangeError('Unsupported invoice profile: ' + profile);
    const invoice = {
      syntax: profile === 'PEPPOL' ? 'UBL' : 'CII', profile, guidelineId: GUIDELINES[profile],
      processId: options.processId ?? (['PEPPOL', 'XRECHNUNG'].includes(profile) ? BUSINESS_PROCESS : ''), id, typeCode: '380',
      issueDate: normalizeDate(fields.issueDate || options.issueDate), dueDate: normalizeDate(fields.dueDate || options.dueDate),
      currency: (fields.currency || options.currency || '').toUpperCase(),
      buyerReference: fields.buyerReference || options.buyerReference || '',
      seller: {
        ...configured, name: fields.sellerName || configured.name || '', vatId: fields.sellerVatId || configured.vatId || '',
        address: {
          ...configuredAddress, country: country(fields.sellerCountry || configuredAddress.country),
          line1: fields.sellerStreet || configuredAddress.line1 || '', city: fields.sellerCity || configuredAddress.city || '',
          postalCode: fields.sellerZip || configuredAddress.postalCode || '',
        },
      },
      buyer: {
        name: fields.buyerName || '', email: fields.buyerEmail || '', vatId: fields.buyerVatId || '',
        endpointId: fields.buyerEndpoint || '', endpointScheme: fields.buyerScheme || '',
        address: { country: country(fields.buyerCountry), line1: fields.buyerStreet || '', city: fields.buyerCity || '',
          postalCode: fields.buyerZip || '' },
      },
      payment: { ...options.payment, terms: fields.terms || options.payment?.terms || '',
        meansCode: fields.means || options.payment?.meansCode || '', iban: fields.iban || options.payment?.iban || '',
        bic: fields.bic || options.payment?.bic || '' },
      lines: order.lines, adjustments: [], taxBreakdown: [], totals: { prepaidAmount: money(fields.paid) },
    };
    const { repaired } = autoRepairInvoice(invoice);
    const report = validateEn16931(repaired);
    if (!report.valid) warnings.push('Order ' + id + ' needs review (' + [...new Set(report.errors.map(error => error.code))].join(', ') + ').');
    invoices.push(repaired);
  }
  if (!invoices.length) warnings.push('No orders were found in the CSV.');
  return { invoices, warnings, preset };
}

