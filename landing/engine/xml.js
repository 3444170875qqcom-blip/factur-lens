export const GUIDELINES = Object.freeze({
  EN16931: 'urn:cen.eu:en16931:2017',
  XRECHNUNG: 'urn:cen.eu:en16931:2017#compliant#urn:xeinkauf.de:kosit:xrechnung_3.0',
  BASIC: 'urn:cen.eu:en16931:2017#compliant#urn:factur-x.eu:1p0:basic',
  PEPPOL: 'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0',
});
export const BUSINESS_PROCESS = 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0';
const CII = 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100';
const RAM = 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100';
const UDT = 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100';
const UBL = 'urn:oasis:names:specification:ubl:schema:xsd:';
const CBC = UBL + 'CommonBasicComponents-2';
const CAC = UBL + 'CommonAggregateComponents-2';
const allowedNamespaces = new Set([CII, RAM, UDT, UBL + 'Invoice-2', UBL + 'CreditNote-2', CBC, CAC,
  'urn:un:unece:uncefact:data:standard:QualifiedDataType:100', '']);
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const escapedCharacters = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const validChars = /^[\x09\x0a\x0d\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]*$/u;
const name = '[A-Za-z_][\\w.\\-]*(?::[A-Za-z_][\\w.\\-]*)?';
const openTag = new RegExp('^(' + name + ')(?=[\\s/>])');
const attribute = new RegExp('\\s+(' + name + ')\\s*=\\s*(["\\\'])([\\s\\S]*?)\\2', 'y');

function xmlError(message) {
  return new SyntaxError('Invalid invoice XML: ' + message);
}

function decodeEntities(text) {
  return text.replace(/&(?:#(x[0-9a-fA-F]+|\d+)|([A-Za-z]+));|&/g, (match, numeric, named) => {
    if (numeric) {
      const value = numeric.startsWith('x') ? Number.parseInt(numeric.slice(1), 16) : Number(numeric);
      if (value <= 0x10ffff) {
        const char = String.fromCodePoint(value);
        if (validChars.test(char)) return char;
      }
    }
    if (named && Object.hasOwn(entities, named)) return entities[named];
    throw xmlError('unsupported entity ' + match);
  });
}

function parseTree(xml) {
  if (typeof xml !== 'string' || !validChars.test(xml)) throw xmlError('expected XML text with legal characters');
  xml = xml.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const doc = { children: [], text: '', ns: { xml: 'http://www.w3.org/XML/1998/namespace' } };
  const stack = [doc];
  let offset = 0;
  while (offset < xml.length) {
    const current = stack.at(-1);
    if (xml[offset] !== '<') {
      const next = xml.indexOf('<', offset);
      const content = xml.slice(offset, next === -1 ? xml.length : next);
      if ((current === doc && /\S/.test(content)) || content.includes(']]>')) throw xmlError('unexpected text');
      current.text += decodeEntities(content);
      offset += content.length;
      continue;
    }
    const skip = (end, start) => {
      const stop = xml.indexOf(end, offset + start);
      if (stop === -1) throw xmlError('unterminated markup');
      const value = xml.slice(offset + start, stop);
      offset = stop + end.length;
      return value;
    };
    if (xml.startsWith('<!--', offset)) {
      const comment = skip('-->', 4);
      if (comment.includes('--') || comment.endsWith('-')) throw xmlError('invalid comment');
      continue;
    }
    if (xml.startsWith('<?', offset)) {
      const position = offset;
      const instruction = skip('?>', 2);
      if (!/^[A-Za-z_][\w.:-]*(?:\s|$)/.test(instruction) ||
        (/^xml(?:\s|$)/i.test(instruction) && (position !== 0 || !/^xml\s+version\s*=\s*(['"])1\.[01]\1(?:\s|$)/.test(instruction)))) {
        throw xmlError('invalid processing instruction');
      }
      continue;
    }
    if (xml.startsWith('<![CDATA[', offset) && current !== doc) {
      current.text += skip(']]>', 9);
      continue;
    }
    if (xml.startsWith('</', offset)) {
      const close = skip('>', 2).trimEnd();
      if (current.qname !== close) throw xmlError('mismatched closing tag ' + close);
      stack.pop();
      continue;
    }
    const start = openTag.exec(xml.slice(offset + 1, offset + 259));
    if (!start) throw xmlError('invalid tag or prohibited DTD declaration');
    if (stack.length > 128) throw xmlError('element nesting exceeds 128 levels');
    if (current === doc && doc.children.length) throw xmlError('multiple document elements');
    offset += 1 + start[0].length;
    const attrs = Object.create(null);
    const ns = Object.create(current.ns);
    attribute.lastIndex = offset;
    for (let match; (match = attribute.exec(xml));) {
      const [, key, , value] = match;
      if (Object.hasOwn(attrs, key) || value.includes('<')) throw xmlError('invalid or duplicate attribute ' + key);
      attrs[key] = decodeEntities(value.replace(/[\t\n]/g, ' '));
      if (key === 'xmlns') ns[''] = attrs[key];
      if (key.startsWith('xmlns:')) ns[key.slice(6)] = attrs[key];
      offset = attribute.lastIndex;
    }
    const tail = /^\s*(\/?)>/.exec(xml.slice(offset));
    if (!tail) throw xmlError('invalid attribute syntax on ' + start[1]);
    offset += tail[0].length;
    const qname = start[1];
    const [prefix, local] = qname.includes(':') ? qname.split(':') : ['', qname];
    if (prefix && !ns[prefix]) throw xmlError('undeclared namespace ' + prefix);
    for (const key of Object.keys(attrs)) {
      if (key.includes(':') && !key.startsWith('xmlns:') && !ns[key.split(':')[0]]) {
        throw xmlError('undeclared attribute namespace ' + key);
      }
    }
    const node = { qname, local, uri: ns[prefix] ?? '', ns, attrs, text: '', children: [] };
    current.children.push(node);
    if (!tail[1]) stack.push(node);
  }
  if (stack.length !== 1 || !doc.children.length) throw xmlError('missing or unclosed document element');
  return doc.children[0];
}

const all = (node, local) => node?.children.filter(child => child.local === local && allowedNamespaces.has(child.uri)) ?? [];
const at = (node, ...path) => path.reduce((parent, local) => all(parent, local)[0], node);
const value = node => node?.text.trim() ?? '';
const get = (node, ...path) => value(at(node, ...path));
const attr = (node, key) => node?.attrs[key] ?? '';
const decimalPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
export function xmlNumber(input) {
  if (input === '' || input == null) return null;
  if (!decimalPattern.test(input) || !Number.isFinite(Number(input))) return input;
  const number = Number(input);
  const normalized = String(input).replace(/^\+/, '').replace(/^(-?)0+(?=\d)/, '$1')
    .replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '').replace(/^(-?)\./, '$10.');
  return String(number) === normalized || number === 0 ? number : input;
}
const num = (node, ...path) => xmlNumber(get(node, ...path));
export const normalizeDate = input => String(input ?? '').trim()
  .replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3')
  .replace(/^(\d{4})-(\d{2})-(\d{2})(?:T| )\d{2}:\d{2}.*$/, '$1-$2-$3');

function profileOf(id, syntax) {
  if (/xrechnung/i.test(id)) return 'XRECHNUNG';
  if (/peppol/i.test(id)) return 'PEPPOL';
  if (/:basic$/i.test(id)) return 'BASIC';
  if (/:basicwl$/i.test(id)) return 'BASIC WL';
  if (/:minimum$/i.test(id)) return 'MINIMUM';
  if (/:extended$/i.test(id) || /#conformant#/i.test(id)) return 'EXTENDED';
  return syntax === 'CII' && id === GUIDELINES.EN16931 ? 'FACTUR-X' : 'EN16931';
}

function ciiParty(party) {
  const address = at(party, 'PostalTradeAddress');
  const contact = at(party, 'DefinedTradeContact');
  const legal = at(party, 'SpecifiedLegalOrganization', 'ID');
  const endpoint = at(party, 'URIUniversalCommunication', 'URIID');
  const taxes = all(party, 'SpecifiedTaxRegistration').map(tax => at(tax, 'ID'));
  return {
    name: get(party, 'Name'), vatId: value(taxes.find(id => ['VA', 'VAT'].includes(attr(id, 'schemeID')))),
    taxId: value(taxes.find(id => attr(id, 'schemeID') === 'FC')),
    siret: attr(legal, 'schemeID') === '0009' ? value(legal) : '',
    registrationId: value(legal), registrationScheme: attr(legal, 'schemeID'),
    endpointId: value(endpoint), endpointScheme: attr(endpoint, 'schemeID'),
    contactName: get(contact, 'PersonName') || get(contact, 'DepartmentName'),
    phone: get(contact, 'TelephoneUniversalCommunication', 'CompleteNumber'),
    email: get(contact, 'EmailURIUniversalCommunication', 'URIID'),
    address: {
      line1: get(address, 'LineOne'), line2: get(address, 'LineTwo'), line3: get(address, 'LineThree'),
      city: get(address, 'CityName'), postalCode: get(address, 'PostcodeCode'), country: get(address, 'CountryID'),
      region: get(address, 'CountrySubDivisionName'),
    },
  };
}

function ublParty(party) {
  const address = at(party, 'PostalAddress');
  const contact = at(party, 'Contact');
  const endpoint = at(party, 'EndpointID');
  const legal = at(party, 'PartyLegalEntity');
  const registration = at(legal, 'CompanyID');
  const taxes = all(party, 'PartyTaxScheme');
  const isVat = tax => get(tax, 'TaxScheme', 'ID').toUpperCase() === 'VAT';
  return {
    name: get(legal, 'RegistrationName') || get(party, 'PartyName', 'Name'),
    vatId: get(taxes.find(isVat), 'CompanyID'), taxId: get(taxes.find(tax => !isVat(tax)), 'CompanyID'),
    siret: attr(registration, 'schemeID') === '0009' ? value(registration) : '',
    registrationId: value(registration), registrationScheme: attr(registration, 'schemeID'),
    endpointId: value(endpoint), endpointScheme: attr(endpoint, 'schemeID'),
    contactName: get(contact, 'Name'), phone: get(contact, 'Telephone'), email: get(contact, 'ElectronicMail'),
    address: {
      line1: get(address, 'StreetName'), line2: get(address, 'AdditionalStreetName'),
      line3: get(address, 'AddressLine', 'Line'), city: get(address, 'CityName'),
      postalCode: get(address, 'PostalZone'), country: get(address, 'Country', 'IdentificationCode'),
      region: get(address, 'CountrySubentity'),
    },
  };
}

function readAdjustment(element, cii) {
  const category = at(element, cii ? 'CategoryTradeTax' : 'TaxCategory');
  return {
    charge: (cii ? get(element, 'ChargeIndicator', 'Indicator') : get(element, 'ChargeIndicator')) === 'true' ||
      (cii ? get(element, 'ChargeIndicator', 'Indicator') : get(element, 'ChargeIndicator')) === '1',
    amount: num(element, cii ? 'ActualAmount' : 'Amount'),
    reason: get(element, cii ? 'Reason' : 'AllowanceChargeReason'),
    reasonCode: get(element, cii ? 'ReasonCode' : 'AllowanceChargeReasonCode'),
    vatCategory: get(category, cii ? 'CategoryCode' : 'ID'),
    vatRate: num(category, cii ? 'RateApplicablePercent' : 'Percent'),
  };
}

function parseCii(root) {
  const context = at(root, 'ExchangedDocumentContext');
  const document = at(root, 'ExchangedDocument');
  const trade = at(root, 'SupplyChainTradeTransaction');
  const agreement = at(trade, 'ApplicableHeaderTradeAgreement');
  const settlement = at(trade, 'ApplicableHeaderTradeSettlement');
  const term = at(settlement, 'SpecifiedTradePaymentTerms');
  const means = at(settlement, 'SpecifiedTradeSettlementPaymentMeans');
  const sum = at(settlement, 'SpecifiedTradeSettlementHeaderMonetarySummation');
  const currency = get(settlement, 'InvoiceCurrencyCode');
  const buyer = ciiParty(at(agreement, 'BuyerTradeParty'));
  const buyerReference = get(agreement, 'BuyerReference');
  return {
    guidelineId: get(context, 'GuidelineSpecifiedDocumentContextParameter', 'ID'),
    processId: get(context, 'BusinessProcessSpecifiedDocumentContextParameter', 'ID'),
    id: get(document, 'ID'), typeCode: get(document, 'TypeCode'),
    issueDate: normalizeDate(get(document, 'IssueDateTime', 'DateTimeString')),
    dueDate: normalizeDate(get(term, 'DueDateDateTime', 'DateTimeString')),
    currency, buyerReference, orderReference: get(agreement, 'BuyerOrderReferencedDocument', 'IssuerAssignedID'),
    leitwegId: buyer.endpointScheme === '0204' ? buyer.endpointId : (/^\d{2,12}-/.test(buyerReference) ? buyerReference : ''),
    seller: ciiParty(at(agreement, 'SellerTradeParty')), buyer,
    payment: {
      meansCode: get(means, 'TypeCode'), iban: get(means, 'PayeePartyCreditorFinancialAccount', 'IBANID'),
      accountId: get(means, 'PayeePartyCreditorFinancialAccount', 'ProprietaryID'),
      bic: get(means, 'PayeeSpecifiedCreditorFinancialInstitution', 'BICID'), terms: get(term, 'Description'),
      reference: get(settlement, 'PaymentReference'),
    },
    lines: all(trade, 'IncludedSupplyChainTradeLineItem').map(line => {
      const price = at(line, 'SpecifiedLineTradeAgreement', 'NetPriceProductTradePrice');
      const delivery = at(line, 'SpecifiedLineTradeDelivery', 'BilledQuantity');
      const settlement = at(line, 'SpecifiedLineTradeSettlement');
      const vat = at(settlement, 'ApplicableTradeTax');
      return {
        id: get(line, 'AssociatedDocumentLineDocument', 'LineID'),
        buyerOrderLineReference: get(line, 'SpecifiedLineTradeAgreement', 'BuyerOrderReferencedDocument', 'LineID'),
        name: get(line, 'SpecifiedTradeProduct', 'Name'), quantity: xmlNumber(value(delivery)),
        unitCode: attr(delivery, 'unitCode'), unitPrice: num(price, 'ChargeAmount'), baseQuantity: num(price, 'BasisQuantity'),
        lineNetAmount: num(settlement, 'SpecifiedTradeSettlementLineMonetarySummation', 'LineTotalAmount'),
        vatCategory: get(vat, 'CategoryCode'), vatRate: num(vat, 'RateApplicablePercent'),
        adjustments: all(settlement, 'SpecifiedTradeAllowanceCharge').map(element => readAdjustment(element, true)),
      };
    }),
    adjustments: all(settlement, 'SpecifiedTradeAllowanceCharge').map(element => readAdjustment(element, true)),
    taxBreakdown: all(settlement, 'ApplicableTradeTax').map(tax => ({
      category: get(tax, 'CategoryCode'), rate: num(tax, 'RateApplicablePercent'),
      basisAmount: num(tax, 'BasisAmount'), taxAmount: num(tax, 'CalculatedAmount'),
      exemptionReason: get(tax, 'ExemptionReason'), exemptionReasonCode: get(tax, 'ExemptionReasonCode'),
    })),
    totals: {
      lineTotal: num(sum, 'LineTotalAmount'), allowanceTotal: num(sum, 'AllowanceTotalAmount'),
      chargeTotal: num(sum, 'ChargeTotalAmount'), taxBasisTotal: num(sum, 'TaxBasisTotalAmount'),
      taxTotal: xmlNumber(value(all(sum, 'TaxTotalAmount').find(amount => attr(amount, 'currencyID') === currency) ??
        all(sum, 'TaxTotalAmount').find(amount => !attr(amount, 'currencyID')))),
      grandTotal: num(sum, 'GrandTotalAmount'), duePayable: num(sum, 'DuePayableAmount'),
      prepaidAmount: num(sum, 'TotalPrepaidAmount'), roundingAmount: num(sum, 'RoundingAmount'),
    },
  };
}

function parseUbl(root) {
  const credit = root.local === 'CreditNote';
  const currency = get(root, 'DocumentCurrencyCode');
  const buyerReference = get(root, 'BuyerReference');
  const buyer = ublParty(at(root, 'AccountingCustomerParty', 'Party'));
  const means = at(root, 'PaymentMeans');
  const sum = at(root, 'LegalMonetaryTotal');
  const taxes = all(root, 'TaxTotal');
  const tax = taxes.find(tax => attr(at(tax, 'TaxAmount'), 'currencyID') === currency) ??
    taxes.find(tax => !attr(at(tax, 'TaxAmount'), 'currencyID'));
  const account = get(means, 'PayeeFinancialAccount', 'ID');
  return {
    guidelineId: get(root, 'CustomizationID'), processId: get(root, 'ProfileID'),
    id: get(root, 'ID'), typeCode: get(root, credit ? 'CreditNoteTypeCode' : 'InvoiceTypeCode'),
    issueDate: normalizeDate(get(root, 'IssueDate')),
    dueDate: normalizeDate(get(root, 'DueDate') || get(means, 'PaymentDueDate')),
    currency, buyerReference, orderReference: get(root, 'OrderReference', 'ID'),
    leitwegId: buyer.endpointScheme === '0204' ? buyer.endpointId : (/^\d{2,12}-/.test(buyerReference) ? buyerReference : ''),
    seller: ublParty(at(root, 'AccountingSupplierParty', 'Party')), buyer,
    payment: {
      meansCode: get(means, 'PaymentMeansCode'), iban: /^[A-Za-z]{2}\d{2}/.test(account) || get(means, 'PaymentMeansCode') === '58' ? account : '',
      accountId: /^[A-Za-z]{2}\d{2}/.test(account) || get(means, 'PaymentMeansCode') === '58' ? '' : account,
      bic: get(means, 'PayeeFinancialAccount', 'FinancialInstitutionBranch', 'ID'),
      terms: get(root, 'PaymentTerms', 'Note'), reference: get(means, 'PaymentID'),
    },
    lines: all(root, credit ? 'CreditNoteLine' : 'InvoiceLine').map(line => {
      const quantity = at(line, credit ? 'CreditedQuantity' : 'InvoicedQuantity');
      const item = at(line, 'Item');
      const price = at(line, 'Price');
      const vat = at(item, 'ClassifiedTaxCategory');
      return {
        id: get(line, 'ID'), buyerOrderLineReference: get(line, 'OrderLineReference', 'LineID'),
        name: get(item, 'Name'), quantity: xmlNumber(value(quantity)), unitCode: attr(quantity, 'unitCode'),
        unitPrice: num(price, 'PriceAmount'), baseQuantity: num(price, 'BaseQuantity'),
        lineNetAmount: num(line, 'LineExtensionAmount'), vatCategory: get(vat, 'ID'),
        vatRate: num(vat, 'Percent'), adjustments: all(line, 'AllowanceCharge').map(element => readAdjustment(element, false)),
      };
    }),
    adjustments: all(root, 'AllowanceCharge').map(element => readAdjustment(element, false)),
    taxBreakdown: all(tax, 'TaxSubtotal').map(tax => ({
      category: get(tax, 'TaxCategory', 'ID'), rate: num(tax, 'TaxCategory', 'Percent'),
      basisAmount: num(tax, 'TaxableAmount'), taxAmount: num(tax, 'TaxAmount'),
      exemptionReason: get(tax, 'TaxCategory', 'TaxExemptionReason'),
      exemptionReasonCode: get(tax, 'TaxCategory', 'TaxExemptionReasonCode'),
    })),
    totals: {
      lineTotal: num(sum, 'LineExtensionAmount'), allowanceTotal: num(sum, 'AllowanceTotalAmount'),
      chargeTotal: num(sum, 'ChargeTotalAmount'), taxBasisTotal: num(sum, 'TaxExclusiveAmount'),
      taxTotal: num(tax, 'TaxAmount'), grandTotal: num(sum, 'TaxInclusiveAmount'), duePayable: num(sum, 'PayableAmount'),
      prepaidAmount: num(sum, 'PrepaidAmount'), roundingAmount: num(sum, 'PayableRoundingAmount'),
    },
  };
}

export function parseInvoiceXml(xmlText) {
  const root = parseTree(xmlText);
  const syntax = root.local === 'CrossIndustryInvoice' && (!root.uri || root.uri === CII) ? 'CII' :
    ['Invoice', 'CreditNote'].includes(root.local) && (!root.uri || root.uri === UBL + root.local + '-2') ? 'UBL' : '';
  if (!syntax) throw xmlError('expected a CII CrossIndustryInvoice or UBL Invoice/CreditNote');
  const invoice = syntax === 'CII' ? parseCii(root) : parseUbl(root);
  return { syntax, profile: profileOf(invoice.guidelineId, syntax), ...invoice, rawXml: xmlText };
}

export function escapeXml(value) {
  const text = String(value ?? '');
  if (!validChars.test(text)) throw xmlError('field contains illegal characters');
  return text.replace(/[<>&"']/g, char => escapedCharacters[char]);
}

function plainNumber(value) {
  if (!Number.isFinite(value)) throw xmlError('expected a finite number');
  const [mantissa, exponent] = String(value).split('e');
  if (exponent === undefined) return mantissa;
  const sign = mantissa.startsWith('-') ? '-' : '';
  const [whole, fraction = ''] = mantissa.slice(sign.length).split('.');
  const digits = whole + fraction;
  const point = whole.length + Number(exponent);
  if (point <= 0) return sign + '0.' + '0'.repeat(-point) + digits;
  if (point >= digits.length) return sign + digits.padEnd(point, '0');
  return sign + digits.slice(0, point) + '.' + digits.slice(point);
}

const tag = (name, contents, attributes = '') => '<' + name + attributes + '>' + contents + '</' + name + '>';
const leaf = (name, contents, attrs = {}) => contents == null || contents === '' ? '' :
  tag(name, escapeXml(typeof contents === 'number' ? plainNumber(contents) : contents), Object.entries(attrs).map(([key, val]) => val == null || val === '' ? '' :
    ' ' + key + '="' + escapeXml(val) + '"').join(''));
const group = (name, contents) => contents ? tag(name, contents) : '';
const ram = (name, contents, attrs) => leaf('ram:' + name, contents, attrs);
const rgroup = (name, contents) => group('ram:' + name, contents);
const cbc = (name, contents, attrs) => leaf('cbc:' + name, contents, attrs);
const cac = (name, contents) => group('cac:' + name, contents);
const header = '<?xml version="1.0" encoding="UTF-8"?>\n';
const ciiDate = date => leaf('udt:DateTimeString', normalizeDate(date).replaceAll('-', ''), { format: '102' });
const rawDate = date => normalizeDate(date);
const legalId = party => party.siret || party.registrationId;
const legalScheme = party => party.siret ? '0009' : party.registrationScheme;

function writeCiiParty(party = {}) {
  const address = party.address ?? {};
  return ram('Name', party.name) + rgroup('SpecifiedLegalOrganization', ram('ID', legalId(party), { schemeID: legalScheme(party) })) +
    rgroup('DefinedTradeContact', ram('PersonName', party.contactName) +
      rgroup('TelephoneUniversalCommunication', ram('CompleteNumber', party.phone)) +
      rgroup('EmailURIUniversalCommunication', ram('URIID', party.email))) +
    rgroup('PostalTradeAddress', ram('PostcodeCode', address.postalCode) + ram('LineOne', address.line1) +
      ram('LineTwo', address.line2) + ram('LineThree', address.line3) + ram('CityName', address.city) +
      ram('CountryID', address.country) + ram('CountrySubDivisionName', address.region)) +
    rgroup('URIUniversalCommunication', ram('URIID', party.endpointId, { schemeID: party.endpointScheme })) +
    rgroup('SpecifiedTaxRegistration', ram('ID', party.vatId, { schemeID: 'VA' })) +
    rgroup('SpecifiedTaxRegistration', ram('ID', party.taxId, { schemeID: 'FC' }));
}

function ciiVat(category, rate, breakdown) {
  return rgroup('ApplicableTradeTax', ram('CalculatedAmount', breakdown?.taxAmount) + ram('TypeCode', 'VAT') +
    ram('ExemptionReason', breakdown?.exemptionReason) + ram('BasisAmount', breakdown?.basisAmount) +
    ram('CategoryCode', category) + ram('ExemptionReasonCode', breakdown?.exemptionReasonCode) +
    ram('RateApplicablePercent', rate));
}

function ciiAdjustment(adjustment) {
  return rgroup('SpecifiedTradeAllowanceCharge',
    rgroup('ChargeIndicator', leaf('udt:Indicator', adjustment.charge ? 'true' : 'false')) +
    ram('ActualAmount', adjustment.amount) + ram('ReasonCode', adjustment.reasonCode) + ram('Reason', adjustment.reason) +
    rgroup('CategoryTradeTax', adjustment.vatCategory ? ram('TypeCode', 'VAT') +
      ram('CategoryCode', adjustment.vatCategory) + ram('RateApplicablePercent', adjustment.vatRate) : ''));
}

export function generateCiiXml(invoice, options = {}) {
  const profile = options.profile ?? (['XRECHNUNG', 'BASIC'].includes(invoice.profile) ? invoice.profile : 'EN16931');
  if (!['EN16931', 'BASIC', 'XRECHNUNG'].includes(profile)) throw new RangeError('Unsupported CII profile: ' + profile);
  const { payment = {}, totals = {} } = invoice;
  const context = rgroup('BusinessProcessSpecifiedDocumentContextParameter',
    ram('ID', invoice.processId || (profile === 'XRECHNUNG' ? BUSINESS_PROCESS : ''))) +
    rgroup('GuidelineSpecifiedDocumentContextParameter', ram('ID', GUIDELINES[profile]));
  const document = ram('ID', invoice.id) + ram('TypeCode', invoice.typeCode) +
    rgroup('IssueDateTime', ciiDate(invoice.issueDate));
  const lines = (invoice.lines ?? []).map(line => rgroup('IncludedSupplyChainTradeLineItem',
    rgroup('AssociatedDocumentLineDocument', ram('LineID', line.id)) +
    rgroup('SpecifiedTradeProduct', ram('Name', line.name)) +
    rgroup('SpecifiedLineTradeAgreement',
      rgroup('BuyerOrderReferencedDocument', ram('LineID', line.buyerOrderLineReference)) +
      rgroup('NetPriceProductTradePrice', ram('ChargeAmount', line.unitPrice) +
        ram('BasisQuantity', line.baseQuantity, { unitCode: line.unitCode }))) +
    rgroup('SpecifiedLineTradeDelivery', ram('BilledQuantity', line.quantity, { unitCode: line.unitCode })) +
    rgroup('SpecifiedLineTradeSettlement', ciiVat(line.vatCategory, line.vatRate) +
      (line.adjustments ?? []).map(ciiAdjustment).join('') +
      rgroup('SpecifiedTradeSettlementLineMonetarySummation', ram('LineTotalAmount', line.lineNetAmount))))).join('\n');
  const agreement = ram('BuyerReference', invoice.buyerReference) +
    rgroup('SellerTradeParty', writeCiiParty(invoice.seller)) + rgroup('BuyerTradeParty', writeCiiParty(invoice.buyer)) +
    rgroup('BuyerOrderReferencedDocument', ram('IssuerAssignedID', invoice.orderReference));
  const settlement = ram('PaymentReference', payment.reference) + ram('InvoiceCurrencyCode', invoice.currency) +
    rgroup('SpecifiedTradeSettlementPaymentMeans', ram('TypeCode', payment.meansCode) +
      rgroup('PayeePartyCreditorFinancialAccount', ram('IBANID', payment.iban) + ram('ProprietaryID', payment.accountId)) +
      rgroup('PayeeSpecifiedCreditorFinancialInstitution', ram('BICID', payment.bic))) +
    (invoice.taxBreakdown ?? []).map(tax => ciiVat(tax.category, tax.rate, tax)).join('') +
    (invoice.adjustments ?? []).map(ciiAdjustment).join('') +
    rgroup('SpecifiedTradePaymentTerms', ram('Description', payment.terms) +
      rgroup('DueDateDateTime', ciiDate(invoice.dueDate))) +
    rgroup('SpecifiedTradeSettlementHeaderMonetarySummation', ram('LineTotalAmount', totals.lineTotal) +
      ram('ChargeTotalAmount', totals.chargeTotal) + ram('AllowanceTotalAmount', totals.allowanceTotal) +
      ram('TaxBasisTotalAmount', totals.taxBasisTotal) + ram('TaxTotalAmount', totals.taxTotal, { currencyID: invoice.currency }) +
      ram('RoundingAmount', totals.roundingAmount) + ram('GrandTotalAmount', totals.grandTotal) +
      ram('TotalPrepaidAmount', totals.prepaidAmount) + ram('DuePayableAmount', totals.duePayable));
  return header + tag('rsm:CrossIndustryInvoice',
    '\n' + tag('rsm:ExchangedDocumentContext', context) + '\n' + tag('rsm:ExchangedDocument', document) + '\n' +
    tag('rsm:SupplyChainTradeTransaction', '\n' + lines + '\n' + rgroup('ApplicableHeaderTradeAgreement', agreement) +
      '\n<ram:ApplicableHeaderTradeDelivery/>\n' + rgroup('ApplicableHeaderTradeSettlement', settlement) + '\n') + '\n',
    ' xmlns:rsm="' + CII + '" xmlns:ram="' + RAM + '" xmlns:udt="' + UDT + '"') + '\n';
}

function writeUblParty(party = {}) {
  const address = party.address ?? {};
  return cac('Party', cbc('EndpointID', party.endpointId, { schemeID: party.endpointScheme }) +
    cac('PostalAddress', cbc('StreetName', address.line1) + cbc('AdditionalStreetName', address.line2) +
      cbc('CityName', address.city) + cbc('PostalZone', address.postalCode) + cbc('CountrySubentity', address.region) +
      cac('AddressLine', cbc('Line', address.line3)) + cac('Country', cbc('IdentificationCode', address.country))) +
    cac('PartyTaxScheme', party.vatId ? cbc('CompanyID', party.vatId) + cac('TaxScheme', cbc('ID', 'VAT')) : '') +
    cac('PartyTaxScheme', party.taxId ? cbc('CompanyID', party.taxId) + cac('TaxScheme', cbc('ID', 'FC')) : '') +
    cac('PartyLegalEntity', cbc('RegistrationName', party.name) + cbc('CompanyID', legalId(party), { schemeID: legalScheme(party) })) +
    cac('Contact', cbc('Name', party.contactName) + cbc('Telephone', party.phone) + cbc('ElectronicMail', party.email)));
}

function ublVat(element, category, rate, tax) {
  return cac(element, cbc('ID', category) + cbc('Percent', rate) + cbc('TaxExemptionReasonCode', tax?.exemptionReasonCode) +
    cbc('TaxExemptionReason', tax?.exemptionReason) + cac('TaxScheme', cbc('ID', 'VAT')));
}

export const CREDIT_TYPES = new Set(['81', '83', '261', '262', '296', '308', '381', '396', '420', '458', '502', '503', '532']);

export function generateUblXml(invoice, options = {}) {
  const profile = options.profile ?? 'PEPPOL';
  if (!['EN16931', 'PEPPOL', 'XRECHNUNG'].includes(profile)) throw new RangeError('Unsupported UBL profile: ' + profile);
  const { payment = {}, totals = {}, currency } = invoice;
  const credit = CREDIT_TYPES.has(String(invoice.typeCode));
  const root = credit ? 'CreditNote' : 'Invoice';
  const amt = (name, content) => cbc(name, content, { currencyID: currency });
  const adjust = item => cac('AllowanceCharge', cbc('ChargeIndicator', item.charge ? 'true' : 'false') +
    cbc('AllowanceChargeReasonCode', item.reasonCode) + cbc('AllowanceChargeReason', item.reason) + amt('Amount', item.amount) +
    (item.vatCategory ? ublVat('TaxCategory', item.vatCategory, item.vatRate) : ''));
  const document = cbc('CustomizationID', GUIDELINES[profile]) +
    cbc('ProfileID', invoice.processId || (profile !== 'EN16931' ? BUSINESS_PROCESS : '')) +
    cbc('ID', invoice.id) + cbc('IssueDate', rawDate(invoice.issueDate)) +
    (credit ? '' : cbc('DueDate', rawDate(invoice.dueDate))) + cbc(root + 'TypeCode', invoice.typeCode) +
    cbc('DocumentCurrencyCode', currency) + cbc('BuyerReference', invoice.buyerReference) +
    cac('OrderReference', cbc('ID', invoice.orderReference));
  const parties = cac('AccountingSupplierParty', writeUblParty(invoice.seller)) +
    cac('AccountingCustomerParty', writeUblParty(invoice.buyer));
  const terms = cac('PaymentMeans', cbc('PaymentMeansCode', payment.meansCode) +
    (credit && payment.meansCode ? cbc('PaymentDueDate', rawDate(invoice.dueDate)) : '') + cbc('PaymentID', payment.reference) +
    cac('PayeeFinancialAccount', cbc('ID', payment.iban || payment.accountId) +
      cac('FinancialInstitutionBranch', cbc('ID', payment.bic)))) +
    cac('PaymentTerms', cbc('Note', payment.terms || (credit && !payment.meansCode && invoice.dueDate ? 'Due ' + rawDate(invoice.dueDate) : '')));
  const taxes = cac('TaxTotal', amt('TaxAmount', totals.taxTotal) + (invoice.taxBreakdown ?? []).map(tax =>
    cac('TaxSubtotal', amt('TaxableAmount', tax.basisAmount) + amt('TaxAmount', tax.taxAmount) +
      ublVat('TaxCategory', tax.category, tax.rate, tax))).join(''));
  const sum = cac('LegalMonetaryTotal', amt('LineExtensionAmount', totals.lineTotal) + amt('TaxExclusiveAmount', totals.taxBasisTotal) +
    amt('TaxInclusiveAmount', totals.grandTotal) + amt('AllowanceTotalAmount', totals.allowanceTotal) +
    amt('ChargeTotalAmount', totals.chargeTotal) + amt('PrepaidAmount', totals.prepaidAmount) +
    amt('PayableRoundingAmount', totals.roundingAmount) + amt('PayableAmount', totals.duePayable));
  const lines = (invoice.lines ?? []).map(line => cac(root + 'Line',
    cbc('ID', line.id) + cbc(credit ? 'CreditedQuantity' : 'InvoicedQuantity', line.quantity, { unitCode: line.unitCode }) +
    amt('LineExtensionAmount', line.lineNetAmount) + cac('OrderLineReference', cbc('LineID', line.buyerOrderLineReference)) +
    (line.adjustments ?? []).map(adjust).join('') + cac('Item', cbc('Name', line.name) + ublVat('ClassifiedTaxCategory', line.vatCategory, line.vatRate)) +
    cac('Price', amt('PriceAmount', line.unitPrice) + cbc('BaseQuantity', line.baseQuantity, { unitCode: line.unitCode })))).join('\n');
  return header + tag(root,
    '\n' + [document, parties, terms, (invoice.adjustments ?? []).map(adjust).join(''), taxes, sum, lines].filter(Boolean).join('\n') + '\n',
    ' xmlns="' + UBL + root + '-2" xmlns:cbc="' + CBC + '" xmlns:cac="' + CAC + '"') + '\n';
}

