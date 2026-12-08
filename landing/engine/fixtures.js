import { generateCiiXml, generateUblXml } from './xml.js';
import { autoRepairInvoice } from './rules.js';

const pay = { meansCode: '58', iban: 'FR1420041010050500013M02606', bic: 'PSSTFRPPMON',
  terms: 'SEPA bank transfer within 30 days.', reference: 'INV-FR-2026-001' };
const france = {
  id: 'INV-FR-2026-001', typeCode: '380', issueDate: '2026-01-15', dueDate: '2026-02-14',
  currency: 'EUR', buyerReference: 'PO-LYON-2026-031',
  seller: {
    name: 'Atelier Lumière SAS', vatId: 'FR44732829320', siret: '73282932000074',
    endpointId: '73282932000074', endpointScheme: '0009', contactName: 'Camille Laurent',
    phone: '+33 1 84 80 20 10', email: 'facturation@atelier-lumiere.example',
    address: { line1: '18 rue du Faubourg', postalCode: '75010', city: 'Paris', country: 'FR' },
  },
  buyer: {
    name: 'Rhône Distribution SAS', vatId: 'FR99552081118', endpointId: '552081118', endpointScheme: '0002',
    email: 'finance@rhone-distribution.example', address: { line1: '24 quai du Rhône', postalCode: '69002', city: 'Lyon', country: 'FR' },
  },
  payment: pay,
  lines: [
    { id: '1', name: 'Éclairage LED de vitrine – série Confluence', quantity: 3, unitCode: 'C62', unitPrice: 92.45, vatCategory: 'S', vatRate: 20 },
    { id: '2', name: 'Catalogue imprimé', quantity: 20, unitCode: 'C62', unitPrice: 8.25, vatCategory: 'S', vatRate: 5.5 },
  ],
  adjustments: [
    { charge: false, amount: 12.35, reason: 'Trade discount', vatCategory: 'S', vatRate: 20 },
    { charge: true, amount: 14.8, reason: 'Freight', vatCategory: 'S', vatRate: 20 },
  ],
  totals: { prepaidAmount: 30, roundingAmount: 0.01 },
};
const germany = {
  id: 'XR-2026-0042', typeCode: '380', issueDate: '2026-01-12', dueDate: '2026-02-11',
  currency: 'EUR', buyerReference: '',
  seller: {
    name: 'Weser Messtechnik GmbH', vatId: 'DE123456789', endpointId: '123456789', endpointScheme: '9930',
    contactName: 'Mara König', phone: '+49 421 555 0110', email: 'rechnung@weser-messtechnik.example',
    address: { line1: 'Am Wall 18', postalCode: '28195', city: 'Bremen', country: 'DE' },
  },
  buyer: {
    name: 'Amt für Infrastruktur Bremen (Beispiel)', endpointId: '04011000-1234512345-06', endpointScheme: '0204',
    address: { line1: 'Bahnhofsplatz 1', postalCode: '28195', city: 'Bremen', country: 'DE' },
  },
  payment: { meansCode: '58', iban: 'DE00370400440532013000', accountId: 'DE89370400440532013000',
    bic: 'COBADEFFXXX', terms: 'Zahlbar innerhalb von 30 Tagen.', reference: 'XR-2026-0042' },
  lines: [
    { id: '1', name: 'Kalibrierung Drucksensor', quantity: 2, unitCode: 'C62', unitPrice: 110.55, vatCategory: 'S', vatRate: 19 },
    { id: '2', name: 'Prüfprotokoll', quantity: 1, unitCode: 'C62', unitPrice: 35, vatCategory: 'S', vatRate: 19 },
  ],
};

const broken = autoRepairInvoice(germany).repaired;
broken.buyerReference = '';
broken.payment = germany.payment;
broken.totals.grandTotal += 7;
broken.totals.duePayable += 7;
const ready = autoRepairInvoice(france).repaired;

export const SAMPLES = Object.freeze({
  brokenXrechnungXml: generateCiiXml(broken, { profile: 'XRECHNUNG' }),
  validFacturXCiiXml: generateCiiXml(ready),
  validPeppolUblXml: generateUblXml({ ...ready, id: 'BIS-2026-0145', payment: { ...pay, reference: 'BIS-2026-0145' } }),
  stripeOrdersCsv: [
    'Invoice ID,Created Date (UTC),Due Date,Currency,Customer Name,Customer Email,Customer Country,Customer Tax ID,Seller Name,Seller Country,Seller VAT ID,Description,Quantity,Unit Price,VAT Rate,Buyer Reference',
    'in_202601001,2026-01-15 10:30:00,2026-02-14,eur,Studio Grafiek BV,boekhouding@studio-grafiek.example,NL,NL123456789B01,Atelier Lumière SAS,FR,FR44732829320,"Digital archive, January",1,49.90,20,PO-2026-11',
    'in_202601001,,,,,,,,,,,Processing credits,3,10.05,20,',
    'in_202601002,2026-01-16 13:05:00,2026-02-15,eur,Bureau Créatif SARL,compta@bureau-creatif.example,FR,,Atelier Lumière SAS,FR,FR44732829320,Design subscription,2,120.00,20,PO-2026-12',
  ].join('\n') + '\n',
});

