// CGA colour model and pixel rendering.
import { FONT8 } from './font.js';

export const CGA16 = [
  '#000000', '#0000AA', '#00AA00', '#00AAAA', '#AA0000', '#AA00AA', '#AA5500', '#AAAAAA',
  '#555555', '#5555FF', '#55FF55', '#55FFFF', '#FF5555', '#FF55FF', '#FFFF55', '#FFFFFF',
];
export const CGA16_NAMES = ['black', 'blue', 'green', 'cyan', 'red', 'magenta', 'brown', 'light grey',
  'dark grey', 'light blue', 'light green', 'light cyan', 'light red', 'light magenta', 'yellow', 'white'];

/** SCREEN 1 colours 1..3 for palette (0/1) and intensity. */
export function mode4(pal, bright) {
  const base = pal ? [3, 5, 7] : [2, 4, 6];
  return base.map((c) => c + (bright ? 8 : 0));
}

/**
 * INCINT.EXE offers eight palettes ("Palette sea plains mountains").
 * 1-4 use green/red/brown, 5-8 cyan/magenta/white. The sea colours are not
 * stored as strings, so the background here is the user's choice.
 */
export const PRESETS = [
  { id: 'game-a', label: 'Game 1–4', pal: 0, bright: false, bg: 1, note: 'green · red · brown' },
  { id: 'game-b', label: 'Game 5–8', pal: 1, bright: false, bg: 1, note: 'cyan · magenta · white' },
  { id: 'p1-hi', label: 'Pal 1 bright', pal: 1, bright: true, bg: 0, note: 'BIOS default look' },
  { id: 'p0-hi', label: 'Pal 0 bright', pal: 0, bright: true, bg: 0, note: 'green · red · yellow' },
];

export function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }

export function paletteRGB(p) {
  return [p.bg, ...mode4(p.pal, p.bright)].map((i) => rgb(CGA16[i]));
}

/** Indexed pixels -> canvas. */
export function drawIndexed(canvas, w, h, px, palette) {
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const pr = palette;
  for (let i = 0; i < w * h; i++) {
    const c = pr[px[i]] || [255, 0, 255];
    img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Char/attribute page -> canvas, using the IBM 8x8 font. */
export function drawText(canvas, cols, rows, cells, { blinkOn = true, blinkMode = true } = {}) {
  const w = cols * 8, h = rows * 8;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const pal = CGA16.map(rgb);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const i = (r * cols + c) * 2, ch = cells[i] ?? 32, at = cells[i + 1] ?? 7;
      let fg = at & 15, bg = (at >> 4) & 15;
      if (blinkMode) { const blink = bg & 8; bg &= 7; if (blink && !blinkOn) fg = bg; }
      for (let y = 0; y < 8; y++) {
        const bits = FONT8[ch * 8 + y];
        for (let x = 0; x < 8; x++) {
          const col = bits & (0x80 >> x) ? pal[fg] : pal[bg];
          const o = ((r * 8 + y) * w + c * 8 + x) * 4;
          img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
        }
      }
    }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Render a string in the IBM font (used for UI accents). */
export function fontCanvas(text, color = '#55FFFF', scale = 1) {
  const c = document.createElement('canvas');
  c.width = text.length * 8 * scale; c.height = 8 * scale;
  const ctx = c.getContext('2d'); ctx.fillStyle = color;
  [...text].forEach((ch, k) => {
    const code = ch.charCodeAt(0) & 255;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++)
      if (FONT8[code * 8 + y] & (0x80 >> x)) ctx.fillRect((k * 8 + x) * scale, y * scale, scale, scale);
  });
  return c;
}

export const CP437 = '\u0000☺☻♥♦♣♠•◘○◙♂♀♪♫☼►◄↕‼¶§▬↨↑↓→←∟↔▲▼ !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~⌂ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
