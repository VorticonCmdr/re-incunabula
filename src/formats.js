// Parsers for every file format found in Incunabula (Avalon Hill, 1984).
// All findings are documented in docs/formats.md.

export const TERRAIN = [
  { id: 0, name: 'off-map', color: '#3a3f4b' },
  { id: 1, name: 'coast', color: '#e8b04a' },
  { id: 2, name: 'plain', color: '#6fcf6b' },
  { id: 3, name: 'desert', color: '#f2e27a' },
  { id: 4, name: 'mountain', color: '#b2733f' },
  { id: 5, name: 'sea', color: '#4a8cff' },
];

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const s16 = (b, o) => (u16(b, o) << 16) >> 16;

/** Text up to the DOS end-of-file marker (0x1A); later bytes are 128-byte record padding. */
export function dosText(bytes) {
  let end = bytes.indexOf(0x1a);
  if (end < 0) end = bytes.length;
  let s = '';
  for (let i = 0; i < end; i++) s += String.fromCharCode(bytes[i]);
  return { text: s.replace(/\r\n/g, '\n'), eof: end, padding: bytes.length - end };
}

// ---------- BSAVE ----------
export function parseBsave(bytes) {
  if (bytes[0] !== 0xfd) return null;
  const seg = u16(bytes, 1), off = u16(bytes, 3), len = u16(bytes, 5);
  return { seg, off, len, data: bytes.subarray(7, 7 + len), padding: bytes.length - 7 - len };
}

/** CGA 320x200x4 (mode 4) interlaced framebuffer -> palette indices. */
export function decodeCga(fb) {
  const out = new Uint8Array(320 * 200);
  for (let y = 0; y < 200; y++) {
    const base = (y & 1) * 0x2000 + (y >> 1) * 80;
    for (let x = 0; x < 320; x++) {
      const b = fb[base + (x >> 2)] ?? 0;
      out[y * 320 + x] = (b >> (6 - 2 * (x & 3))) & 3;
    }
  }
  return out;
}
export const cgaOffset = (x, y) => (y & 1) * 0x2000 + (y >> 1) * 80 + (x >> 2);

// ---------- GET/PUT arrays (SCREEN 1) ----------
/** Header: width in bits (2 bits/pixel), height in rows; rows are byte-aligned. */
export function parseGet(bytes, o = 0) {
  const wbits = u16(bytes, o), h = u16(bytes, o + 2);
  const w = wbits >> 1, rb = (wbits + 7) >> 3;
  const px = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const b = bytes[o + 4 + y * rb + (x >> 2)];
      px[y * w + x] = (b >> (6 - 2 * (x & 3))) & 3;
    }
  return { w, h, rb, px, size: 4 + rb * h };
}

/** MAP2n.HEX: six 160x48 GET strips (stride 2176 bytes) making a 320x144 map quadrant. */
export const HEX_STRIDE = 2176;
export function parseHexQuadrant(bytes) {
  const strips = [];
  for (let k = 0; k * HEX_STRIDE + 4 < bytes.length; k++) {
    if (u16(bytes, k * HEX_STRIDE) !== 320) break;
    const g = parseGet(bytes, k * HEX_STRIDE);
    strips.push({ ...g, k, offset: k * HEX_STRIDE, x: (k % 2) * 160, y: (k >> 1) * 48 });
  }
  const w = 320, h = 144, px = new Uint8Array(w * h);
  for (const s of strips)
    for (let y = 0; y < s.h; y++) px.set(s.px.subarray(y * s.w, (y + 1) * s.w), (s.y + y) * w + s.x);
  return { w, h, px, strips };
}
/** File offset of a pixel inside a HEX quadrant. */
export function hexQuadrantOffset(x, y) {
  const k = (y / 48 | 0) * 2 + (x / 160 | 0);
  return k * HEX_STRIDE + 4 + (y % 48) * 40 + ((x % 160) >> 2);
}

/** HEXGRID1.SHP: a GET array written as decimal 16-bit integers, one per line. */
export function parseShp(bytes) {
  const { text } = dosText(bytes);
  const ints = text.trim().split(/\s+/).map(Number);
  const buf = new Uint8Array(ints.length * 2);
  ints.forEach((v, i) => { buf[i * 2] = v & 255; buf[i * 2 + 1] = (v >> 8) & 255; });
  return { ints, get: parseGet(buf, 0) };
}

// ---------- Map values ----------
/** MAP2.VAL: scenario name, map size (cols rows), 26 names, 10 city hexes, then the
 *  hex cells column by column (12 per column), verified against the map art. */
export function parseVal(bytes) {
  const { text } = dosText(bytes);
  const lines = text.split('\n');
  const nums = (l) => l.trim().split(/\s+/).map(Number);
  const name = lines[0].trim();
  const header = nums(lines[1]);
  const names = lines.slice(2, 28).map((l) => l.trim());
  const cities = lines.slice(28, 38).map((l, i) => { const [col, row] = nums(l); return { i, col, row, line: 29 + i }; });
  const [cols, rows] = header.length === 2 ? header : [20, 12];
  const cells = lines.slice(38, 38 + cols * rows).map((l, i) => {
    const [t, v] = nums(l); return { i, col: (i / rows | 0) + 1, row: (i % rows) + 1, terrain: t, value: v, line: 39 + i };
  });
  const at = (col, row) => (col >= 1 && col <= cols && row >= 1 && row <= rows ? cells[(col - 1) * rows + (row - 1)] : null);
  return { name, header, names, cities, cells, cols, rows, at };
}

/** Pointy-top hex centre (pixels on the 640x288 tactical map) for 1-based col/row. */
export const hexCenter = (col, row) => ({ x: 16 + 32 * (col - 1) + ((row - 1) % 2 ? 16 : 0), y: 16 + 24 * (row - 1) });
export function hexAt(x, y) {
  let best = null, bd = 1e9;
  const r0 = Math.round((y - 16) / 24) + 1;
  for (let row = r0 - 1; row <= r0 + 1; row++) {
    const c0 = Math.round((x - 16 - ((row - 1) % 2 ? 16 : 0)) / 32) + 1;
    for (let col = c0 - 1; col <= c0 + 1; col++) {
      const c = hexCenter(col, row), d = (c.x - x) ** 2 + ((c.y - y) * 1.15) ** 2;
      if (d < bd) { bd = d; best = { col, row }; }
    }
  }
  return best;
}

// ---------- Compiled BASIC programs ----------
export function parseMz(bytes) {
  if (bytes[0] !== 0x4d || bytes[1] !== 0x5a) return null;
  const f = (o) => u16(bytes, o);
  const lastPage = f(2), pages = f(4);
  return {
    imageSize: pages * 512 - (lastPage ? 512 - lastPage : 0),
    relocations: f(6), headerParas: f(8), minAlloc: f(10), maxAlloc: f(12),
    ss: f(14), sp: f(16), checksum: f(18), ip: f(20), cs: f(22), relocOffset: f(24), overlay: f(26),
  };
}

const PLAY_RE = /^[a-gA-GlLoOtTpPnNmMsSfFbB<>#+\-.0-9 =;]+$/;
export function isPlay(s) {
  return PLAY_RE.test(s) && (s.match(/[a-gA-G]/g) || []).length >= 3 && /[tTlLoO]\d|[pP]\d/.test(s);
}

/**
 * IBM BASIC Compiler string constants live in the data segment as
 * [length:u16][pointer:u16][bytes...]. Scan for that shape.
 */
export function extractStrings(bytes) {
  const out = [];
  let i = 0;
  while (i < bytes.length - 4) {
    const n = u16(bytes, i), p = u16(bytes, i + 2);
    if (n >= 1 && n <= 200 && i + 4 + n <= bytes.length) {
      let ok = true, printable = 0;
      for (let j = 0; j < n; j++) {
        const c = bytes[i + 4 + j];
        if (c < 32 || c === 127) { ok = false; break; }
        if (c < 127) printable++;
      }
      if (ok && printable >= n * 0.8 && !(n < 3 && printable < n)) {
        let text = '';
        for (let j = 0; j < n; j++) text += String.fromCharCode(bytes[i + 4 + j]);
        out.push({ offset: i, ptr: p, len: n, text, kind: classify(text) });
        i += 4 + n;
        continue;
      }
    }
    i++;
  }
  // Real descriptors point into one data segment: offset + 4 - ptr is the same for all.
  const base = new Map();
  for (const s of out) if (s.len >= 4) { const k = s.offset + 4 - s.ptr; base.set(k, (base.get(k) || 0) + 1); }
  const best = [...base].sort((a, b) => b[1] - a[1])[0];
  if (!best || best[1] < 3) return out;
  const ds = best[0];
  return out.filter((s) => s.offset + 4 - s.ptr === ds).map((s) => ({ ...s, dsBase: ds }));
}
function classify(t) {
  if (isPlay(t)) return 'play';
  if (/^\s*-?\d+(\s*,\s*-?\d+){3,}\s*$/.test(t)) return 'data';
  if (/^\s*"[^"]*"(\s*,\s*"[^"]*")+\s*$/.test(t)) return 'data';
  if (/\.(pic|gbl|hex|val|shp|bld|dat|exe)$/i.test(t) || /^[a-z0-9]{3,8}$/.test(t)) return 'file';
  if (/BASRUN|EXE file|Program too large|drive letter/.test(t)) return 'runtime';
  return 'text';
}

// ---------- Text screens ----------
/** BSAVE'd B800 text page: char/attribute pairs. 2000 bytes = 40x25. */
export function parseTextScreen(bsave) {
  const cols = bsave.len === 4000 ? 80 : 40, rows = 25;
  return { cols, rows, cells: bsave.data };
}

// ---------- Windows PIF ----------
export function parsePif(bytes) {
  const str = (o, n) => { let s = ''; for (let i = o; i < o + n && bytes[i]; i++) s += String.fromCharCode(bytes[i]); return s.trim(); };
  return { title: str(2, 30), program: str(0x24, 63), maxMem: u16(bytes, 0x20), minMem: u16(bytes, 0x22), dir: str(0x65, 64), params: str(0xa5, 64) };
}

export { u16, s16 };
