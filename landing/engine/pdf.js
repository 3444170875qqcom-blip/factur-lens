import { inflateZlib } from './deflate.js';
import { fontBase64 } from './pdf-font.js';
import { escapeXml, generateCiiXml } from './xml.js';

const encoder = new TextEncoder();
const binaryText = new TextDecoder('windows-1252');
const utf8 = new TextDecoder('utf-8', { fatal: true });
const MAX_PDF = 64 * 1024 * 1024;
const MAX_STREAM = 16 * 1024 * 1024;
const attachmentName = /^(?:factur-x|zugferd-invoice|xrechnung|zugferd)\.xml$/i;
const PDF_ID_NS = 'http://www.aiim.org/pdfa/ns/id/';
const FACTUR_X_NS = 'urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#';
const hex = (n, width) => n.toString(16).padStart(width, '0').toUpperCase();

function xmlFromBytes(bytes) {
  let decoder = utf8;
  if (bytes[0] === 0xff && bytes[1] === 0xfe || bytes[0] === 0x3c && bytes[1] === 0) {
    decoder = new TextDecoder('utf-16le', { fatal: true });
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff || bytes[0] === 0 && bytes[1] === 0x3c) {
    decoder = new TextDecoder('utf-16be', { fatal: true });
  }
  return decoder.decode(bytes);
}

function streamData(object) {
  if (!object.bytes) throw new Error('PDF stream is missing or malformed');
  const filter = /\/Filter\s*(\[[^\]]*\]|\/[^\s/<>\[\]]+)/.exec(object.body)?.[1];
  if (!filter) {
    if (object.bytes.length > MAX_STREAM) throw new Error('PDF stream exceeds the size limit');
    return object.bytes;
  }
  if (!/^(?:\/(?:FlateDecode|Fl)|\[\s*\/(?:FlateDecode|Fl)\s*\])$/.test(filter)) {
    throw new Error('Unsupported PDF stream filter ' + filter);
  }
  if (/\/Predictor\s+(?:[2-9]|\d{2,})\b/.test(object.body)) {
    throw new Error('Unsupported predictor on invoice attachment stream');
  }
  return inflateZlib(object.bytes, MAX_STREAM);
}

const objRef = (id, generation) => id + ' ' + generation;

function readPdfObjects(bytes, text) {
  const objects = new Map();
  const headers = /(?:^|[\r\n \t])(\d+)\s+(\d+)\s+obj\b/g;
  for (let header; (header = headers.exec(text));) {
    const [, id, generation] = header;
    const start = headers.lastIndex;
    const close = text.indexOf('endobj', start);
    if (close === -1) break;
    const chunk = text.slice(start, close);
    const stream = /(?:^|[\r\n \t>])stream(?:\r\n|\n|\r)/.exec(chunk);
    if (!stream) {
      objects.set(objRef(id, generation), { body: chunk });
      headers.lastIndex = close + 6;
      continue;
    }
    const body = chunk.slice(0, stream.index);
    const dataStart = start + stream.index + stream[0].length;
    const lengthSpec = /\/Length\s+(\d+)(?:\s+(\d+)\s+R\b)?/.exec(body);
    let length = Number(lengthSpec?.[1]);
    if (lengthSpec?.[2]) {
      const ref = objRef(lengthSpec[1], lengthSpec[2]);
      const known = objects.get(ref)?.body.trim();
      const forward = new RegExp('(?:^|[\\r\\n \\t])' + lengthSpec[1] + '\\s+' + lengthSpec[2] +
        '\\s+obj\\s+(\\d+)\\s+endobj\\b', 'g');
      forward.lastIndex = dataStart;
      length = Number(known ?? forward.exec(text)?.[1]);
    }
    let endStream = dataStart + length;
    if (Number.isSafeInteger(length) && length >= 0 && endStream <= bytes.length) {
      const ending = /^(?:\r\n|\r|\n)?endstream\b/.exec(text.slice(endStream, endStream + 15));
      if (ending) {
        const endObject = text.indexOf('endobj', endStream + ending[0].length);
        if (endObject !== -1) {
          objects.set(objRef(id, generation), { body, bytes: bytes.subarray(dataStart, endStream) });
          headers.lastIndex = endObject + 6;
          continue;
        }
      }
    }
    // A stream with an invalid /Length is recorded as malformed rather than guessing its bytes.
    objects.set(objRef(id, generation), { body });
    endStream = text.indexOf('endstream', dataStart);
    const endObject = endStream === -1 ? close : text.indexOf('endobj', endStream + 9);
    headers.lastIndex = (endObject === -1 ? close : endObject) + 6;
  }
  for (const object of [...objects.values()]) {
    if (!/\/Type\s*\/ObjStm\b/.test(object.body)) continue;
    const count = Number(/\/N\s+(\d+)/.exec(object.body)?.[1]);
    const first = Number(/\/First\s+(\d+)/.exec(object.body)?.[1]);
    const inflated = binaryText.decode(streamData(object));
    if (!Number.isSafeInteger(first) || first > inflated.length || !Number.isSafeInteger(count) || count > 100000) {
      throw new Error('Invalid PDF object stream index');
    }
    const index = inflated.slice(0, first).trim().split(/\s+/).map(Number);
    if (index.length !== count * 2) throw new Error('Invalid PDF object stream entries');
    for (let i = 0; i < index.length; i += 2) {
      const from = first + index[i + 1];
      const to = i + 3 < index.length ? first + index[i + 3] : inflated.length;
      if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < first || to < from || to > inflated.length) {
        throw new Error('Invalid PDF compressed object bounds');
      }
      const ref = objRef(index[i], 0);
      if (!objects.has(ref)) objects.set(ref, { body: inflated.slice(from, to) });
    }
  }
  return objects;
}

function filenameFrom(token) {
  if (token.startsWith('<')) {
    const chars = token.slice(1, -1).replace(/\s/g, '');
    const pairs = (chars.length % 2 ? chars + '0' : chars).match(/../g) ?? [];
    const bytes = Uint8Array.from(pairs, pair => Number.parseInt(pair, 16));
    return bytes[0] === 0xfe && bytes[1] === 0xff ? xmlFromBytes(bytes) : binaryText.decode(bytes);
  }
  return token.slice(1, -1).replace(/\\(?:([0-7]{1,3})|(\r\n|[\r\n])|([\s\S]))/g,
    (_, octal, eol, char) => octal ? String.fromCharCode(Number.parseInt(octal, 8) & 255) : eol ? '' :
      ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' }[char] ?? char));
}

function metadataValue(xmp, name) {
  const prefix = '[\\w.-]+:';
  return new RegExp('<' + prefix + name + '(?:\\s[^>]*)?>\\s*([^<]+?)\\s*</' + prefix + name + '\\s*>').exec(xmp)?.[1] ??
    new RegExp(prefix + name + '\\s*=\\s*["\']([^"\']+)["\']').exec(xmp)?.[1] ?? '';
}

export function extractXmlFromPdfA3(bytes) {
  let pdfA3Detected = false;
  const failure = error => ({ xml: null, filename: null, pdfA3Detected, error });
  if (bytes instanceof ArrayBuffer) bytes = new Uint8Array(bytes);
  if (!(bytes instanceof Uint8Array)) return failure('Expected PDF bytes as a Uint8Array or ArrayBuffer.');
  if (bytes.byteLength > MAX_PDF) return failure('PDF exceeds the 64 MiB input limit.');
  if (!/^%PDF-\d\.\d/.test(binaryText.decode(bytes.subarray(0, 12)))) return failure('Input is not a PDF document.');
  try {
    const objects = readPdfObjects(bytes, binaryText.decode(bytes));
    let declaredName = '';
    for (const object of objects.values()) {
      if (!object.bytes || !/\/Type\s*\/Metadata\b/.test(object.body)) continue;
      // An unreadable metadata stream is independent of the associated invoice stream.
      let xmp;
      try {
        xmp = xmlFromBytes(streamData(object));
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        xmp = '';
      }
      if (xmp.includes(PDF_ID_NS) && metadataValue(xmp, 'part') === '3') pdfA3Detected = true;
      const name = metadataValue(xmp, 'DocumentFileName');
      if (attachmentName.test(name)) declaredName = name;
    }
    const named = [];
    const recognized = filename => attachmentName.test(filename) || (declaredName && filename === declaredName);
    const pdfString = String.raw`\((?:\\[\s\S]|[^\\()])*\)|<(?!<)[0-9a-fA-F\s]+>`;
    const fileToken = new RegExp('/(UF|F)\\s*(' + pdfString + ')', 'g');
    const paired = new RegExp('(' + pdfString + ')\\s+(\\d+)\\s+(\\d+)\\s+R\\b', 'g');
    for (const object of objects.values()) {
      const ef = /\/EF\s*<<([\s\S]*?)>>/.exec(object.body)?.[1];
      if (ef) {
        const names = [...object.body.matchAll(fileToken)].sort((a, b) => a[1] === 'UF' ? -1 : b[1] === 'UF' ? 1 : 0);
        for (const [, key, token] of names) {
          const filename = filenameFrom(token);
          if (!recognized(filename)) continue;
          const reference = new RegExp('/' + key + '\\s+(\\d+)\\s+(\\d+)\\s+R').exec(ef) ??
            /\/(?:UF|F)\s+(\d+)\s+(\d+)\s+R/.exec(ef);
          if (reference) named.push([filename, objRef(reference[1], reference[2])]);
          else if (object.bytes) named.push([filename, object]);
          break;
        }
      }
      // Also accept a directly named embedded file and legacy name-tree links.
      if (/\/Type\s*\/EmbeddedFile\b/.test(object.body)) {
        for (const [, , token] of object.body.matchAll(fileToken)) {
          const filename = filenameFrom(token);
          if (recognized(filename)) named.push([filename, object]);
        }
      }
      for (const tree of object.body.matchAll(/\/Names\s*\[([\s\S]*?)\]/g)) {
        for (const [, token, id, generation] of tree[1].matchAll(paired)) {
          const filename = filenameFrom(token);
          if (!recognized(filename)) continue;
          const file = objects.get(objRef(id, generation));
          const ref = /\/EF\s*<<[\s\S]*?\/(?:UF|F)\s+(\d+)\s+(\d+)\s+R/.exec(file?.body ?? '');
          named.push([filename, ref ? objRef(ref[1], ref[2]) : objRef(id, generation)]);
        }
      }
    }
    if (!named.length) return failure('No embedded Factur-X, ZUGFeRD, or XRechnung XML found. This may be a plain PDF.');
    const issues = new Set();
    for (const [filename, reference] of named.sort(([a], [b]) => Number(b === declaredName) - Number(a === declaredName))) {
      try {
        const object = typeof reference === 'string' ? objects.get(reference) : reference;
        if (!object?.bytes) throw new Error('Attachment stream is missing or has an invalid length');
        const xml = xmlFromBytes(streamData(object));
        if (!xml.trimStart().startsWith('<')) throw new Error('Attachment is not XML text');
        return { xml, filename, pdfA3Detected };
      } catch (error) {
        issues.add(error.message);
      }
    }
    return failure('Embedded invoice XML could not be read: ' + [...issues].join('; '));
  } catch (error) {
    return failure('Could not read PDF structure: ' + error.message);
  }
}

function joinBytes(chunks) {
  const bytes = new Uint8Array(chunks.reduce((length, chunk) => length + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

function string16(value, bom = false) {
  let result = bom ? 'FEFF' : '';
  for (let i = 0; i < value.length; i++) result += hex(value.charCodeAt(i), 4);
  return '<' + result + '>';
}

function xmpPacket(invoice, profile) {
  const prop = (name, explanation) => '<rdf:li rdf:parseType="Resource"><pdfaProperty:name>' + name +
    '</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category>' +
    '<pdfaProperty:description>' + explanation + '</pdfaProperty:description></rdf:li>';
  const title = escapeXml('Invoice ' + invoice.id);
  return [
    '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    '<rdf:Description rdf:about="" xmlns:pdfaid="' + PDF_ID_NS + '"><pdfaid:part>3</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance></rdf:Description>',
    '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">' +
      '<dc:title><rdf:Alt><rdf:li xml:lang="x-default">' + title + '</rdf:li></rdf:Alt></dc:title>' +
      '<dc:format>application/pdf</dc:format><pdf:Producer>FacturLens 0.5.0</pdf:Producer></rdf:Description>',
    '<rdf:Description rdf:about="" xmlns:fx="' + FACTUR_X_NS + '"><fx:DocumentType>INVOICE</fx:DocumentType>' +
      '<fx:DocumentFileName>factur-x.xml</fx:DocumentFileName><fx:Version>1.0</fx:Version>' +
      '<fx:ConformanceLevel>' + profile + '</fx:ConformanceLevel></rdf:Description>',
    '<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" ' +
      'xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">' +
      '<pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource">' +
      '<pdfaSchema:schema>Factur-X PDF/A Extension Schema</pdfaSchema:schema><pdfaSchema:namespaceURI>' + FACTUR_X_NS +
      '</pdfaSchema:namespaceURI><pdfaSchema:prefix>fx</pdfaSchema:prefix><pdfaSchema:property><rdf:Seq>',
    prop('DocumentFileName', 'Name of the embedded invoice XML'),
    prop('DocumentType', 'Invoice document type'),
    prop('Version', 'Version of the Factur-X metadata schema'),
    prop('ConformanceLevel', 'Invoice XML profile'),
    '</rdf:Seq></pdfaSchema:property></rdf:li></rdf:Bag></pdfaExtension:schemas></rdf:Description>',
    '</rdf:RDF></x:xmpmeta>',
    '<?xpacket end="w"?>',
  ].join('\n');
}

function srgbProfile() {
  const fixed = (view, offset, number) => view.setInt32(offset, Math.round(number * 65536));
  const bytes = (length, type) => {
    const data = new Uint8Array(length);
    data.set(encoder.encode(type));
    return [data, new DataView(data.buffer)];
  };
  const xyz = values => {
    const [data, view] = bytes(20, 'XYZ ');
    values.forEach((value, i) => fixed(view, 8 + 4 * i, value));
    return data;
  };
  const text = value => {
    const contents = encoder.encode(value + '\0');
    const [data] = bytes(8 + contents.length, 'text');
    data.set(contents, 8);
    return data;
  };
  const description = 'FacturLens sRGB IEC61966-2.1';
  const [desc, descView] = bytes(12 + description.length + 1 + 8 + 70, 'desc');
  descView.setUint32(8, description.length + 1);
  desc.set(encoder.encode(description), 12);
  const d50 = [0.9642, 1, 0.8249];
  const [curve, viewCurve] = bytes(12 + 1024 * 2, 'curv');
  viewCurve.setUint32(8, 1024);
  for (let i = 0; i < 1024; i++) {
    const x = i / 1023;
    viewCurve.setUint16(12 + 2 * i, Math.round(65535 * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)));
  }
  const tags = new Map([
    ['desc', desc], ['cprt', text('Public domain sRGB matrix and transfer curve')], ['wtpt', xyz(d50)],
    ['rXYZ', xyz([0.4360747, 0.2225045, 0.0139322])], ['gXYZ', xyz([0.3850649, 0.7168786, 0.0971045])],
    ['bXYZ', xyz([0.1430804, 0.0606169, 0.7141733])], ['rTRC', curve], ['gTRC', curve], ['bTRC', curve],
  ]);
  const [header, view] = bytes(132 + 12 * tags.size, '');
  view.setUint32(8, 0x02100000);
  header.set(encoder.encode('mntrRGB XYZ '), 12);
  [2026, 1, 1, 0, 0, 0].forEach((field, i) => view.setUint16(24 + 2 * i, field));
  header.set(encoder.encode('acspMSFT'), 36);
  d50.forEach((value, i) => fixed(view, 68 + 4 * i, value));
  view.setUint32(128, tags.size);
  let i = 132;
  let offset = header.length;
  const chunks = [header];
  const offsets = new Map();
  for (const [name, data] of tags) {
    header.set(encoder.encode(name), i);
    if (!offsets.has(data)) {
      offsets.set(data, offset);
      const aligned = new Uint8Array((data.length + 3) & ~3);
      aligned.set(data);
      chunks.push(aligned);
      offset += aligned.length;
    }
    view.setUint32(i + 4, offsets.get(data));
    view.setUint32(i + 8, data.length);
    i += 12;
  }
  view.setUint32(0, offset);
  return joinBytes(chunks);
}

let loadedFont;
function font() {
  if (loadedFont) return loadedFont;
  const compressed = Uint8Array.from(atob(fontBase64), char => char.charCodeAt(0));
  const data = inflateZlib(compressed, MAX_STREAM);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u16 = offset => view.getUint16(offset);
  const u32 = offset => view.getUint32(offset);
  const tabs = new Map();
  for (let i = 0; i < u16(4); i++) {
    const offset = 12 + 16 * i;
    tabs.set(binaryText.decode(data.subarray(offset, offset + 4)), u32(offset + 8));
  }
  const head = tabs.get('head');
  const hhea = tabs.get('hhea');
  const hmtx = tabs.get('hmtx');
  const cmap = tabs.get('cmap');
  const os2 = tabs.get('OS/2');
  const count = u16(hhea + 34);
  const units = u16(head + 18);
  const scale = value => Math.round(value * 1000 / units);
  let unicode;
  for (let i = 0; i < u16(cmap + 2); i++) {
    const entry = cmap + 4 + 8 * i;
    const offset = cmap + u32(entry + 4);
    if (u16(offset) === 12) {
      unicode = offset;
      break;
    }
  }
  if (unicode === undefined) throw new Error('Embedded font is missing a Unicode cmap');
  const lookup = code => {
    let lo = 0;
    let hi = u32(unicode + 12) - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const pos = unicode + 16 + 12 * mid;
      if (code < u32(pos)) hi = mid - 1;
      else if (code > u32(pos + 4)) lo = mid + 1;
      else return u32(pos + 8) + code - u32(pos);
    }
    return 0;
  };
  const metric = offset => scale(view.getInt16(offset));
  loadedFont = {
    compressed, length: data.length, lookup, width: glyph => scale(u16(hmtx + 4 * Math.min(glyph, count - 1))),
    bbox: [36, 38, 40, 42].map(delta => metric(head + delta)),
    ascent: metric(hhea + 4), descent: metric(hhea + 6),
    capHeight: u16(os2) >= 2 ? metric(os2 + 88) : scale(1493),
  };
  return loadedFont;
}

function renderInvoice(invoice, face) {
  const glyphs = new Map();
  const measure = (text, size) => [...String(text)].reduce((wide, char) =>
    wide + face.width(face.lookup(char.codePointAt(0)) || face.lookup(0xfffd)), 0) * size / 1000;
  const wrap = (value, width, size) => {
    const rows = [];
    for (const paragraph of String(value ?? '').split(/\r?\n/)) {
      let row = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const candidate = row ? row + ' ' + word : word;
        if (measure(candidate, size) <= width) {
          row = candidate;
          continue;
        }
        if (row) rows.push(row);
        row = '';
        for (const char of word) {
          if (row && measure(row + char, size) > width) {
            rows.push(row);
            row = '';
          }
          row += char;
        }
      }
      if (row) rows.push(row);
    }
    return rows;
  };
  const pages = [];
  let ops;
  let y;
  const draw = (label, x, y, size = 10, right = false) => {
    const text = String(label ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ');
    if (!text) return;
    let glyphString = '';
    for (const char of text) {
      const code = char.codePointAt(0);
      const glyph = face.lookup(code) || face.lookup(0xfffd);
      if (!glyphs.has(glyph)) glyphs.set(glyph, face.lookup(code) ? char : '\uFFFD');
      glyphString += hex(glyph, 4);
    }
    const left = right ? x - measure(text, size) : x;
    ops.push('BT /F1 ' + size + ' Tf 1 0 0 1 ' + left.toFixed(2) + ' ' + y + ' Tm <' + glyphString + '> Tj ET');
  };
  const rule = yy => ops.push('0.76 0.80 0.84 RG 0.55 w 42 ' + yy + ' m 553 ' + yy + ' l S');
  const newPage = () => {
    ops = ['0.10 0.17 0.24 rg'];
    pages.push(ops);
    const title = String(invoice.typeCode) === '381' ? 'Credit note' : 'Invoice';
    draw(title, 42, 783, 25);
    draw('FACTURLENS', 553, 787, 10, true);
    let headY = 759;
    for (const line of wrap('# ' + invoice.id, 510, 13)) {
      draw(line, 42, headY, 13);
      headY -= 17;
    }
    draw('Issue  ' + invoice.issueDate + '     Due  ' + (invoice.dueDate || '—'), 42, headY, 10);
    rule(headY - 12);
    draw('Page ' + pages.length, 553, 32, 9, true);
    draw('Factur-X hybrid invoice • ' + invoice.currency, 42, 32, 9);
    y = headY - 34;
  };
  const partyRows = party => {
    const a = party.address ?? {};
    return [party.name, a.line1, a.line2, a.line3, [a.postalCode, a.city].filter(Boolean).join(' '), a.country,
      party.vatId && 'VAT  ' + party.vatId, party.siret && 'SIRET  ' + party.siret, party.email]
      .filter(Boolean).flatMap(label => wrap(label, 245, 10));
  };
  const money = number => {
    const text = String(number ?? 0);
    const [integer, decimal = ''] = text.split('.');
    return integer + '.' + decimal.padEnd(2, '0');
  };
  const headers = () => {
    ops.push('0.93 0.95 0.97 rg 42 ' + (y - 7) + ' 511 20 re f 0.10 0.17 0.24 rg');
    draw('Item', 48, y);
    for (const [label, x] of [['Qty', 356], ['Price', 424], ['VAT', 476], ['Net', 547]]) draw(label, x, y, 10, true);
    y -= 26;
  };
  const ensure = height => { if (y - height < 58) newPage(); };
  const total = (label, value, size = 10) => {
    ensure(18);
    draw(label, 320, y, size);
    draw(money(value) + ' ' + invoice.currency, 553, y, size, true);
    y -= 17;
  };

  newPage();
  draw('SELLER', 42, y, 10);
  draw('BUYER', 307, y, 10);
  y -= 18;
  const seller = partyRows(invoice.seller ?? {});
  const buyer = partyRows(invoice.buyer ?? {});
  for (let i = 0; i < Math.max(seller.length, buyer.length); i++) {
    ensure(13);
    draw(seller[i], 42, y);
    draw(buyer[i], 307, y);
    y -= 13;
  }
  if (invoice.buyerReference) {
    for (const line of wrap('Buyer reference: ' + invoice.buyerReference, 510, 9)) {
      ensure(13);
      draw(line, 42, y, 9);
      y -= 13;
    }
  }
  y -= 22;
  ensure(30);
  headers();
  for (const line of invoice.lines ?? []) {
    const description = wrap(line.id + '  ' + line.name, 260, 10);
    for (const [index, label] of description.entries()) {
      if (y < 70) {
        newPage();
        headers();
      }
      draw(label, 48, y);
      if (index === 0) {
        draw(line.quantity + ' ' + line.unitCode, 356, y, 9, true);
        draw(line.unitPrice, 424, y, 9, true);
        draw(line.vatCategory + ' ' + (line.vatRate ?? '—') + '%', 476, y, 9, true);
        draw(money(line.lineNetAmount), 547, y, 10, true);
      }
      y -= 13;
    }
    rule(y + 4);
    y -= 8;
  }
  y -= 13;
  for (const vat of invoice.taxBreakdown ?? []) {
    total('VAT ' + vat.category + ' ' + (vat.rate ?? 0) + '% on ' + money(vat.basisAmount), vat.taxAmount);
  }
  const sum = invoice.totals ?? {};
  total('Net subtotal', sum.lineTotal);
  if (Number(sum.allowanceTotal)) total('Allowances', sum.allowanceTotal);
  if (Number(sum.chargeTotal)) total('Charges', sum.chargeTotal);
  total('Total VAT', sum.taxTotal);
  total('Grand total', sum.grandTotal, 12);
  if (Number(sum.prepaidAmount)) total('Prepaid', sum.prepaidAmount);
  if (Number(sum.roundingAmount)) total('Rounding', sum.roundingAmount);
  total('Amount due', sum.duePayable, 12);
  y -= 12;
  const p = invoice.payment ?? {};
  for (const label of [p.iban && 'IBAN  ' + p.iban, p.bic && 'BIC  ' + p.bic, p.terms].filter(Boolean)) {
    for (const line of wrap(label, 510, 10)) {
      ensure(15);
      draw(line, 42, y);
      y -= 15;
    }
  }
  return { pages: pages.map(ops => ops.join('\n') + '\n'), glyphs };
}

function toUnicode(glyphs) {
  const rules = [...glyphs].map(([glyph, char]) => '<' + hex(glyph, 4) + '> ' + string16(char));
  const groups = [];
  for (let i = 0; i < rules.length; i += 100) {
    const group = rules.slice(i, i + 100);
    groups.push(group.length + ' beginbfchar\n' + group.join('\n') + '\nendbfchar');
  }
  return '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n' +
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /FacturLensUnicode def\n' +
    '/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n' + groups.join('\n') +
    '\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';
}

export function generateFacturXPdfA3(invoice, options = {}) {
  const profile = options.profile ?? 'EN16931';
  if (!['EN16931', 'BASIC'].includes(profile)) throw new RangeError('A Factur-X PDF uses the EN16931 or BASIC profile.');
  if (!invoice?.id) throw new TypeError('An invoice number is required to generate a Factur-X PDF.');
  const xml = generateCiiXml(invoice, { profile });
  const attachment = encoder.encode(xml);
  const created = /^\d{4}-\d{2}-\d{2}$/.test(invoice.issueDate ?? '') ? invoice.issueDate.replaceAll('-', '') : '20000101';
  const pdfDate = 'D:' + created + '000000Z';
  const face = font();
  const { pages, glyphs } = renderInvoice(invoice, face);
  const objects = [null];
  const add = object => objects.push(object) - 1;
  const stream = (dict, data) => {
    if (typeof data === 'string') data = encoder.encode(data);
    return joinBytes([encoder.encode('<< ' + dict + ' /Length ' + data.length + ' >>\nstream\n'),
      data, encoder.encode('\nendstream')]);
  };
  const ref = id => id + ' 0 R';
  const catalog = add('');
  const tree = add('');
  const fontFile = add(stream('/Filter /FlateDecode /Length1 ' + face.length, face.compressed));
  const descriptor = add('<< /Type /FontDescriptor /FontName /DejaVuSans /Flags 32 /FontBBox [' + face.bbox.join(' ') +
    '] /ItalicAngle 0 /Ascent ' + face.ascent + ' /Descent ' + face.descent + ' /CapHeight ' + face.capHeight +
    ' /StemV 80 /FontFile2 ' + ref(fontFile) + ' >>');
  const widths = [...glyphs.keys()].sort((a, b) => a - b).map(glyph => glyph + ' [' + face.width(glyph) + ']').join(' ');
  const cid = add('<< /Type /Font /Subtype /CIDFontType2 /BaseFont /DejaVuSans ' +
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ' + ref(descriptor) +
    ' /CIDToGIDMap /Identity /W [' + widths + '] >>');
  const mapping = add(stream('', toUnicode(glyphs)));
  const fontId = add('<< /Type /Font /Subtype /Type0 /BaseFont /DejaVuSans /Encoding /Identity-H /DescendantFonts [' +
    ref(cid) + '] /ToUnicode ' + ref(mapping) + ' >>');
  const icc = add(stream('/N 3 /Alternate /DeviceRGB', srgbProfile()));
  const intent = add('<< /Type /OutputIntent /S /GTS_PDFA1 /OutputConditionIdentifier (sRGB IEC61966-2.1)' +
    ' /Info (sRGB IEC61966-2.1) /RegistryName (http://www.color.org) /DestOutputProfile ' + ref(icc) + ' >>');
  const embedded = add(stream('/Type /EmbeddedFile /Subtype /text#2Fxml /Params << /Size ' + attachment.length +
    ' /ModDate (' + pdfDate + ') >>', attachment));
  const filespec = add('<< /Type /Filespec /F (factur-x.xml) /UF ' + string16('factur-x.xml', true) +
    ' /Desc (Structured invoice data) /AFRelationship /Alternative /EF << /F ' + ref(embedded) + ' /UF ' + ref(embedded) + ' >> >>');
  const meta = add(stream('/Type /Metadata /Subtype /XML', xmpPacket(invoice, profile === 'BASIC' ? 'BASIC' : 'EN 16931')));
  const pageIds = pages.map(page => {
    const content = add(stream('', page));
    return add('<< /Type /Page /Parent ' + ref(tree) + ' /MediaBox [0 0 595 842] ' +
      '/Resources << /Font << /F1 ' + ref(fontId) + ' >> >> /Contents ' + ref(content) + ' >>');
  });
  objects[tree] = '<< /Type /Pages /Count ' + pages.length + ' /Kids [' + pageIds.map(ref).join(' ') + '] >>';
  objects[catalog] = '<< /Type /Catalog /Pages ' + ref(tree) + ' /Metadata ' + ref(meta) +
    ' /Names << /EmbeddedFiles << /Names [(factur-x.xml) ' + ref(filespec) + '] >> >> /AF [' + ref(filespec) +
    '] /OutputIntents [' + ref(intent) + '] >>';
  const chunks = [encoder.encode('%PDF-1.7\n'), Uint8Array.of(37, 226, 227, 207, 211, 10)];
  const xref = ['0000000000 65535 f \n'];
  let offset = chunks[0].length + chunks[1].length;
  for (let id = 1; id < objects.length; id++) {
    xref.push(String(offset).padStart(10, '0') + ' 00000 n \n');
    const body = typeof objects[id] === 'string' ? encoder.encode(objects[id]) : objects[id];
    const chunk = joinBytes([encoder.encode(id + ' 0 obj\n'), body, encoder.encode('\nendobj\n')]);
    offset += chunk.length;
    chunks.push(chunk);
  }
  // The trailer ID is a deterministic document identifier. It is never used as a signature.
  let hash = 0xcbf29ce484222325n;
  for (const byte of attachment) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  const identifier = hex(hash, 16) + hex(BigInt(attachment.length), 16);
  chunks.push(encoder.encode('xref\n0 ' + objects.length + '\n' + xref.join('') +
    'trailer\n<< /Size ' + objects.length + ' /Root ' + ref(catalog) + ' /ID [<' + identifier +
    '><' + identifier + '>] >>\nstartxref\n' + offset + '\n%%EOF\n'));
  const fileName = String(options.fileName ?? invoice.id).replace(/\.pdf$/i, '').replace(/[^a-z0-9._-]/gi, '_').slice(0, 150) || 'invoice';
  return { pdfBytes: joinBytes(chunks), xml, fileName: fileName + '.pdf' };
}

