import { CREDIT_TYPES, GUIDELINES, normalizeDate } from './xml.js';

const codes = list => new Set(list.split(/\s+/));
const countries = codes('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW');
const currencies = codes('AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BOV BRL BSD BTN BWP BYN BZD CAD CDF CHE CHF CHW CLF CLP CNY COP COU CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD USN UYI UYU UYW UZS VED VES VND VUV WST XAF XAG XAU XBA XBB XBC XBD XCD XCG XDR XOF XPD XPF XPT XSU XTS XUA YER ZAR ZMW ZWG');
const types = codes('71 80 82 84 102 130 202 203 204 211 218 219 295 325 326 331 380 382 383 384 385 386 388 389 390 393 394 395 397 421 456 457 460 462 487 500 501 553 575 623 633 751 780 817 870 875 876 877');
for (const code of CREDIT_TYPES) types.add(code);
const categories = codes('S Z E AE K G O L M');
const vatPatterns = {
  AT: /^U\d{8}$/, BE: /^[01]\d{9}$/, BG: /^\d{9,10}$/, CY: /^\d{8}[A-Z]$/, CZ: /^\d{8,10}$/,
  DE: /^\d{9}$/, DK: /^\d{8}$/, EE: /^\d{9}$/, EL: /^\d{9}$/, ES: /^[A-Z0-9]\d{7}[A-Z0-9]$/,
  FI: /^\d{8}$/, FR: /^[0-9A-HJ-NP-Z]{2}\d{9}$/, HR: /^\d{11}$/, HU: /^\d{8}$/,
  IE: /^(?:\d{7}[A-Z]{1,2}|\d[A-Z+*]\d{5}[A-Z])$/, IT: /^\d{11}$/, LT: /^(?:\d{9}|\d{12})$/,
  LU: /^\d{8}$/, LV: /^\d{11}$/, MT: /^\d{8}$/, NL: /^\d{9}B\d{2}$/, PL: /^\d{10}$/,
  PT: /^\d{9}$/, RO: /^\d{2,10}$/, SE: /^\d{12}$/, SI: /^\d{8}$/, SK: /^\d{10}$/, XI: /^(?:\d{9}|\d{12}|(?:GD|HA)\d{3})$/,
};
const ibanLengths = Object.fromEntries('AD24 AE23 AL28 AT20 AZ28 BA20 BE16 BG22 BH22 BI27 BR29 BY28 CH21 CR22 CY28 CZ24 DE22 DJ27 DK18 DO28 EE20 EG29 ES24 FI18 FK18 FO18 FR27 GB22 GE22 GI23 GL18 GR27 GT28 HR21 HU28 IE22 IL23 IQ23 IS26 IT27 JO30 KW30 KZ20 LB28 LC32 LI21 LT20 LU20 LV21 LY25 MC27 MD24 ME22 MK19 MN20 MR27 MT31 MU30 NI28 NL18 NO15 OM23 PK24 PL28 PS29 PT25 QA29 RO24 RS22 RU33 SA24 SC31 SD18 SE24 SI19 SK24 SM27 SO23 ST25 SV28 TL23 TN24 TR26 UA29 VA22 VG24 XK20 YE30'.split(' ').map(code => [code.slice(0, 2), Number(code.slice(2))]));
const present = value => value != null && String(value).trim() !== '';
const emptyAmount = value => value == null || value === '';
const cleanId = value => String(value ?? '').replace(/\s/g, '').toUpperCase();

function decimal(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const parts = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i.exec(String(value).trim());
  if (!parts || (parts[5] && typeof value !== 'number')) return null;
  const fraction = parts[3] ?? parts[4] ?? '';
  const digits = (parts[2] ?? '0') + fraction;
  const scale = fraction.length - Number(parts[5] ?? 0);
  if (digits.length > 40 || Math.abs(scale) > 24) return null;
  return [BigInt(parts[1] + digits) * 10n ** BigInt(Math.max(0, -scale)), 10n ** BigInt(Math.max(0, scale))];
}

function round(numerator, divisor) {
  const sign = numerator < 0n ? -1n : 1n;
  return sign * ((2n * sign * numerator + divisor) / (2n * divisor));
}

function cents(value) {
  const amount = decimal(value);
  if (!amount) return null;
  const scaled = amount[0] * 100n;
  return scaled % amount[1] === 0n ? scaled / amount[1] : null;
}
const optionalCents = value => emptyAmount(value) ? 0n : cents(value);
const amount = value => {
  const absolute = (value < 0n ? -value : value).toString().padStart(3, '0');
  const text = (value < 0n ? '-' : '') + absolute.slice(0, -2) + '.' + absolute.slice(-2);
  const number = Number(text);
  return cents(number) === value ? number : text;
};

function sum(items, select) {
  let total = 0n;
  for (const item of items) {
    const value = select(item);
    if (value === null) return null;
    total += value;
  }
  return total;
}

function lineCents(line) {
  const qty = decimal(line.quantity);
  const price = decimal(line.unitPrice);
  const base = decimal(line.baseQuantity ?? 1);
  const adjustments = sum(line.adjustments ?? [], item => {
    const value = cents(item.amount);
    return value === null || item.charge ? value : -value;
  });
  if (!qty || !price || !base || base[0] <= 0n || adjustments === null) return null;
  const divisor = qty[1] * price[1] * base[0];
  return round(qty[0] * price[0] * base[1] * 100n + adjustments * divisor, divisor);
}

function vatCents(basis, rate) {
  const percent = decimal(rate);
  if (basis === null || !percent) return null;
  return round(basis * percent[0], 100n * percent[1]);
}

function validDate(date) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  if (!match || match[1] === '0000') return false;
  const parsed = new Date(date + 'T00:00:00.000Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function mod97(text) {
  let remainder = 0;
  for (const char of text) {
    const code = char.charCodeAt(0);
    remainder = code < 58 ? (remainder * 10 + code - 48) % 97 : (remainder * 100 + code - 55) % 97;
  }
  return remainder;
}

function validIban(value) {
  const iban = cleanId(value);
  return /^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban) && iban.length === ibanLengths[iban.slice(0, 2)] &&
    Number(iban.slice(2, 4)) >= 2 && Number(iban.slice(2, 4)) <= 98 &&
    mod97(iban.slice(4) + iban.slice(0, 4)) === 1;
}

function validLeitweg(value) {
  const id = String(value ?? '').trim().toUpperCase();
  const match = /^((?:0[1-9]|1[0-6]|99)\d{0,10})(?:-([A-Z0-9]{1,30}))?-(\d{2})$/.exec(id);
  return Boolean(match && [2, 3, 5, 8, 9, 12].includes(match[1].length) &&
    Number(match[3]) === 98 - mod97(match[1] + (match[2] ?? '') + '00'));
}

function validVat(value) {
  const id = cleanId(value);
  const prefix = id.slice(0, 2);
  return /^[A-Z]{2}[A-Z0-9]{2,14}$/.test(id) &&
    (vatPatterns[prefix]?.test(id.slice(2)) ?? (countries.has(prefix) && prefix !== 'GR'));
}

function validSiret(value) {
  const id = cleanId(value);
  if (!/^\d{14}$/.test(id)) return false;
  const digits = [...id].map(Number);
  const check = digits.reduce((total, digit, i) => total + (i % 2 ? digit : (digit * 2) % 10 + Number(digit >= 5)), 0);
  return check % 10 === 0 || (id.startsWith('356000000') && digits.reduce((total, digit) => total + digit, 0) % 5 === 0);
}

const rateKey = rate => {
  const parts = decimal(rate);
  if (!parts) return '?';
  let [n, den] = parts;
  while (den > 1n && n % 10n === 0n) {
    n /= 10n;
    den /= 10n;
  }
  return n + '/' + den;
};
const taxKey = (category, rate) => category + ':' + rateKey(category === 'O' ? 0 : rate);

function basesFor(invoice) {
  const bases = new Map();
  const add = (category, rate, value) => {
    const key = taxKey(category, rate);
    const current = bases.get(key);
    bases.set(key, { category, rate, cents: value === null || current?.cents === null ? null : (current?.cents ?? 0n) + value });
  };
  for (const line of invoice.lines ?? []) add(line.vatCategory, line.vatRate, cents(line.lineNetAmount));
  for (const adjustment of invoice.adjustments ?? []) {
    const value = cents(adjustment.amount);
    add(adjustment.vatCategory, adjustment.vatRate, value === null || adjustment.charge ? value : -value);
  }
  return bases;
}

export function validateEn16931(invoice, options = {}) {
  if (!invoice || typeof invoice !== 'object' || Array.isArray(invoice)) throw new TypeError('Expected an InvoiceModel object');
  const { lines = [], taxBreakdown = [], adjustments = [], totals = {}, seller = {}, buyer = {}, payment = {} } = invoice;
  const errors = [];
  const warnings = [];
  const checked = new Set();
  const check = (code, pass, message, path, extras = {}) => {
    checked.add(code);
    if (!pass) {
      const { warning, relatedCode } = extras;
      (warning ? warnings : errors).push({ code: relatedCode ?? code, rule: code, severity: warning ? 'warning' : 'error', message, path });
    }
  };
  const compare = (code, actual, expected, message, path) => {
    if (expected === null || actual === null) check(code, true);
    else check(code, actual === expected, message, path);
  };
  check('BR-01', present(invoice.guidelineId), 'Specification identifier (BT-24) is required.', 'guidelineId');
  check('BR-02', present(invoice.id), 'Invoice number (BT-1) is required.', 'id');
  check('BR-03', validDate(invoice.issueDate), 'Issue date (BT-2) must be a valid calendar date.', 'issueDate');
  check('BR-04', present(invoice.typeCode), 'Document type (BT-3) is required.', 'typeCode');
  check('BR-CL-01', !present(invoice.typeCode) || types.has(String(invoice.typeCode)), 'Document type must be a UNTDID 1001 invoice or credit note code.', 'typeCode', { relatedCode: 'BR-04' });
  check('BR-05', present(invoice.currency), 'Invoice currency (BT-5) is required.', 'currency');
  check('BR-CL-04', !present(invoice.currency) || currencies.has(invoice.currency), 'Use an ISO 4217 invoice currency code (BT-5).', 'currency', { relatedCode: 'BR-05' });
  check('BR-06', present(seller.name), 'Seller name (BT-27) is required.', 'seller.name');
  check('BR-07', present(buyer.name), 'Buyer name (BT-44) is required.', 'buyer.name');
  for (const [key, party, addressCode, countryCode, listCode] of [
    ['seller', seller, 'BR-08', 'BR-09', 'BR-CL-14'], ['buyer', buyer, 'BR-10', 'BR-11', 'BR-CL-15']
  ]) {
    check(addressCode, party.address && Object.values(party.address).some(present), key + ' postal address is required.', key + '.address');
    check(countryCode, present(party.address?.country), key + ' country code is required.', key + '.address.country');
    check(listCode, !present(party.address?.country) || countries.has(party.address.country),
      key + ' country must be an ISO 3166-1 alpha-2 code.', key + '.address.country', { relatedCode: countryCode });
    check('VAT-FORMAT', !present(party.vatId) || validVat(party.vatId), key + ' VAT identifier has an invalid country-specific format.', key + '.vatId');
    check('SIRET-LUHN', !present(party.siret) || validSiret(party.siret), key + ' SIRET must contain 14 digits and pass its checksum.', key + '.siret');
  }
  check('BR-16', lines.length > 0, 'At least one invoice line is required.', 'lines');
  const required = [
    ['lineTotal', 'BR-12', 'BR-DEC-09'], ['taxBasisTotal', 'BR-13', 'BR-DEC-12'],
    ['grandTotal', 'BR-14', 'BR-DEC-14'], ['duePayable', 'BR-15', 'BR-DEC-18'],
  ];
  for (const [field, rule, precision] of required) {
    check(rule, !emptyAmount(totals[field]), field + ' is required.', 'totals.' + field);
    check(precision, emptyAmount(totals[field]) || cents(totals[field]) !== null,
      field + ' must be a decimal with at most two fractional digits.', 'totals.' + field);
  }
  for (const [field, rule] of [
    ['allowanceTotal', 'BR-DEC-10'], ['chargeTotal', 'BR-DEC-11'], ['taxTotal', 'BR-DEC-13'],
    ['prepaidAmount', 'BR-DEC-16'], ['roundingAmount', 'BR-DEC-17'],
  ]) {
    check(rule, optionalCents(totals[field]) !== null, field + ' must be a decimal with at most two fractional digits.', 'totals.' + field);
  }

  for (const [index, line] of lines.entries()) {
    const path = 'lines[' + index + ']';
    check('BR-21', present(line.id), 'Line identifier (BT-126) is required.', path + '.id');
    check('BR-22', decimal(line.quantity) !== null, 'Invoiced quantity (BT-129) must be a decimal.', path + '.quantity');
    check('BR-23', present(line.unitCode), 'Quantity unit (BT-130) is required.', path + '.unitCode');
    check('BR-24', !emptyAmount(line.lineNetAmount), 'Line net amount (BT-131) is required.', path + '.lineNetAmount');
    check('BR-DEC-23', emptyAmount(line.lineNetAmount) || cents(line.lineNetAmount) !== null,
      'Line net amount must have at most two fractional digits.', path + '.lineNetAmount');
    check('BR-25', present(line.name), 'Item name (BT-153) is required.', path + '.name');
    const price = decimal(line.unitPrice);
    check('BR-26', price !== null, 'Item net price (BT-146) must be a decimal.', path + '.unitPrice');
    check('BR-27', !price || price[0] >= 0n, 'Item net price cannot be negative.', path + '.unitPrice');
    check('BR-CO-04', categories.has(line.vatCategory), 'Line must have an applicable VAT category (BT-151).', path + '.vatCategory');
    const rate = decimal(line.vatRate);
    check('BR-S-05', line.vatCategory !== 'S' || (rate && rate[0] > 0n), 'Standard-rated lines require a positive VAT rate.', path + '.vatRate');
    check('BR-Z-05', line.vatCategory !== 'Z' || (rate && rate[0] === 0n), 'Zero-rated lines require a zero VAT rate.', path + '.vatRate');
    if (['E', 'AE', 'K', 'G'].includes(line.vatCategory)) {
      const rule = { E: 'BR-E-05', AE: 'BR-AE-05', K: 'BR-IC-05', G: 'BR-G-05' }[line.vatCategory];
      check(rule, rate?.[0] === 0n, 'The VAT rate for this line category must be zero.', path + '.vatRate');
    }
    if (line.vatCategory === 'O') check('BR-O-05', emptyAmount(line.vatRate), 'A line outside VAT scope must omit its VAT rate.', path + '.vatRate');
    check('PEPPOL-EN16931-R121', line.baseQuantity == null || decimal(line.baseQuantity)?.[0] > 0n,
      'Item price base quantity must be positive.', path + '.baseQuantity');
    compare('BR-LINE-MATH', cents(line.lineNetAmount), lineCents(line),
      'Line net amount must equal rounded quantity × unit price / price base quantity, plus line charges minus allowances.', path + '.lineNetAmount');
    for (const [i, entry] of (line.adjustments ?? []).entries()) {
      const field = path + '.adjustments[' + i + ']';
      check(entry.charge ? 'BR-DEC-27' : 'BR-DEC-24', cents(entry.amount) !== null,
        'Line adjustment amount must have at most two fractional digits.', field + '.amount');
      check(entry.charge ? 'BR-CO-24' : 'BR-CO-23', present(entry.reason) || present(entry.reasonCode),
        'Line adjustment requires a reason or a reason code.', field + '.reason');
    }
  }
  for (const [i, entry] of adjustments.entries()) {
    const path = 'adjustments[' + i + ']';
    check(entry.charge ? 'BR-DEC-05' : 'BR-DEC-01', cents(entry.amount) !== null,
      'Document adjustment amount must have at most two fractional digits.', path + '.amount');
    check(entry.charge ? 'BR-37' : 'BR-32', categories.has(entry.vatCategory), 'Document adjustment requires a VAT category.', path + '.vatCategory');
    check(entry.charge ? 'BR-CO-22' : 'BR-CO-21', present(entry.reason) || present(entry.reasonCode),
      'Document adjustment requires a reason or a reason code.', path + '.reason');
  }

  const lineTotal = cents(totals.lineTotal);
  const allowance = optionalCents(totals.allowanceTotal);
  const charge = optionalCents(totals.chargeTotal);
  const basis = cents(totals.taxBasisTotal);
  const tax = cents(totals.taxTotal);
  const grand = cents(totals.grandTotal);
  const prepaid = optionalCents(totals.prepaidAmount);
  const rounding = optionalCents(totals.roundingAmount);
  const payable = cents(totals.duePayable);
  compare('BR-CO-10', lineTotal, sum(lines, line => cents(line.lineNetAmount)), 'Invoice line total must equal the sum of line net amounts.', 'totals.lineTotal');
  compare('BR-CO-11', allowance, sum(adjustments.filter(item => !item.charge), item => cents(item.amount)),
    'Allowance total must equal the sum of document-level allowances.', 'totals.allowanceTotal');
  compare('BR-CO-12', charge, sum(adjustments.filter(item => item.charge), item => cents(item.amount)),
    'Charge total must equal the sum of document-level charges.', 'totals.chargeTotal');
  compare('BR-CO-13', basis, [lineTotal, allowance, charge].includes(null) ? null : lineTotal - allowance + charge,
    'Tax basis total must equal line total minus allowances plus charges.', 'totals.taxBasisTotal');
  check('BR-CO-14', tax !== null, 'Invoice VAT total (BT-110) is required and must be a decimal with at most two fractional digits.', 'totals.taxTotal');
  compare('BR-CO-14', tax, sum(taxBreakdown, entry => cents(entry.taxAmount)), 'VAT total must equal the sum of VAT category tax amounts.', 'totals.taxTotal');
  compare('BR-CO-15', grand, [basis, tax].includes(null) ? null : basis + tax,
    'Grand total must equal tax basis total plus the VAT total.', 'totals.grandTotal');
  compare('BR-CO-16', payable, [grand, prepaid, rounding].includes(null) ? null : grand - prepaid + rounding,
    'Amount due must equal grand total minus prepayments plus payable rounding.', 'totals.duePayable');
  check('BR-CO-18', taxBreakdown.length > 0, 'At least one VAT category breakdown is required.', 'taxBreakdown');
  check('BR-CO-25', payable === null || payable <= 0n || CREDIT_TYPES.has(String(invoice.typeCode)) ||
    validDate(invoice.dueDate) || present(payment.terms), 'A positive amount due requires a payment due date or payment terms.', 'payment.terms');
  check('DATE-FORMAT', !present(invoice.dueDate) || validDate(invoice.dueDate), 'Due date must be a valid calendar date.', 'dueDate');

  const bases = basesFor(invoice);
  const seen = new Set();
  for (const [index, entry] of taxBreakdown.entries()) {
    const path = 'taxBreakdown[' + index + ']';
    const key = taxKey(entry.category, entry.rate);
    const reportedBasis = cents(entry.basisAmount);
    const reportedTax = cents(entry.taxAmount);
    const rate = entry.category === 'O' ? 0 : entry.rate;
    check('BR-47', categories.has(entry.category), 'VAT breakdown requires a VAT category code.', path + '.category');
    check('BR-48', entry.category === 'O' || decimal(rate) !== null, 'VAT breakdown requires a valid rate.', path + '.rate');
    check('BR-DEC-19', reportedBasis !== null, 'VAT taxable amount must have at most two fractional digits.', path + '.basisAmount');
    check('BR-DEC-20', reportedTax !== null, 'VAT category tax amount must have at most two fractional digits.', path + '.taxAmount');
    check('VAT-BREAKDOWN-UNIQUE', !seen.has(key), 'Each VAT category and rate must have one breakdown.', path);
    seen.add(key);
    const expectedBasis = bases.has(key) ? bases.get(key).cents : 0n;
    compare(entry.category === 'S' ? 'BR-S-08' : 'VAT-BASIS', reportedBasis, expectedBasis,
      'VAT taxable amount must match the lines and adjustments for its category and rate.', path + '.basisAmount');
    const expected = vatCents(reportedBasis, rate);
    if (reportedTax !== null && expected !== null) {
      check(entry.category === 'S' ? 'BR-S-09' : 'BR-CO-17', reportedTax === expected,
        'VAT category tax amount must equal the taxable amount times the rate, rounded to cents.', path + '.taxAmount',
        { relatedCode: 'BR-S-08' });
    }
    if (['E', 'AE', 'G', 'K', 'O'].includes(entry.category)) {
      const rule = { E: 'BR-E-10', AE: 'BR-AE-10', G: 'BR-G-10', K: 'BR-IC-10', O: 'BR-O-10' }[entry.category];
      check(rule, present(entry.exemptionReason) || present(entry.exemptionReasonCode),
        'The VAT exemption requires a reason or reason code.', path + '.exemptionReason');
    }
  }
  for (const [key, entry] of bases) {
    check(entry.category === 'S' ? 'BR-S-01' : 'VAT-BREAKDOWN-COVERAGE', seen.has(key),
      'Missing VAT breakdown for ' + entry.category + ' at ' + (entry.rate ?? 0) + '%.', 'taxBreakdown');
  }
  check('IBAN-MOD97', !present(payment.iban) || validIban(payment.iban), 'IBAN does not match its country length or ISO 13616 Mod-97 checksum.', 'payment.iban');
  check('BR-49', ![payment.iban, payment.accountId, payment.bic].some(present) || present(payment.meansCode),
    'Payment instructions must specify a payment means type (BT-81).', 'payment.meansCode');
  check('BR-50', !['30', '58'].includes(String(payment.meansCode)) || present(payment.iban) || present(payment.accountId),
    'Credit transfer requires a payment account identifier (BT-84).', 'payment.iban');

  const german = options.strictGerman || invoice.profile === 'XRECHNUNG' || /xrechnung/i.test(invoice.guidelineId ?? '');
  const peppol = invoice.profile === 'PEPPOL' || /peppol/i.test(invoice.guidelineId ?? '');
  if (german) {
    check('BR-DE-15', present(invoice.buyerReference), 'XRechnung requires Buyer Reference (BT-10).', 'buyerReference');
    const isLeitweg = options.strictGerman || buyer.endpointScheme === '0204' || /^\d{2,12}-/.test(invoice.buyerReference ?? '') || present(invoice.leitwegId);
    if (isLeitweg && present(invoice.buyerReference)) {
      check('DE-LEITWEG-01', validLeitweg(invoice.buyerReference), 'The buyer reference must be a valid Leitweg-ID with Mod-97 check digits.', 'buyerReference',
        { relatedCode: 'BR-DE-15' });
    }
    if (buyer.endpointScheme === '0204') {
      check('DE-LEITWEG-01', validLeitweg(buyer.endpointId), 'Buyer endpoint scheme 0204 requires a valid Leitweg-ID.', 'buyer.endpointId');
    }
    check('BR-DE-1', present(payment.meansCode), 'XRechnung requires payment instructions including the payment means code.', 'payment.meansCode', { relatedCode: 'BR-DE-01' });
    check('BR-DE-2', [seller.contactName, seller.phone, seller.email].some(present), 'XRechnung requires seller contact details.', 'seller', { relatedCode: 'BR-DE-02' });
    for (const [field, code, label] of [
      ['contactName', 'BR-DE-5', 'name'], ['phone', 'BR-DE-6', 'telephone'], ['email', 'BR-DE-7', 'email'],
    ]) check(code, present(seller[field]), 'XRechnung requires the seller contact ' + label + '.', 'seller.' + field);
    check('BR-DE-27', !present(seller.phone) || String(seller.phone).replace(/\D/g, '').length >= 3,
      'The seller contact telephone should contain at least three digits.', 'seller.phone', { warning: true });
    for (const [party, key, cityRule, postalRule] of [
      [seller, 'seller', 'BR-DE-3', 'BR-DE-4'], [buyer, 'buyer', 'BR-DE-8', 'BR-DE-9'],
    ]) {
      check(cityRule, present(party.address?.city), 'XRechnung requires ' + key + ' city.', key + '.address.city');
      check(postalRule, present(party.address?.postalCode), 'XRechnung requires ' + key + ' postal code.', key + '.address.postalCode');
    }
  }
  if ((german || peppol || String(payment.meansCode) === '58') && ['30', '58'].includes(String(payment.meansCode))) {
    check('PAYMENT-IBAN', present(payment.iban), 'An IBAN is required for this credit transfer.', 'payment.iban');
  }
  if (german || peppol) {
    check('PEPPOL-EN16931-R001', present(invoice.processId), 'Business process identifier (BT-23) is required.', 'processId');
    check('PEPPOL-EN16931-R010', present(buyer.endpointId) && present(buyer.endpointScheme), 'Buyer electronic address and scheme are required.', 'buyer.endpointId');
    check('PEPPOL-EN16931-R020', present(seller.endpointId) && present(seller.endpointScheme), 'Seller electronic address and scheme are required.', 'seller.endpointId');
    if (peppol) check('PEPPOL-EN16931-R003', present(invoice.buyerReference) || present(invoice.orderReference), 'Buyer reference or purchase order reference is required.', 'buyerReference');
  }
  const status = errors.length ? 'FAIL' : warnings.length ? 'WARN' : 'PASS';
  return {
    valid: errors.length === 0, status, profile: invoice.profile, syntax: invoice.syntax, errors, warnings,
    checkedRules: checked.size, summary: status + ' (' + errors.length + ' errors, ' + warnings.length + ' warnings)',
  };
}

export function autoRepairInvoice(invoice) {
  if (!invoice || typeof invoice !== 'object' || Array.isArray(invoice)) throw new TypeError('Expected an InvoiceModel object');
  const repaired = structuredClone(invoice);
  const fixes = [];
  const update = (object, key, value, path = key) => {
    if (object[key] === value || (emptyAmount(object[key]) && emptyAmount(value))) return;
    fixes.push(path + ': ' + (object[key] ?? '(missing)') + ' → ' + value);
    object[key] = value;
  };
  repaired.totals ??= {};
  repaired.taxBreakdown ??= [];
  const { payment, seller, buyer, totals } = repaired;
  update(repaired, 'guidelineId', repaired.guidelineId || GUIDELINES[repaired.profile] || GUIDELINES.EN16931);
  update(repaired, 'typeCode', present(repaired.typeCode) ? String(repaired.typeCode).trim() : '380');
  update(repaired, 'issueDate', normalizeDate(repaired.issueDate));
  update(repaired, 'dueDate', normalizeDate(repaired.dueDate));
  update(repaired, 'currency', String(repaired.currency ?? '').trim().toUpperCase());
  for (const [key, party] of [['seller', seller], ['buyer', buyer]]) {
    if (party) update(party, 'vatId', cleanId(party.vatId), key + '.vatId');
  }
  if (payment) {
    const iban = cleanId(payment.iban);
    const source = cleanId(payment.accountId);
    if (!validIban(iban) && validIban(source)) {
      update(payment, 'iban', source, 'payment.iban (from recorded account identifier)');
      update(payment, 'accountId', '', 'payment.accountId');
    } else {
      update(payment, 'iban', iban, 'payment.iban');
    }
  }
  if (!present(repaired.buyerReference)) {
    const source = buyer?.endpointScheme === '0204' ? buyer.endpointId : repaired.leitwegId;
    if (validLeitweg(source)) {
      const reference = source.trim().toUpperCase();
      update(repaired, 'buyerReference', reference, 'buyerReference (from recorded Leitweg-ID)');
      update(repaired, 'leitwegId', reference);
    }
  }
  for (const [index, line] of (repaired.lines ?? []).entries()) {
    const calculated = lineCents(line);
    if (calculated !== null) update(line, 'lineNetAmount', amount(calculated), 'lines[' + index + '].lineNetAmount');
  }
  const bases = basesFor(repaired);
  if (bases.size && [...bases.values()].every(base => categories.has(base.category) &&
    vatCents(base.cents, base.category === 'O' ? 0 : base.rate) !== null)) {
    const existing = new Map(repaired.taxBreakdown.map(tax => [taxKey(tax.category, tax.rate), tax]));
    const breakdown = [];
    for (const [key, base] of bases) {
      const prior = existing.get(key);
      const item = prior ? { ...prior } : { category: base.category, rate: base.rate, exemptionReason: '', exemptionReasonCode: '' };
      const path = 'taxBreakdown[' + base.category + '@' + (base.rate ?? 0) + '%]';
      update(item, 'basisAmount', amount(base.cents), path + '.basisAmount');
      update(item, 'taxAmount', amount(vatCents(base.cents, base.category === 'O' ? 0 : base.rate)), path + '.taxAmount');
      breakdown.push(item);
      existing.delete(key);
    }
    for (const tax of existing.values()) fixes.push('Removed unused VAT breakdown ' + tax.category + ' at ' + tax.rate + '%.');
    if (repaired.taxBreakdown.length > bases.size + existing.size) fixes.push('Consolidated duplicate VAT breakdown entries.');
    repaired.taxBreakdown = breakdown;
  }
  const lineTotal = sum(repaired.lines ?? [], line => cents(line.lineNetAmount));
  const allowances = sum((repaired.adjustments ?? []).filter(item => !item.charge), item => cents(item.amount));
  const charges = sum((repaired.adjustments ?? []).filter(item => item.charge), item => cents(item.amount));
  const basis = [lineTotal, allowances, charges].includes(null) ? null : lineTotal - allowances + charges;
  const tax = repaired.taxBreakdown.length ? sum(repaired.taxBreakdown, entry => cents(entry.taxAmount)) : null;
  const grand = basis === null || tax === null ? null : basis + tax;
  const prepaid = optionalCents(totals.prepaidAmount);
  const rounding = optionalCents(totals.roundingAmount);
  const payable = [grand, prepaid, rounding].includes(null) ? null : grand - prepaid + rounding;
  for (const [field, value] of Object.entries({
    lineTotal, allowanceTotal: allowances, chargeTotal: charges, taxBasisTotal: basis, taxTotal: tax, grandTotal: grand, duePayable: payable,
  })) {
    if (value !== null) update(totals, field, amount(value), 'totals.' + field);
  }
  return { repaired, fixes };
}

