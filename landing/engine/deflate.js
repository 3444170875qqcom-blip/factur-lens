// RFC 1950/1951 decoder with a caller-supplied expansion limit. PDF extraction stays synchronous.
const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function huffman(lengths) {
  const max = Math.max(...lengths);
  const counts = new Uint16Array(max + 1);
  const next = new Uint16Array(max + 1);
  const tables = Array.from(counts, () => new Map());
  for (const length of lengths) if (length) counts[length]++;
  for (let bits = 1; bits <= max; bits++) {
    next[bits] = (next[bits - 1] + counts[bits - 1]) * 2;
    if (next[bits] + counts[bits] > 2 ** bits) throw new Error('Invalid FlateDecode Huffman table');
  }
  lengths.forEach((length, symbol) => {
    if (length) tables[length].set(next[length]++, symbol);
  });
  return tables;
}

const FIXED_LITERAL = huffman(Array.from({ length: 288 }, (_, i) => i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8));
const FIXED_DISTANCE = huffman(Array(32).fill(5));

export function inflateZlib(bytes, limit) {
  const [cmf, flags] = bytes;
  if (bytes.length < 6 || (cmf & 15) !== 8 || (cmf >> 4) > 7 || ((cmf * 256 + flags) % 31) || (flags & 32)) {
    throw new Error('Invalid or unsupported FlateDecode zlib header');
  }
  let offset = 2;
  let buffer = 0;
  let size = 0;
  const end = bytes.length - 4;
  const read = count => {
    while (size < count) {
      if (offset >= end) throw new Error('Truncated FlateDecode stream');
      buffer |= bytes[offset++] << size;
      size += 8;
    }
    const result = buffer & ((1 << count) - 1);
    buffer >>>= count;
    size -= count;
    return result;
  };
  const decode = tables => {
    let code = 0;
    for (let i = 1; i < tables.length; i++) {
      code = code * 2 + read(1);
      const symbol = tables[i].get(code);
      if (symbol !== undefined) return symbol;
    }
    throw new Error('Invalid FlateDecode Huffman symbol');
  };
  let out = new Uint8Array(Math.min(limit, 8192));
  let used = 0;
  const reserve = count => {
    if (used + count > limit) throw new RangeError('FlateDecode stream exceeds the expansion limit');
    if (used + count > out.length) {
      const larger = new Uint8Array(Math.min(limit, Math.max(used + count, out.length * 2)));
      larger.set(out);
      out = larger;
    }
  };
  let final;
  do {
    final = read(1);
    const kind = read(2);
    if (kind === 0) {
      buffer = 0;
      size = 0;
      const length = read(16);
      if ((length ^ 0xffff) !== read(16) || offset + length > end) throw new Error('Invalid FlateDecode stored block');
      reserve(length);
      out.set(bytes.subarray(offset, offset + length), used);
      offset += length;
      used += length;
      continue;
    }
    if (kind === 3) throw new Error('Reserved FlateDecode block type');
    let literals = FIXED_LITERAL;
    let distances = FIXED_DISTANCE;
    if (kind === 2) {
      const literalCount = read(5) + 257;
      const distanceCount = read(5) + 1;
      const codeCount = read(4) + 4;
      const codeLengths = new Array(19).fill(0);
      for (let i = 0; i < codeCount; i++) codeLengths[CODE_ORDER[i]] = read(3);
      const codeTree = huffman(codeLengths);
      const lengths = [];
      while (lengths.length < literalCount + distanceCount) {
        const value = decode(codeTree);
        if (value < 16) {
          lengths.push(value);
          continue;
        }
        if (value === 16 && !lengths.length) throw new Error('Invalid FlateDecode repeat code');
        const count = value === 16 ? read(2) + 3 : value === 17 ? read(3) + 3 : read(7) + 11;
        if (lengths.length + count > literalCount + distanceCount) throw new Error('Invalid FlateDecode code lengths');
        lengths.push(...Array(count).fill(value === 16 ? lengths.at(-1) : 0));
      }
      if (!lengths[256]) throw new Error('FlateDecode end-of-block code is missing');
      literals = huffman(lengths.slice(0, literalCount));
      distances = huffman(lengths.slice(literalCount));
    }
    for (;;) {
      const symbol = decode(literals);
      if (symbol < 256) {
        reserve(1);
        out[used++] = symbol;
      } else if (symbol === 256) {
        break;
      } else {
        const index = symbol - 257;
        if (index >= LENGTH_BASE.length) throw new Error('Invalid FlateDecode length code');
        const length = LENGTH_BASE[index] + read(index < 8 || index === 28 ? 0 : Math.floor(index / 4) - 1);
        const distCode = decode(distances);
        if (distCode >= DIST_BASE.length) throw new Error('Invalid FlateDecode distance code');
        const distance = DIST_BASE[distCode] + read(Math.max(0, Math.floor(distCode / 2) - 1));
        if (distance > used || distance > 2 ** ((cmf >> 4) + 8)) throw new Error('Invalid FlateDecode back reference');
        reserve(length);
        for (let i = 0; i < length; i++, used++) out[used] = out[used - distance];
      }
    }
  } while (!final);
  if (offset !== end) throw new Error('Unexpected data after FlateDecode end of stream');
  let a = 1;
  let b = 0;
  for (const byte of out.subarray(0, used)) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  const expected = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(end);
  if (b * 65536 + a !== expected) throw new Error('FlateDecode Adler-32 checksum mismatch');
  return out.subarray(0, used);
}

