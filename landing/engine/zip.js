const encoder = new TextEncoder();

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let bit = 0; bit < 8; bit++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toBytes(data) {
  if (typeof data === 'string') return encoder.encode(data);
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  throw new TypeError('ZIP entry data must be a string, Uint8Array, or ArrayBuffer.');
}

function sanitizeZipPath(rawName, index) {
  const parts = String(rawName ?? '')
    .replaceAll('\\', '/')
    .split('/')
    .map(part => part.replace(/[\x00-\x1f<>:"|?*]/g, '_').trim())
    .filter(part => part && part !== '.' && part !== '..');
  const joined = parts.join('/').slice(0, 180);
  return joined || `file-${index + 1}.bin`;
}

function deduplicateName(name, seenLower) {
  const lower = name.toLowerCase();
  if (!seenLower.has(lower)) {
    seenLower.add(lower);
    return name;
  }
  const slash = name.lastIndexOf('/');
  const dir = slash >= 0 ? name.slice(0, slash + 1) : '';
  const base = slash >= 0 ? name.slice(slash + 1) : name;
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const ext = dot > 0 ? base.slice(dot) : '';
  let n = 2;
  while (seenLower.has(`${dir}${stem}-${n}${ext}`.toLowerCase())) n++;
  const unique = `${dir}${stem}-${n}${ext}`;
  seenLower.add(unique.toLowerCase());
  return unique;
}

function dosTimestamp(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date('2026-01-01T00:00:00Z');
  const year = Math.min(2107, Math.max(1980, d.getUTCFullYear()));
  const dosTime = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1);
  const dosDate = ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate();
  return { dosTime, dosDate };
}

export function buildZipArchive(entries, options = {}) {
  if (!Array.isArray(entries)) throw new TypeError('ZIP entries must be an array.');
  if (entries.length > 0xffff) {
    throw new RangeError('ZIP64 archives are not supported (maximum 65,535 entries).');
  }
  const { dosTime, dosDate } = dosTimestamp(options.date);
  const seenLower = new Set();
  const records = [];
  let localTotal = 0;
  let centralTotal = 0;

  for (let i = 0; i < entries.length; i++) {
    const item = entries[i];
    if (!item || typeof item !== 'object') throw new TypeError('Each ZIP entry must be an object.');
    const name = deduplicateName(sanitizeZipPath(item.name, i), seenLower);
    const nameBytes = encoder.encode(name);
    const dataBytes = toBytes(item.data);
    if (nameBytes.length > 0xffff) {
      throw new RangeError('ZIP entry filename exceeds 65,535 bytes.');
    }
    if (dataBytes.length > 0xffffffff || localTotal > 0xffffffff) {
      throw new RangeError('ZIP64 archives are not supported (maximum 4 GiB archive/entry size).');
    }
    const checksum = crc32(dataBytes);
    records.push({ name, nameBytes, dataBytes, checksum, offset: localTotal });
    localTotal += 30 + nameBytes.length + dataBytes.length;
    centralTotal += 46 + nameBytes.length;
  }

  const totalSize = localTotal + centralTotal + 22;
  if (localTotal > 0xffffffff || centralTotal > 0xffffffff || totalSize > 0xffffffff) {
    throw new RangeError('ZIP64 archives are not supported (archive exceeds 4 GiB).');
  }
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);
  let pos = 0;

  for (const rec of records) {
    view.setUint32(pos, 0x04034b50, true);
    view.setUint16(pos + 4, 20, true); // version needed 2.0
    view.setUint16(pos + 6, 0x0800, true); // UTF-8 filename flag
    view.setUint16(pos + 8, 0, true); // store (no compression)
    view.setUint16(pos + 10, dosTime, true);
    view.setUint16(pos + 12, dosDate, true);
    view.setUint32(pos + 14, rec.checksum, true);
    view.setUint32(pos + 18, rec.dataBytes.length, true);
    view.setUint32(pos + 22, rec.dataBytes.length, true);
    view.setUint16(pos + 26, rec.nameBytes.length, true);
    view.setUint16(pos + 28, 0, true);
    pos += 30;
    out.set(rec.nameBytes, pos);
    pos += rec.nameBytes.length;
    out.set(rec.dataBytes, pos);
    pos += rec.dataBytes.length;
  }

  const centralOffset = pos;
  for (const rec of records) {
    view.setUint32(pos, 0x02014b50, true);
    view.setUint16(pos + 4, 20, true); // version made by
    view.setUint16(pos + 6, 20, true); // version needed
    view.setUint16(pos + 8, 0x0800, true); // UTF-8 flag
    view.setUint16(pos + 10, 0, true); // store
    view.setUint16(pos + 12, dosTime, true);
    view.setUint16(pos + 14, dosDate, true);
    view.setUint32(pos + 16, rec.checksum, true);
    view.setUint32(pos + 20, rec.dataBytes.length, true);
    view.setUint32(pos + 24, rec.dataBytes.length, true);
    view.setUint16(pos + 28, rec.nameBytes.length, true);
    view.setUint16(pos + 30, 0, true); // extra
    view.setUint16(pos + 32, 0, true); // comment
    view.setUint16(pos + 34, 0, true); // disk start
    view.setUint16(pos + 36, 0, true); // internal attrs
    view.setUint32(pos + 38, 0, true); // external attrs
    view.setUint32(pos + 42, rec.offset, true);
    pos += 46;
    out.set(rec.nameBytes, pos);
    pos += rec.nameBytes.length;
  }

  view.setUint32(pos, 0x06054b50, true);
  view.setUint16(pos + 4, 0, true);
  view.setUint16(pos + 6, 0, true);
  view.setUint16(pos + 8, records.length, true);
  view.setUint16(pos + 10, records.length, true);
  view.setUint32(pos + 12, centralTotal, true);
  view.setUint32(pos + 16, centralOffset, true);
  view.setUint16(pos + 20, 0, true);

  return out;
}
