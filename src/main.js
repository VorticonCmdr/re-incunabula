import {
  TERRAIN, dosText, parseBsave, decodeCga, cgaOffset, parseGet, parseHexQuadrant, hexQuadrantOffset,
  HEX_STRIDE, parseShp, parseVal, hexCenter, hexAt, parseMz, extractStrings, parseTextScreen, parsePif,
} from './formats.js';
import { CGA16, CGA16_NAMES, PRESETS, mode4, paletteRGB, drawIndexed, drawText, fontCanvas, CP437 } from './cga.js';
import { parsePlay, playEvents, setVolume, audio } from './play.js';

// ---------------------------------------------------------------- utilities
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const hex = (n, w = 4) => '0x' + n.toString(16).toUpperCase().padStart(w, '0');
const kb = (n) => n.toLocaleString('en-US');
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem('incu.' + k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem('incu.' + k, JSON.stringify(v)),
};
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 1800); }
function status(html) { $('#status').innerHTML = html; }

const ICON = {
  image: '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M2 11l3.5-3.5L9 11l2-2 3 3"/><circle cx="10.5" cy="6" r="1"/></svg>',
  map: '<svg viewBox="0 0 16 16"><path d="M8 2l5 3v6l-5 3-5-3V5z"/><path d="M8 8l5-3M8 8v6M8 8L3 5"/></svg>',
  text: '<svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M5 6h6M5 8.5h6M5 11h3"/></svg>',
  music: '<svg viewBox="0 0 16 16"><path d="M6 12V3.5l7-1.5v8.5"/><circle cx="4.5" cy="12" r="1.8"/><circle cx="11.5" cy="10.5" r="1.8"/></svg>',
  program: '<svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M5 7l2 1.5L5 10M8.5 10.5H11"/></svg>',
  file: '<svg viewBox="0 0 16 16"><path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/></svg>',
  graph: '<svg viewBox="0 0 16 16"><circle cx="3.5" cy="8" r="1.8"/><circle cx="12.5" cy="4" r="1.8"/><circle cx="12.5" cy="12" r="1.8"/><path d="M5.2 7.2l5.6-2.4M5.2 8.8l5.6 2.4"/></svg>',
  data: '<svg viewBox="0 0 16 16"><path d="M2.5 4h11M2.5 8h11M2.5 12h11M6 2.5v11"/></svg>',
  str: '<svg viewBox="0 0 16 16"><path d="M3 4h10M8 4v9"/></svg>',
};
const PLAY_SVG = '<svg viewBox="0 0 16 16"><path d="M4 2.5v11l9.5-5.5z"/></svg>';
const STOP_SVG = '<svg viewBox="0 0 16 16"><rect x="3.5" y="3.5" width="9" height="9" rx="1"/></svg>';

// ---------------------------------------------------------------- state
const state = {
  assets: [], byId: new Map(), current: null, view: null,
  pal: store.get('pal', { preset: 'game-a', pal: 0, bright: false, bg: 1 }),
  aspect: store.get('aspect', true), crt: store.get('crt', false), inspector: store.get('inspector', true),
  overlays: store.get('overlays', { grid: true, terrain: false, cities: true, labels: false, strips: false }),
  vp: null, lastOffset: null, hexFocus: null, focusString: null,
  playing: null, jukebox: false,
};
const F = {}; // name -> { name, url, bytes, sha }

// ---------------------------------------------------------------- load
const URLS = import.meta.glob('../game/*', { query: '?url', import: 'default', eager: true });

async function load() {
  await Promise.all(Object.entries(URLS).map(async ([path, url]) => {
    const name = path.split('/').pop();
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    F[name] = { name, url, bytes, sha: null };
  }));
  Promise.all(Object.values(F).map(async (f) => {
    if (!crypto.subtle) return;
    const d = await crypto.subtle.digest('SHA-256', f.bytes);
    f.sha = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
  })).then(() => state.current && renderInspector(true));
}

// ---------------------------------------------------------------- analysis
const EXES = () => Object.keys(F).filter((n) => /\.EXE$/i.test(n) && n !== 'BASRUN.EXE').sort();
const strCache = new Map();
function stringsOf(name) {
  if (!strCache.has(name)) {
    const b = F[name].bytes;
    strCache.set(name, name === 'BASRUN.EXE' ? asciiStrings(b) : extractStrings(b));
  }
  return strCache.get(name);
}
function asciiStrings(b, min = 5) {
  const out = []; let s = '', st = 0;
  for (let i = 0; i <= b.length; i++) {
    const c = b[i];
    if (c >= 32 && c < 127) { if (!s) st = i; s += String.fromCharCode(c); }
    else { if (s.length >= min && /[a-z]{3}/i.test(s)) out.push({ offset: st, ptr: null, len: s.length, text: s, kind: 'text' }); s = ''; }
  }
  return out;
}
const DATA_EXT = ['.hex', '.gbl', '.val', '.shp', '.pic', '.bld'];
function refsOf(exe) {
  const out = new Map();
  const stem = exe.toLowerCase().split('.')[0];
  for (const s of stringsOf(exe)) {
    const t = s.text.trim().toLowerCase();
    for (const f of Object.keys(F)) {
      const base = f.toLowerCase(), fstem = base.split('.')[0], ext = '.' + base.split('.').pop();
      if (t === base || (t === fstem && ext === '.exe' && fstem !== stem && f !== 'BASRUN.EXE') || (t === ext && DATA_EXT.includes(ext)))
        out.set(f, s);
    }
    if (t === '.dat' || t === ':save') out.set('*.DAT', s);
    if (t === 'basrun  exe') out.set('BASRUN.EXE', s);
  }
  return out;
}
const refIndex = () => {
  if (refIndex.v) return refIndex.v;
  const fwd = {}, back = {};
  for (const e of EXES()) {
    fwd[e] = refsOf(e);
    for (const [f, s] of fwd[e]) (back[f] ||= []).push({ exe: e, s });
  }
  return (refIndex.v = { fwd, back });
};

// ---------------------------------------------------------------- palette
const pal = () => paletteRGB(state.pal);
const palIdx = () => [state.pal.bg, ...mode4(state.pal.pal, state.pal.bright)];
function setPal(p) {
  Object.assign(state.pal, p);
  const m = PRESETS.find((x) => x.pal === state.pal.pal && x.bright === state.pal.bright && x.bg === state.pal.bg);
  state.pal.preset = m ? m.id : 'custom';
  store.set('pal', state.pal);
  renderSidebarThumbs();
  rerender({ keepView: true });
}
const PIXEL_ROLE = ['sea / background', 'plain', 'mountain', 'desert'];

// ---------------------------------------------------------------- asset catalogue
function buildAssets() {
  const A = [];
  const add = (a) => { A.push(a); state.byId.set(a.id, a); };
  const has = (n) => !!F[n];

  // Graphics
  if (has('INCU.PIC')) add(cgaScreenAsset('INCU.PIC', 'Title screen', 'BSAVE · CGA 320×200', 'The title picture loaded by INCINT.EXE: volcano, sailing boat and two figures under the hand-lettered logo.'));
  if (has('MAP2.GBL')) add(cgaScreenAsset('MAP2.GBL', 'Global map', 'BSAVE · CGA 320×200', 'The strategic overview of the ZAUMULOR world, shown from the (G)lobal map command in IMPERIUM.EXE. The world covers the top 144 lines at half the scale of the tactical map.', true));
  if (has('HEXGRID1.SHP')) add(shpAsset());

  // Maps
  if (['MAP21.HEX', 'MAP22.HEX', 'MAP23.HEX', 'MAP24.HEX', 'MAP2.VAL'].every(has)) add(tacticalAsset());
  ['MAP21.HEX', 'MAP22.HEX', 'MAP23.HEX', 'MAP24.HEX'].forEach((n, q) => has(n) && add(quadrantAsset(n, q)));
  if (has('MAP2.VAL')) add(valAsset());

  // Screens
  if (has('WINNER.BLD')) add(textScreenAsset('WINNER.BLD'));

  // Music
  for (const exe of EXES()) {
    let k = 0;
    for (const s of stringsOf(exe)) if (s.kind === 'play') add(tuneAsset(exe, s, ++k));
  }

  // Programs
  add(graphAsset());
  for (const exe of EXES()) add(exeAsset(exe));
  if (has('BASRUN.EXE')) add(exeAsset('BASRUN.EXE'));

  // Other
  for (const n of Object.keys(F).sort()) if (/\.(bat|ba1)$/i.test(n)) add(batAsset(n));
  if (has('TRADES.PIF')) add(pifAsset('TRADES.PIF'));

  state.assets = A;
}
const GROUPS = ['Graphics', 'Maps', 'Screens', 'Music', 'Programs', 'Other'];

const PROGRAM_ROLE = {
  'INCINT.EXE': 'Start-up: scenario, players, palette, saved games',
  'IMPERIUM.EXE': 'Movement phase on the tactical / global map',
  'IBATTLE.EXE': 'Battle phase',
  'IMPEVAL.EXE': 'Evaluation between turns',
  'TRADES.EXE': 'Trade phase',
  'SCRIBE.EXE': 'Chronicle / turn report',
  'SCRIBE2.EXE': 'Chronicle, save & continue',
  'BASRUN.EXE': 'IBM BASIC Compiler 1.00 runtime (1982)',
};

// ---------------------------------------------------------------- pixel viewport
function pixelView(stage, o) {
  stage.innerHTML = '';
  const vp = h('div', { class: 'viewport' });
  const frame = h('div', { class: 'frame' });
  const layers = [o.canvas, ...(o.layers || [])];
  o.canvas.classList.add('layer', 'base');
  (o.layers || []).forEach((l) => l.classList.add('layer'));
  const crt = h('div', { class: 'crt' });
  const ov = h('canvas', { style: 'position:absolute;inset:0;pointer-events:none' });
  const box = h('div', { class: 'cursor-box' });
  vp.append(frame, ...layers, crt, ov, box);
  stage.append(vp);
  const { w, h: H } = o;
  let s = 1, tx = 0, ty = 0, userMoved = false, raf = 0;
  const A = () => (state.aspect ? 1.2 : 1);
  const api = {
    get scale() { return s; },
    apply() {
      for (const l of [frame, ...layers, crt]) {
        l.style.transform = `translate(${tx}px,${ty}px) scale(${s},${s * A()})`;
        if (l === frame || l === crt) { l.style.width = w + 'px'; l.style.height = H + 'px'; }
      }
      const zr = $('#zoomReadout'); if (zr) zr.textContent = Math.round(s * 100) + '%';
      api.overlay();
    },
    fit() {
      const r = vp.getBoundingClientRect(); if (!r.width) return;
      const pad = 56;
      let k = Math.min((r.width - pad) / w, (r.height - pad) / (H * A()));
      if (k >= 2) k = Math.floor(k * 2) / 2;
      s = k; tx = Math.round((r.width - w * s) / 2); ty = Math.round((r.height - H * s * A()) / 2);
      userMoved = false; api.apply();
    },
    zoom(f, cx, cy) {
      const r = vp.getBoundingClientRect();
      cx ??= r.width / 2; cy ??= r.height / 2;
      const ns = Math.min(40, Math.max(0.25, s * f));
      tx = cx - (cx - tx) * (ns / s); ty = cy - (cy - ty) * (ns / s); s = ns; userMoved = true; api.apply();
    },
    toScreen: (x, y) => [tx + x * s, ty + y * s * A()],
    overlay() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = vp.getBoundingClientRect(), dpr = devicePixelRatio || 1;
        ov.width = r.width * dpr; ov.height = r.height * dpr; ov.style.width = r.width + 'px'; ov.style.height = r.height + 'px';
        const ctx = ov.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, r.width, r.height);
        o.overlay?.(ctx, { s, sy: s * A(), tx, ty, toScreen: api.toScreen });
      });
    },
    destroy() { ro.disconnect(); },
  };
  vp.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = vp.getBoundingClientRect();
    api.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  let drag = null;
  vp.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, tx, ty, moved: false }; vp.setPointerCapture(e.pointerId); });
  vp.addEventListener('pointerup', (e) => {
    vp.classList.remove('dragging');
    if (drag && !drag.moved && o.onClick) { const p = pick(e); if (p) o.onClick(p.x, p.y); }
    drag = null;
  });
  const pick = (e) => {
    const r = vp.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left - tx) / s), y = Math.floor((e.clientY - r.top - ty) / (s * A()));
    return x >= 0 && y >= 0 && x < w && y < H ? { x, y } : null;
  };
  vp.addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) { drag.moved = true; vp.classList.add('dragging'); }
      tx = drag.tx + dx; ty = drag.ty + dy; userMoved = true; api.apply();
    }
    const p = pick(e);
    if (p) {
      const [sx, sy] = api.toScreen(p.x, p.y);
      Object.assign(box.style, { display: s >= 4 ? 'block' : 'none', left: sx + 'px', top: sy + 'px', width: s + 'px', height: s * A() + 'px' });
    } else box.style.display = 'none';
    o.onHover?.(p?.x ?? null, p?.y ?? null);
  });
  vp.addEventListener('pointerleave', () => { box.style.display = 'none'; o.onHover?.(null, null); });
  vp.addEventListener('dblclick', () => api.fit());
  const ro = new ResizeObserver(() => (userMoved ? api.overlay() : api.fit()));
  ro.observe(vp);
  requestAnimationFrame(() => api.fit());
  return api;
}

function cursorCard(rows) {
  const c = $('#cursorCard');
  if (!c) return;
  if (!rows) { c.innerHTML = '<div class="empty">Hover the image to inspect pixels and bytes.</div>'; return; }
  c.innerHTML = `<dl class="insp-kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
}
function colorPill(i) {
  const ci = palIdx()[i];
  return `<span class="color-pill"><i style="background:${CGA16[ci]}"></i>${i} · ${CGA16_NAMES[ci]}</span>`;
}

// ---------------------------------------------------------------- toolbars
function toolbar(...groups) { const t = $('#toolbar'); t.innerHTML = ''; t.append(...groups.filter(Boolean)); }
function tg(label, ...kids) { return h('div', { class: 'tool-group' }, label ? h('span', { class: 'tool-label' }, label) : null, ...kids); }
function seg(options, value, onPick) {
  return h('div', { class: 'seg' }, options.map(([v, label, title]) =>
    h('button', { 'aria-pressed': String(v === value), title: title || null, onclick: () => onPick(v) }, label)));
}
function paletteTools() {
  const p = state.pal;
  return [
    tg('Palette', seg(PRESETS.map((x, i) => [x.id, x.label, `${x.note} (${i + 1})`]), p.preset, (id) => { const x = PRESETS.find((q) => q.id === id); setPal({ pal: x.pal, bright: x.bright, bg: x.bg }); })),
    tg('Sea', h('div', { class: 'swatches' }, CGA16.map((c, i) => h('button', { class: 'swatch', style: `background:${c}`, title: `Background: ${CGA16_NAMES[i]} (B)`, 'aria-pressed': String(i === p.bg), onclick: () => setPal({ bg: i }) })))),
    tg(null, seg([[0, 'Pal 0', 'green · red · brown'], [1, 'Pal 1', 'cyan · magenta · white']], p.pal, (v) => setPal({ pal: v })),
      seg([[false, 'Low'], [true, 'High']], p.bright, (v) => setPal({ bright: v })),
      h('span', { class: 'pal-chips' }, palIdx().map((ci, i) => h('i', { class: 'pal-chip', style: `background:${CGA16[ci]}`, title: `${i}: ${CGA16_NAMES[ci]}` })))),
  ];
}
function zoomTools() {
  return tg(null,
    h('button', { class: 'btn', title: 'Zoom out (−)', onclick: () => state.vp?.zoom(1 / 1.25) }, '−'),
    h('span', { class: 'zoom-readout', id: 'zoomReadout' }, '100%'),
    h('button', { class: 'btn', title: 'Zoom in (+)', onclick: () => state.vp?.zoom(1.25) }, '+'),
    h('button', { class: 'btn', title: 'Fit (0)', onclick: () => state.vp?.fit() }, 'Fit'),
    h('button', { class: 'btn', title: 'Export PNG (E)', onclick: exportPng, html: '<svg viewBox="0 0 16 16"><path d="M8 2v8m0 0L5 7m3 3l3-3M3 12v2h10v-2" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>Export PNG' }));
}
function overlayTools(keys) {
  const L = { grid: ['Hex grid', 'G'], terrain: ['Terrain', 'T'], cities: ['Cities', 'L'], labels: ['Coordinates', ''], strips: ['GET strips', ''] };
  return tg('Overlays', keys.map((k) => h('button', { class: 'chip', 'aria-pressed': String(!!state.overlays[k]), title: L[k][1] ? `Toggle (${L[k][1]})` : null, onclick: () => toggleOverlay(k) }, L[k][0])));
}
function toggleOverlay(k) {
  state.overlays[k] = !state.overlays[k]; store.set('overlays', state.overlays);
  rerender({ keepView: true });
}

// keep viewport transform when re-rendering for palette/overlay changes
let keepTransform = null;
function rerender({ keepView } = {}) {
  if (!state.current) return;
  renderView(state.current, state.view, { keep: keepView });
}

// ---------------------------------------------------------------- asset factories
function cgaScreenAsset(name, title, sub, about, isGlobal = false) {
  const b = F[name].bytes, bs = parseBsave(b), px = decodeCga(bs.data);
  return {
    id: name, group: 'Graphics', title, sub, file: name, icon: 'image', kind: 'cga',
    thumb: () => drawIndexed(document.createElement('canvas'), 320, 200, px, pal()),
    views: [['image', 'Image'], ['hex', 'Hex']],
    regions: () => [
      { s: 0, e: 7, label: 'BSAVE header', color: '#ff55ff' },
      { s: 7, e: 7 + 0x2000, label: 'Even scan lines', color: '#55ffff' },
      { s: 7 + 0x2000, e: 7 + bs.len, label: 'Odd scan lines', color: '#6fcf6b' },
      { s: 7 + bs.len, e: b.length, label: '128-byte record padding', color: '#5d6579' },
    ],
    render(stage) {
      const c = drawIndexed(h('canvas'), 320, 200, px, pal());
      const layers = [];
      if (isGlobal && state.overlays.grid) layers.push(gridLayer(0.5));
      state.vp = pixelView(stage, {
        canvas: c, layers, w: 320, h: 200,
        overlay: isGlobal ? (ctx, t) => mapOverlay(ctx, t, 0.5) : null,
        onHover: (x, y) => {
          if (x == null) { cursorCard(null); state.lastOffset = null; return; }
          const off = 7 + cgaOffset(x, y), bit = 6 - 2 * (x & 3);
          state.lastOffset = off;
          const rows = [['Pixel', `${x}, ${y}`], ['Colour', colorPill(px[y * 320 + x])], ['Scan bank', y & 1 ? 'odd (+0x2000)' : 'even'], ['File offset', `${hex(off)} · bits ${bit + 1}–${bit}`], ['Byte', hex(b[off], 2)]];
          if (isGlobal) { const cell = cellAt(x * 2, y * 2); if (cell) rows.push(['Hex', `${cell.col}, ${cell.row} · ${TERRAIN[cell.terrain]?.name}`]); }
          cursorCard(rows); status(`${name} · (${x},${y}) colour ${px[y * 320 + x]} · offset ${hex(off)}`);
        },
      });
      toolbar(...paletteTools(), isGlobal ? overlayTools(['grid', 'terrain', 'cities']) : null, zoomTools());
    },
    inspector: () => [
      sec('About', `<p>${about}</p>`),
      sec('Format', kv([['Container', 'BASIC <code>BSAVE</code>'], ['Segment', hex(bs.seg)], ['Offset', hex(bs.off)], ['Length', `${hex(bs.len)} (${kb(bs.len)})`], ['Mode', 'CGA 320×200, 2 bpp'], ['Layout', 'interlaced, 80 B/line'], ['Padding', `${bs.padding} B`]]),
        '<p>A raw dump of CGA video memory at <code>B800:0000</code>, reloaded in BASIC with <code>BLOAD</code>.</p>'),
      cursorSec(), legendSec(isGlobal),
    ],
    exportCanvas: () => drawIndexed(h('canvas'), 320, 200, px, pal()),
  };
}

function shpAsset() {
  const name = 'HEXGRID1.SHP', { ints, get } = parseShp(F[name].bytes);
  return {
    id: name, group: 'Graphics', title: 'Hex grid tile', sub: 'GET array as text · 160×48', file: name, icon: 'image', kind: 'cga',
    thumb: () => drawIndexed(h('canvas'), get.w, get.h, get.px, pal()),
    views: [['image', 'Image'], ['tiled', 'Tiled'], ['text', 'Source'], ['hex', 'Hex']],
    render(stage, view) {
      if (view === 'text') return textView(stage, [['Decimal integers', ints.slice(0, 2).join(', ') + ` … (${ints.length} values)`]], dosText(F[name].bytes).text);
      const tiled = view === 'tiled';
      const W = tiled ? 640 : get.w, H = tiled ? 288 : get.h;
      let px = get.px;
      if (tiled) { px = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px[y * W + x] = get.px[(y % 48) * 160 + (x % 160)]; }
      const c = drawIndexed(h('canvas'), W, H, px, pal());
      state.vp = pixelView(stage, {
        canvas: c, w: W, h: H,
        onHover: (x, y) => {
          if (x == null) return cursorCard(null);
          const lx = x % 160, ly = y % 48, int = 2 + ly * 20 + (lx >> 3);
          state.lastOffset = null;
          cursorCard([['Pixel', `${x}, ${y}`], ['Colour', colorPill(px[y * W + x])], ['Integer #', `${int} (line ${int + 1})`], ['Value', ints[int]]]);
        },
      });
      toolbar(...paletteTools(), zoomTools());
    },
    inspector: () => [
      sec('About', '<p>The hex outline that IMPERIUM.EXE draws over each map strip with <code>PUT</code>. It is tiled 4 across and 6 down over the 640×288 tactical map: pointy-top hexes, 32 px wide, with a 24 px row pitch.</p>'),
      sec('Format', kv([['Container', 'text, one integer per line'], ['Values', ints.length], ['Header', `${ints[0]} bits × ${ints[1]} rows`], ['Image', `${get.w}×${get.h}, 2 bpp`], ['Row bytes', get.rb]]),
        '<p>A BASIC integer array filled by <code>GET</code>, then written out with <code>PRINT #</code>, one signed 16-bit value per line. Reading it back gives the same bytes as a binary <code>GET</code> buffer.</p>'),
      cursorSec(),
    ],
    exportCanvas: () => drawIndexed(h('canvas'), get.w, get.h, get.px, pal()),
  };
}

// --- tactical map
let _tac;
function tactical() {
  if (_tac) return _tac;
  const qs = ['MAP21.HEX', 'MAP22.HEX', 'MAP23.HEX', 'MAP24.HEX'].map((n) => parseHexQuadrant(F[n].bytes));
  const W = 640, H = 288, px = new Uint8Array(W * H);
  qs.forEach((q, i) => { const ox = (i % 2) * 320, oy = (i >> 1) * 144; for (let y = 0; y < 144; y++) px.set(q.px.subarray(y * 320, y * 320 + 320), (oy + y) * W + ox); });
  return (_tac = { W, H, px, qs, val: parseVal(F['MAP2.VAL'].bytes) });
}
function cellAt(x, y) {
  const t = tactical(), p = hexAt(x, y);
  return p ? t.val.at(p.col, p.row) : null;
}
function gridLayer(scale = 1) {
  const g = parseShp(F['HEXGRID1.SHP'].bytes).get;
  const W = 640, H = 288, c = h('canvas', { width: W, height: H }), ctx = c.getContext('2d'), img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g.px[(y % 48) * 160 + (x % 160)]) { const o = (y * W + x) * 4; img.data.set([255, 255, 255, 150], o); }
  ctx.putImageData(img, 0, 0);
  if (scale === 1) return c;
  const c2 = h('canvas', { width: 320, height: 200 }); const k = c2.getContext('2d'); k.imageSmoothingEnabled = true; k.globalAlpha = .7; k.drawImage(c, 0, 0, 320, 144);
  return c2;
}
function hexPath(ctx, t, cx, cy, sc) {
  ctx.beginPath();
  const pts = [[0, -16.5], [16, -8.5], [16, 8.5], [0, 16.5], [-16, 8.5], [-16, -8.5]];
  pts.forEach(([dx, dy], i) => { const [x, y] = t.toScreen((cx + dx) * sc, (cy + dy) * sc); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  ctx.closePath();
}
let hoverCell = null;
function mapOverlay(ctx, t, sc = 1) {
  const T = tactical();
  const [cx0, cy0] = t.toScreen(0, 0), [cx1, cy1] = t.toScreen(640 * sc, 288 * sc);
  ctx.save(); ctx.beginPath(); ctx.rect(cx0, cy0, cx1 - cx0, cy1 - cy0); ctx.clip();
  if (state.overlays.terrain) {
    ctx.globalAlpha = 0.55;
    for (const c of T.val.cells) {
      const { x, y } = hexCenter(c.col, c.row);
      hexPath(ctx, t, x, y, sc); ctx.fillStyle = TERRAIN[c.terrain]?.color || '#f0f'; ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (hoverCell) {
    const { x, y } = hexCenter(hoverCell.col, hoverCell.row);
    hexPath(ctx, t, x, y, sc); ctx.strokeStyle = '#ffcf6b'; ctx.lineWidth = 2.5; ctx.stroke();
  }
  const fs = Math.max(9, Math.min(13, t.s * 4 * sc));
  if (state.overlays.labels && t.s * sc >= 1.2) {
    ctx.font = `500 ${fs - 1}px ${getComputedStyle(document.body).getPropertyValue('--mono')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const c of T.val.cells) {
      const { x, y } = hexCenter(c.col, c.row), [sx, sy] = t.toScreen(x * sc, y * sc);
      ctx.fillStyle = '#000a'; ctx.fillText(`${c.col},${c.row}`, sx + 1, sy + 1); ctx.fillStyle = '#fff'; ctx.fillText(`${c.col},${c.row}`, sx, sy);
    }
  }
  if (state.overlays.cities) {
    for (const city of T.val.cities) {
      const { x, y } = hexCenter(city.col, city.row), [sx, sy] = t.toScreen(x * sc, y * sc);
      const r = Math.max(6, Math.min(14, t.s * 5 * sc));
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fillStyle = '#0b0d12d0'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#ffcf6b'; ctx.stroke();
      ctx.fillStyle = '#ffcf6b'; ctx.font = `700 ${Math.round(r * 1.1)}px ${getComputedStyle(document.body).getPropertyValue('--ui')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(city.i + 1), sx, sy + 0.5);
    }
  }
  ctx.restore();
}
function mapHoverRows(x, y) {
  const T = tactical(), c = cellAt(x, y);
  const q = (y >= 144 ? 2 : 0) + (x >= 320 ? 1 : 0), qx = x % 320, qy = y % 144;
  const off = hexQuadrantOffset(qx, qy), qname = `MAP2${q + 1}.HEX`;
  state.lastOffset = { file: qname, off };
  const rows = [['Pixel', `${x}, ${y}`], ['Colour', colorPill(T.px[y * 640 + x]) + ` <span style="color:var(--faint)">(${PIXEL_ROLE[T.px[y * 640 + x]]})</span>`], ['Source', `${qname} · strip ${(qy / 48 | 0) * 2 + (qx / 160 | 0)}`], ['File offset', hex(off)]];
  if (c) {
    rows.push(['Hex', `col ${c.col}, row ${c.row}`], ['Terrain', `<span class="color-pill"><i style="background:${TERRAIN[c.terrain]?.color}"></i>${c.terrain} · ${TERRAIN[c.terrain]?.name}</span>`], ['MAP2.VAL', `line ${c.line} · value ${c.value}`]);
    const city = T.val.cities.find((k) => k.col === c.col && k.row === c.row);
    if (city) rows.push(['City', `#${city.i + 1} (line ${city.line})`]);
  }
  return { rows, c };
}
function tacticalAsset() {
  return {
    id: 'tactical-map', group: 'Maps', title: 'Tactical map', sub: 'MAP21–24.HEX + VAL + SHP', file: 'MAP2*.HEX', icon: 'map', kind: 'cga',
    thumb: () => { const T = tactical(); return drawIndexed(h('canvas'), T.W, T.H, T.px, pal()); },
    views: [['map', 'Map']],
    render(stage) {
      const T = tactical();
      const c = drawIndexed(h('canvas'), T.W, T.H, T.px, pal());
      const layers = state.overlays.grid ? [gridLayer()] : [];
      state.vp = pixelView(stage, {
        canvas: c, layers, w: T.W, h: T.H,
        overlay: (ctx, t) => mapOverlay(ctx, t, 1),
        onHover: (x, y) => {
          if (x == null) { hoverCell = null; state.vp?.overlay(); return cursorCard(null); }
          const { rows, c } = mapHoverRows(x, y);
          if (c !== hoverCell) { hoverCell = c; state.vp?.overlay(); }
          cursorCard(rows);
          status(`Tactical map · (${x},${y})${c ? ` · hex ${c.col},${c.row} ${TERRAIN[c.terrain]?.name}` : ''}`);
        },
        onClick: (x, y) => { const c = cellAt(x, y); if (c) toast(`Hex ${c.col},${c.row} — ${TERRAIN[c.terrain]?.name} (MAP2.VAL line ${c.line})`); },
      });
      toolbar(...paletteTools(), overlayTools(['grid', 'terrain', 'cities', 'labels']), zoomTools());
    },
    inspector: () => {
      const T = tactical();
      return [
        sec('About', `<p>The full <b>${esc(T.val.name)}</b> world as IMPERIUM.EXE draws it, one screen-sized quadrant at a time. The viewer joins the four quadrant files into one 640×288 map, adds the authentic hex grid tile, and overlays terrain and cities from <code>MAP2.VAL</code>.</p>`),
        sec('Assembly', kv([['NW', 'MAP21.HEX'], ['NE', 'MAP22.HEX'], ['SW', 'MAP23.HEX'], ['SE', 'MAP24.HEX'], ['Quadrant', '320×144 = 2×3 strips'], ['Strip', '160×48 GET array'], ['Hex grid', '20 × 12, pointy-top']]),
          '<p><span class="conf verified">verified</span> The quadrant edges line up and the terrain codes match the artwork hex by hex.</p>'),
        cursorSec(), legendSec(true),
      ];
    },
    exportCanvas: () => { const T = tactical(); return drawIndexed(h('canvas'), T.W, T.H, T.px, pal()); },
  };
}
function quadrantAsset(name, qi) {
  const b = F[name].bytes, q = parseHexQuadrant(b);
  const pos = ['north-west', 'north-east', 'south-west', 'south-east'][qi];
  return {
    id: name, group: 'Maps', title: `Quadrant ${pos.toUpperCase().split('-').map((w) => w[0]).join('')}`, sub: `6 GET strips · 320×144`, file: name, icon: 'map', kind: 'cga',
    thumb: () => drawIndexed(h('canvas'), 320, 144, q.px, pal()),
    views: [['image', 'Image'], ['hex', 'Hex']],
    regions: () => q.strips.flatMap((s) => [
      { s: s.offset, e: s.offset + 4, label: `Strip ${s.k} header`, color: '#ff55ff' },
      { s: s.offset + 4, e: s.offset + s.size, label: `Strip ${s.k} pixels`, color: s.k % 2 ? '#6fcf6b' : '#55ffff' },
      { s: s.offset + s.size, e: Math.min(b.length, s.offset + HEX_STRIDE), label: 'Array slack', color: '#5d6579' },
    ]),
    render(stage) {
      const c = drawIndexed(h('canvas'), 320, 144, q.px, pal());
      state.vp = pixelView(stage, {
        canvas: c, w: 320, h: 144,
        overlay: (ctx, t) => {
          if (!state.overlays.strips) return;
          ctx.font = `600 11px ${getComputedStyle(document.body).getPropertyValue('--mono')}`;
          for (const s of q.strips) {
            const [x0, y0] = t.toScreen(s.x, s.y), [x1, y1] = t.toScreen(s.x + 160, s.y + 48);
            ctx.strokeStyle = '#ffcf6b'; ctx.setLineDash([5, 4]); ctx.strokeRect(x0 + .5, y0 + .5, x1 - x0 - 1, y1 - y0 - 1); ctx.setLineDash([]);
            const label = `#${s.k} @${hex(s.offset)}`; ctx.fillStyle = '#0b0d12cc'; ctx.fillRect(x0 + 4, y0 + 4, ctx.measureText(label).width + 10, 18);
            ctx.fillStyle = '#ffcf6b'; ctx.textBaseline = 'middle'; ctx.fillText(label, x0 + 9, y0 + 13);
          }
        },
        onHover: (x, y) => {
          if (x == null) return cursorCard(null);
          const off = hexQuadrantOffset(x, y); state.lastOffset = off;
          const k = (y / 48 | 0) * 2 + (x / 160 | 0);
          cursorCard([['Pixel', `${x}, ${y}`], ['Colour', colorPill(q.px[y * 320 + x])], ['Strip', `#${k} at ${hex(k * HEX_STRIDE)}`], ['File offset', hex(off)], ['Byte', hex(b[off], 2)]]);
          status(`${name} · (${x},${y}) · strip ${k} · offset ${hex(off)}`);
        },
      });
      toolbar(...paletteTools(), overlayTools(['strips']), zoomTools());
    },
    inspector: () => [
      sec('About', `<p>The ${pos} quarter of the tactical map, stored as six BASIC <code>GET</code> buffers. IMPERIUM.EXE <code>PUT</code>s them on screen in two columns of three.</p>`, `<p><button class="link" data-goto="tactical-map">Open the assembled map →</button></p>`),
      sec('Format', kv([['Strips', q.strips.length], ['Strip size', '160×48, 2 bpp'], ['GET header', '320 bits, 48 rows'], ['Stride', `${HEX_STRIDE} B (array slack)`], ['Order', 'left→right, top→bottom']])),
      cursorSec(),
    ],
    exportCanvas: () => drawIndexed(h('canvas'), 320, 144, q.px, pal()),
  };
}

function valAsset() {
  const name = 'MAP2.VAL';
  return {
    id: name, group: 'Maps', title: 'Map data', sub: 'Text · names, cities, terrain', file: name, icon: 'data',
    views: [['hexmap', 'Hex map'], ['table', 'Tables'], ['raw', 'Raw'], ['hex', 'Hex']],
    render(stage, view) {
      const v = tactical().val;
      if (view === 'raw') return textView(stage, null, dosText(F[name].bytes).text, true);
      if (view === 'table') {
        toolbar();
        stage.classList.add('scroll');
        const terrCount = TERRAIN.map((t) => v.cells.filter((c) => c.terrain === t.id).length);
        stage.innerHTML = `<div class="textview">
          <h3>Scenario</h3><dl class="kv"><dt>Name</dt><dd>${esc(v.name)}</dd><dt>Map size (line 2)</dt><dd>${v.header.join(' × ')} hexes (columns × rows)</dd></dl>
          <h3>Names A–Z (lines 3–28)</h3><div class="refs">${v.names.map((n, i) => `<span class="chip"><b style="color:var(--accent)">${String.fromCharCode(65 + i)}</b> ${esc(n)}</span>`).join('')}</div>
          <h3>Cities (lines 29–38)</h3>
          <table class="data"><thead><tr><th>#</th><th>Col</th><th>Row</th><th>Terrain at hex</th><th>Line</th></tr></thead><tbody>
          ${v.cities.map((c) => { const cell = v.at(c.col, c.row); return `<tr><td class="mono">${c.i + 1}</td><td class="mono">${c.col}</td><td class="mono">${c.row}</td><td>${cell ? `<span class="color-pill"><i style="background:${TERRAIN[cell.terrain].color}"></i>${TERRAIN[cell.terrain].name}</span>` : '—'}</td><td class="num">${c.line}</td></tr>`; }).join('')}
          </tbody></table>
          <h3>Terrain cells (lines 39–278)</h3>
          <div class="legend">${TERRAIN.map((t, i) => `<span><i style="background:${t.color}"></i>${t.id} ${t.name} <b class="mono" style="margin-left:auto;color:var(--muted)">${terrCount[i]}</b></span>`).join('')}</div>
          <p style="color:var(--faint);font-size:12px">The terrain names come from a string in IMPERIUM.EXE: "coast","plain","desert","mountain","sea" (codes 1–5). The second number on each line is 0 everywhere.</p>
        </div>`;
        return;
      }
      // hex map (vector)
      toolbar(tg('Overlays', h('button', { class: 'chip', 'aria-pressed': String(state.overlays.labels), onclick: () => toggleOverlay('labels') }, 'Coordinates')));
      stage.classList.add('scroll');
      const R = 19, w = Math.sqrt(3) * R, W = 21 * w + 20, H = 12 * 1.5 * R + R + 30;
      const cityAt = new Map(v.cities.map((c) => [`${c.col},${c.row}`, c]));
      const cells = v.cells.map((c) => {
        const cx = 10 + w / 2 + (c.col - 1) * w + ((c.row - 1) % 2 ? w / 2 : 0), cy = 10 + R + (c.row - 1) * 1.5 * R;
        const pts = [...Array(6)].map((_, k) => { const a = Math.PI / 180 * (60 * k - 90); return `${(cx + R * Math.cos(a)).toFixed(1)},${(cy + R * Math.sin(a)).toFixed(1)}`; }).join(' ');
        const city = cityAt.get(`${c.col},${c.row}`);
        return `<g class="cell" data-i="${c.i}"><polygon points="${pts}" fill="${TERRAIN[c.terrain]?.color}" fill-opacity="${c.terrain ? .85 : .25}" stroke="#0b0d12" stroke-width="1.5"/>
          ${state.overlays.labels ? `<text x="${cx}" y="${cy + 3}" text-anchor="middle" font-size="8.5" fill="#0b0d12" font-family="var(--mono)">${c.col},${c.row}</text>` : ''}
          ${city ? `<circle cx="${cx}" cy="${cy}" r="8" fill="#0b0d12" stroke="#ffcf6b" stroke-width="2"/><text x="${cx}" y="${cy + 3.5}" text-anchor="middle" font-size="10" font-weight="700" fill="#ffcf6b">${city.i + 1}</text>` : ''}</g>`;
      }).join('');
      stage.innerHTML = `<div style="padding:8px 24px 40px"><svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:1100px;display:block;margin:0 auto" class="hexsvg">${cells}</svg>
        <div class="legend" style="max-width:520px;margin:14px auto 0;grid-template-columns:repeat(3,1fr)">${TERRAIN.map((t) => `<span><i style="background:${t.color}"></i>${t.id} · ${t.name}</span>`).join('')}<span><i style="background:#0b0d12;box-shadow:0 0 0 2px #ffcf6b;border-radius:50%"></i>city</span></div></div>`;
      stage.querySelector('svg').addEventListener('mousemove', (e) => {
        const g = e.target.closest('.cell'); if (!g) return;
        const c = v.cells[+g.dataset.i], city = cityAt.get(`${c.col},${c.row}`);
        cursorCard([['Hex', `col ${c.col}, row ${c.row}`], ['Terrain', `${c.terrain} · ${TERRAIN[c.terrain]?.name}`], ['Value', c.value], ['Line', c.line], ...(city ? [['City', `#${city.i + 1}`]] : [])]);
        status(`MAP2.VAL line ${c.line}: "${c.terrain}  ${c.value}" → hex ${c.col},${c.row} ${TERRAIN[c.terrain]?.name}`);
      });
    },
    inspector: () => {
      const v = tactical().val, t = dosText(F[name].bytes);
      return [
        sec('About', `<p>The scenario file for <b>${esc(v.name)}</b>, read by INCINT.EXE (the string "MAP2" plus ".VAL"). It is plain text written with BASIC <code>PRINT #</code>, so every number has a leading sign space.</p>`),
        sec('Layout', kv([['Line 1', 'scenario name'], ['Line 2', `"${v.header.join(' ')}"`], ['Lines 3–28', '26 names, A–Z'], ['Lines 29–38', '10 city hexes (col,row)'], ['Lines 39–278', '240 cells, column by column'], ['EOF (0x1A)', `${hex(t.eof)}`], ['After EOF', `${t.padding} B stale padding`]]),
          '<p><span class="conf verified">verified</span> The cells run down each column (12 per column, 20 columns, as line 2 says). With that order, sea falls on the background colour 43/43 times, plain on colour 1 76/76 times and desert on colour 3 31/33 times. <span class="conf inferred">inferred</span> The names are not tied to cities in this file.</p>'),
        cursorSec(), legendSec(true),
      ];
    },
  };
}

function textScreenAsset(name) {
  const b = F[name].bytes, bs = parseBsave(b), ts = parseTextScreen(bs);
  return {
    id: name, group: 'Screens', title: 'Winner screen', sub: `BSAVE · text ${ts.cols}×${ts.rows}`, file: name, icon: 'text', kind: 'text',
    thumb: () => drawText(h('canvas'), ts.cols, ts.rows, ts.cells),
    views: [['screen', 'Screen'], ['chars', 'Characters'], ['hex', 'Hex']],
    regions: () => [{ s: 0, e: 7, label: 'BSAVE header', color: '#ff55ff' }, { s: 7, e: 7 + bs.len, label: 'char / attribute pairs', color: '#55ffff' }, { s: 7 + bs.len, e: b.length, label: 'padding', color: '#5d6579' }],
    render(stage, view) {
      if (view === 'chars') {
        let s = '';
        for (let r = 0; r < ts.rows; r++) { for (let c = 0; c < ts.cols; c++) s += CP437[ts.cells[(r * ts.cols + c) * 2]] || ' '; s += '\n'; }
        const attrs = {}; for (let i = 1; i < bs.len; i += 2) attrs[ts.cells[i]] = (attrs[ts.cells[i]] || 0) + 1;
        return textView(stage, Object.entries(attrs).map(([a, n]) => [`Attribute ${hex(+a, 2)}`, `${CGA16_NAMES[a & 15]} on ${CGA16_NAMES[(a >> 4) & 7]}${a & 128 ? ' (blink)' : ''} · ${n} cells`]), s);
      }
      const c = drawText(h('canvas'), ts.cols, ts.rows, ts.cells);
      state.vp = pixelView(stage, {
        canvas: c, w: ts.cols * 8, h: ts.rows * 8,
        onHover: (x, y) => {
          if (x == null) return cursorCard(null);
          const col = x >> 3, row = y >> 3, i = (row * ts.cols + col) * 2, ch = ts.cells[i], at = ts.cells[i + 1];
          state.lastOffset = 7 + i;
          cursorCard([['Cell', `col ${col}, row ${row}`], ['Char', `${hex(ch, 2)} · <b style="font-size:15px">${esc(CP437[ch])}</b>`], ['Foreground', `<span class="color-pill"><i style="background:${CGA16[at & 15]}"></i>${CGA16_NAMES[at & 15]}</span>`], ['Background', `<span class="color-pill"><i style="background:${CGA16[(at >> 4) & 7]}"></i>${CGA16_NAMES[(at >> 4) & 7]}</span>`], ['Attribute', hex(at, 2)], ['File offset', hex(7 + i)]]);
          status(`${name} · cell ${col},${row} · '${CP437[ch]}' attr ${hex(at, 2)}`);
        },
      });
      toolbar(zoomTools());
    },
    inspector: () => [
      sec('About', '<p>A complete 40-column text page saved with <code>BSAVE</code> and loaded by SCRIBE2.EXE at the end of the game: a temple or palace drawn in CP437 box characters, red on black, with ¼ fill (<code>0xAC</code>), a grey courtyard and a cyan ▓ panel.</p>', '<p><span class="conf inferred">inferred</span> The winner\'s name is probably printed in the cyan panel.</p>'),
      sec('Format', kv([['Container', 'BASIC BSAVE'], ['Segment', hex(bs.seg)], ['Length', `${hex(bs.len)} (${kb(bs.len)})`], ['Mode', `text ${ts.cols}×${ts.rows} (SCREEN 0, WIDTH 40)`], ['Cell', 'char + attribute byte'], ['Font', 'IBM 8×8 (CP437)']])),
      cursorSec(),
    ],
    exportCanvas: () => drawText(h('canvas'), ts.cols, ts.rows, ts.cells),
  };
}

// --- music
function tuneAsset(exe, s, k) {
  const parsed = parsePlay(s.text);
  const id = `tune:${exe}:${k}`;
  const notes = parsed.events.filter((e) => e.type === 'note');
  return {
    id, group: 'Music', title: `${exe.replace('.EXE', '')} · tune ${k}`, sub: s.text, file: exe, icon: 'music', kind: 'tune', tune: parsed, source: s,
    views: [['tune', 'Tune']],
    render(stage) {
      toolbar();
      const playing = state.playing?.id === id;
      const tokens = parsed.events.map((e) => ({ ...e }));
      let html = '', last = 0;
      for (const e of tokens) {
        html += esc(s.text.slice(last, e.span[0]));
        html += `<span class="tok-${e.type}" data-t="${e.t}">${esc(s.text.slice(e.span[0], e.span[1]))}</span>`;
        last = e.span[1];
      }
      html += esc(s.text.slice(last));
      stage.innerHTML = `<div class="tune">
        <div class="tune-hero">
          <button class="play-btn" id="tunePlay" title="Play / stop (Space)">${playing ? STOP_SVG : PLAY_SVG}</button>
          <div class="tune-stats">
            <div class="stat"><b>${notes.length}</b><span>notes</span></div>
            <div class="stat"><b>${parsed.duration.toFixed(2)}s</b><span>length</span></div>
            <div class="stat"><b>${parsed.final.t}</b><span>tempo</span></div>
            <div class="stat"><b>${notes.length ? notes.reduce((a, n) => (n.midi < a.midi ? n : a)).name + '–' + notes.reduce((a, n) => (n.midi > a.midi ? n : a)).name : '—'}</b><span>range</span></div>
          </div>
        </div>
        <div class="mml" id="mml">${html}</div>
        <canvas class="roll" id="roll"></canvas>
        ${parsed.warnings.map((w) => `<div class="warn">⚠ ${esc(w)}</div>`).join('')}
      </div>`;
      $('#tunePlay').onclick = () => togglePlay(this);
      drawRoll($('#roll'), parsed, -1);
      new ResizeObserver(() => drawRoll($('#roll'), parsed, state.playing?.id === id ? state.playing.now : -1)).observe($('#roll'));
    },
    inspector: () => [
      sec('About', `<p>A <code>PLAY</code> string stored as a constant in <b>${exe}</b> at ${hex(s.offset)}. The viewer interprets it as BASIC's music macro language and voices it as a PC-speaker square wave.</p>`),
      sec('Source', kv([['Program', `<button class="link" data-goto="${exe}" data-string="${s.offset}">${exe}</button>`], ['Offset', hex(s.offset)], ['DS pointer', hex(s.ptr)], ['Length', s.len], ['Context', PROGRAM_ROLE[exe] || '—']])),
      sec('Interpretation', kv([['Octave 3', 'starts at middle C'], ['A in O3', '440 Hz'], ['Default', 'T120 L4 O4 MN'], ['MN / ML / MS', '7/8 · 1 · 3/4 duration']])),
    ],
  };
}
function drawRoll(cv, parsed, now) {
  if (!cv) return;
  const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  cv.width = r.width * dpr; cv.height = r.height * dpr;
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const notes = parsed.events.filter((e) => e.type === 'note');
  const W = r.width, H = r.height, pad = 18;
  ctx.clearRect(0, 0, W, H);
  if (!notes.length) return;
  const lo = Math.min(...notes.map((n) => n.midi)) - 3, hi = Math.max(...notes.map((n) => n.midi)) + 3;
  const X = (t) => pad + (t / parsed.duration) * (W - pad * 2), Y = (m) => pad + (1 - (m - lo) / (hi - lo)) * (H - pad * 2);
  for (let m = lo; m <= hi; m++) {
    const black = [1, 3, 6, 8, 10].includes(m % 12);
    ctx.fillStyle = black ? '#ffffff05' : '#ffffff00'; ctx.fillRect(pad, Y(m) - (H - pad * 2) / (hi - lo) / 2, W - pad * 2, (H - pad * 2) / (hi - lo));
    if (m % 12 === 0) { ctx.fillStyle = '#5d6579'; ctx.font = '10px ui-monospace, monospace'; ctx.fillText('C' + (m / 12 - 2), 2, Y(m) + 3); ctx.fillStyle = '#ffffff10'; ctx.fillRect(pad, Y(m), W - pad * 2, 1); }
  }
  const nh = Math.max(4, Math.min(14, (H - pad * 2) / (hi - lo) - 2));
  for (const n of notes) {
    const on = now >= n.t && now < n.t + n.d;
    ctx.fillStyle = on ? '#ff55ff' : now > n.t + n.d ? '#ff55ff66' : '#55ffffaa';
    if (on) { ctx.shadowColor = '#ff55ff'; ctx.shadowBlur = 16; }
    ctx.beginPath(); ctx.roundRect(X(n.t), Y(n.midi) - nh / 2, Math.max(3, X(n.t + n.on) - X(n.t) - 1), nh, 3); ctx.fill();
    ctx.shadowBlur = 0;
  }
  if (now >= 0) { ctx.fillStyle = '#ffcf6b'; ctx.fillRect(X(now), pad - 6, 1.5, H - pad * 2 + 12); }
}
function togglePlay(asset) {
  if (state.playing) { const was = state.playing.id; stopPlay(); if (was === asset.id) return; }
  const id = asset.id, p = asset.tune;
  audio();
  const handle = playEvents(p.events, p.duration, {
    onNote: (e, now) => {
      if (!state.playing || state.playing.id !== id) return;
      state.playing.now = e === null && now === p.duration ? -1 : now;
      if (state.current?.id === id) {
        document.querySelectorAll('#mml span.on').forEach((x) => x.classList.remove('on'));
        if (e) $(`#mml span[data-t="${e.t}"]`)?.classList.add('on');
        drawRoll($('#roll'), p, state.playing.now);
      }
    },
  });
  state.playing = { id, handle, now: 0 };
  markPlaying();
  handle.done.then(() => {
    if (state.playing?.id !== id) return;
    state.playing = null; markPlaying();
    if (state.jukebox) {
      const tunes = state.assets.filter((a) => a.kind === 'tune'), i = tunes.findIndex((a) => a.id === id);
      if (i >= 0 && i < tunes.length - 1) setTimeout(() => { if (!state.jukebox) return; select(tunes[i + 1].id); togglePlay(tunes[i + 1]); }, 450);
      else state.jukebox = false;
    }
  });
}
function stopPlay() { state.playing?.handle.stop(); state.playing = null; markPlaying(); }
function markPlaying() {
  document.querySelectorAll('.item').forEach((el) => el.classList.toggle('playing', el.dataset.id === state.playing?.id));
  const b = $('#tunePlay'); if (b) b.innerHTML = state.playing?.id === state.current?.id ? STOP_SVG : PLAY_SVG;
  document.querySelectorAll('.mini-play').forEach((m) => { m.innerHTML = m.dataset.id === state.playing?.id ? STOP_SVG : PLAY_SVG; });
}

// --- programs
function exeAsset(name) {
  const b = F[name].bytes, mz = parseMz(b);
  const isRt = name === 'BASRUN.EXE';
  return {
    id: name, group: 'Programs', title: name, sub: PROGRAM_ROLE[name] || 'Compiled BASIC module', file: name, icon: 'program', kind: 'exe',
    views: [['strings', 'Strings'], ['header', 'Header'], ['hex', 'Hex']],
    regions: () => [
      { s: 0, e: mz.headerParas * 16, label: 'MZ header', color: '#ff55ff' },
      ...stringsOf(name).map((s) => ({ s: s.offset, e: s.offset + 4 + s.len, label: isRt ? 'text' : 'string constant', color: s.kind === 'play' ? '#ff55ff' : '#ffcf6b' })),
    ],
    render(stage, view) {
      if (view === 'header') {
        const { fwd, back } = refIndex();
        const rows = [['Image size', `${kb(mz.imageSize)} B`], ['Header', `${mz.headerParas} paragraphs (${mz.headerParas * 16} B)`], ['Relocations', mz.relocations], ['Min / max alloc', `${hex(mz.minAlloc)} / ${hex(mz.maxAlloc)}`], ['Initial CS:IP', `${hex(mz.cs)}:${hex(mz.ip)}`], ['Initial SS:SP', `${hex(mz.ss)}:${hex(mz.sp)}`], ['Checksum', hex(mz.checksum)]];
        toolbar();
        stage.classList.add('scroll');
        const refs = fwd[name] ? [...fwd[name].keys()] : [];
        const by = (back[name] || []).map((r) => r.exe);
        stage.innerHTML = `<div class="textview"><h3>MZ header</h3><dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
          ${isRt ? '' : `<h3>Loads</h3><div class="refs">${refs.map((r) => F[r] ? `<button class="chip" data-goto="${esc(r)}">${esc(r)}</button>` : `<span class="chip" style="opacity:.6">${esc(r)} (not on disk)</span>`).join('') || '<span style="color:var(--faint)">nothing found</span>'}</div>`}
          <h3>Loaded by</h3><div class="refs">${by.map((r) => `<button class="chip" data-goto="${r}">${r}</button>`).join('') || '<span style="color:var(--faint)">no string reference</span>'}</div>
          ${isRt ? '' : `<h3>Runtime stub</h3><p style="color:var(--muted)">This file is a stub built with the runtime option of the IBM BASIC Compiler 1.00. It looks for <code>A:BASRUN.EXE</code> and asks for another drive when it can't find it.</p>`}</div>`;
        return;
      }
      if (view === 'strings') return stringsView(stage, name);
    },
    inspector: () => {
      const all = stringsOf(name), counts = {};
      all.forEach((s) => (counts[s.kind] = (counts[s.kind] || 0) + 1));
      const { fwd, back } = refIndex();
      return [
        sec('About', `<p>${isRt ? 'The shared runtime of the <b>IBM Personal Computer BASIC Compiler 1.00</b> (Microsoft, 1982-05-07). It is byte-identical to the copy on the original Disk 2 (see docs/compiler.md).' : `${esc(PROGRAM_ROLE[name] || 'Compiled BASIC module')}. Compiled with the IBM BASIC Compiler 1.00 and linked to the shared runtime BASRUN.EXE.`}</p>`),
        sec('Contents', kv([['Size', `${kb(b.length)} B`], ['Strings', all.length], ...Object.entries(counts).map(([k, n]) => [k, n])])),
        !isRt && sec('Loads', `<div class="refs">${[...(fwd[name]?.keys() || [])].map((r) => F[r] ? `<button class="chip" data-goto="${esc(r)}">${esc(r)}</button>` : `<span class="chip" style="opacity:.6">${esc(r)}</span>`).join('') || '—'}</div>`),
        sec('Loaded by', `<div class="refs">${(back[name] || []).map((r) => `<button class="chip" data-goto="${r.exe}">${r.exe}</button>`).join('') || '<span style="color:var(--faint);font-size:12px">entry point or runtime</span>'}</div>`),
      ].filter(Boolean);
    },
  };
}
let strFilter = { q: '', kind: 'all' };
function stringsView(stage, name) {
  toolbar();
  stage.classList.add('scroll');
  const all = stringsOf(name);
  const kinds = ['all', ...new Set(all.map((s) => s.kind))];
  if (!kinds.includes(strFilter.kind)) strFilter.kind = 'all';
  const tuneIds = new Map(state.assets.filter((a) => a.kind === 'tune' && a.file === name).map((a) => [a.source.offset, a.id]));
  stage.innerHTML = `<div class="filterbar" style="padding-top:2px"><input class="input" id="strQ" placeholder="Filter ${all.length} strings…" value="${esc(strFilter.q)}"/>
    <div class="seg" id="strKinds">${kinds.map((k) => `<button data-k="${k}" aria-pressed="${k === strFilter.kind}">${k}${k === 'all' ? '' : ` · ${all.filter((s) => s.kind === k).length}`}</button>`).join('')}</div></div>
    <div class="table-wrap"><table class="data"><thead><tr><th style="width:80px">Offset</th><th style="width:70px">Kind</th><th>Text</th><th style="width:50px">Len</th></tr></thead><tbody id="strBody"></tbody></table></div>`;
  const body = $('#strBody');
  const draw = () => {
    const q = strFilter.q.toLowerCase();
    const rows = all.filter((s) => (strFilter.kind === 'all' || s.kind === strFilter.kind) && (!q || s.text.toLowerCase().includes(q)));
    body.innerHTML = rows.map((s) => {
      let t = esc(s.text);
      if (q) t = t.replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/&/g, '&amp;'), 'gi'), (m) => `<mark>${m}</mark>`);
      const tid = tuneIds.get(s.offset);
      const fileRef = s.kind === 'file' ? [...(refIndex().fwd[name] || new Map())].find(([, v]) => v.offset === s.offset)?.[0] : null;
      if (fileRef && F[fileRef]) t = `<button class="link" data-goto="${esc(fileRef)}">${t}</button>`;
      return `<tr data-o="${s.offset}"><td class="num">${hex(s.offset)}</td><td><span class="badge ${s.kind}">${s.kind}</span></td><td class="str">${tid ? `<button class="mini-play" data-id="${tid}" title="Play">${state.playing?.id === tid ? STOP_SVG : PLAY_SVG}</button>` : ''}${t}</td><td class="num">${s.len}</td></tr>`;
    }).join('') || `<tr><td colspan="4" style="color:var(--faint);padding:24px;text-align:center">No strings match.</td></tr>`;
  };
  draw();
  $('#strQ').oninput = (e) => { strFilter.q = e.target.value; draw(); };
  $('#strKinds').onclick = (e) => { const k = e.target.closest('button')?.dataset.k; if (!k) return; strFilter.kind = k; stringsView(stage, name); };
  body.onclick = (e) => { const m = e.target.closest('.mini-play'); if (m) { e.stopPropagation(); togglePlay(state.byId.get(m.dataset.id)); } };
  if (state.focusString != null) {
    const tr = body.querySelector(`tr[data-o="${state.focusString}"]`);
    if (tr) { tr.scrollIntoView({ block: 'center' }); tr.classList.add('flash'); }
    state.focusString = null;
  }
}

function graphAsset() {
  return {
    id: 'program-graph', group: 'Programs', title: 'Program graph', sub: 'Which module loads what', icon: 'graph', kind: 'graph',
    views: [['graph', 'Graph']],
    render(stage) {
      toolbar();
      const { fwd } = refIndex();
      const exes = EXES();
      // depth from INCINT along program chain
      const depth = { 'INCINT.EXE': 0 }, q = ['INCINT.EXE'];
      while (q.length) { const e = q.shift(); for (const r of fwd[e]?.keys() || []) if (/\.EXE$/.test(r) && F[r] && depth[r] == null) { depth[r] = depth[e] + 1; q.push(r); } }
      exes.forEach((e) => (depth[e] ??= 1));
      const maxD = Math.max(...Object.values(depth));
      const dataFiles = [...new Set(exes.flatMap((e) => [...(fwd[e]?.keys() || [])]).filter((r) => !/\.EXE$/.test(r)))];
      Object.keys(F).forEach((f) => { if (/\.(PIC|GBL|HEX|VAL|SHP|BLD)$/i.test(f) && !dataFiles.includes(f)) dataFiles.push(f); });
      const colW = 196, nodeW = 164, nodeH = 46, gapY = 18;
      const cols = [...Array(maxD + 1)].map((_, d) => exes.filter((e) => depth[e] === d));
      cols.push(dataFiles.sort());
      const pos = {};
      const Hmax = Math.max(...cols.map((c) => c.length)) * (nodeH + gapY) + 60;
      cols.forEach((c, ci) => { const top = 50 + (Hmax - 50 - c.length * (nodeH + gapY)) / 2; c.forEach((n, i) => (pos[n] = { x: 30 + ci * colW, y: top + i * (nodeH + gapY) })); });
      const W = 60 + cols.length * colW;
      const anyRef = new Set(exes.flatMap((e) => [...(fwd[e]?.keys() || [])]));
      let edges = '';
      for (const e of exes) for (const r of fwd[e]?.keys() || []) {
        if (!pos[r]) continue;
        const a = pos[e], b = pos[r];
        const x1 = a.x + nodeW, y1 = a.y + nodeH / 2, x2 = b.x, y2 = b.y + nodeH / 2;
        const back = x2 <= a.x;
        const d = back ? `M${a.x + nodeW / 2},${a.y + nodeH} C${a.x + nodeW / 2},${a.y + nodeH + 40} ${b.x + nodeW / 2},${b.y + nodeH + 40} ${b.x + nodeW / 2},${b.y + nodeH}`
          : `M${x1},${y1} C${x1 + 50},${y1} ${x2 - 50},${y2} ${x2},${y2}`;
        edges += `<path class="edge ${/\.EXE$/.test(r) ? 'chain' : ''}" data-a="${e}" data-b="${esc(r)}" d="${d}" marker-end="url(#arr)"/>`;
      }
      const titles = cols.map((_, ci) => ci === cols.length - 1 ? 'Data files' : ci === 0 ? 'Entry' : `Chain step ${ci}`);
      const nodes = Object.entries(pos).map(([n, p]) => {
        const isExe = /\.EXE$/.test(n), miss = !F[n];
        const cls = `node ${n === 'INCINT.EXE' ? 'entry' : isExe ? 'prog' : 'data'} ${miss ? 'missing' : ''}`;
        const sub = isExe ? (PROGRAM_ROLE[n] || '').split(':')[0].slice(0, 28) : miss ? 'not on disk' : !anyRef.has(n) ? 'no direct reference' : (state.byId.get(n)?.title || '');
        return `<g class="${cls}" data-goto="${miss ? '' : esc(n)}" data-n="${esc(n)}" transform="translate(${p.x},${p.y})"><rect width="${nodeW}" height="${nodeH}"/><text x="12" y="20">${esc(n)}</text><text class="sub" x="12" y="35">${esc(sub)}</text></g>`;
      }).join('');
      stage.innerHTML = `<div class="graph"><svg style="width:100%;height:auto;max-width:${W * 1.15}px;min-width:900px" viewBox="0 0 ${W} ${Hmax + 50}">
        <defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="#5d6579"/></marker></defs>
        ${titles.map((t, i) => `<text class="col-title" x="${30 + i * colW}" y="30">${t}</text>`).join('')}
        ${edges}${nodes}</svg></div>`;
      stage.querySelectorAll('.node').forEach((g) => {
        g.addEventListener('mouseenter', () => { const n = g.dataset.n; stage.querySelectorAll('.edge').forEach((p) => p.classList.toggle('hot', p.dataset.a === n || p.dataset.b === n)); status(`${n} — ${PROGRAM_ROLE[n] || state.byId.get(n)?.sub || ''}`); });
        g.addEventListener('mouseleave', () => stage.querySelectorAll('.edge.hot').forEach((p) => p.classList.remove('hot')));
      });
    },
    inspector: () => [
      sec('About', '<p>Built from the file names found in each module\'s string constants. Compiled BASIC chains modules with <code>RUN</code>/<code>CHAIN</code> and loads data with <code>BLOAD</code>/<code>OPEN</code>.</p><p>Extension-only strings such as <code>.HEX</code> are linked to every file with that extension, because the base name ("MAP2") is passed between modules at run time.</p>'),
      sec('Legend', '<div class="legend" style="grid-template-columns:1fr"><span><i style="background:#6ee7f0"></i>program chain</span><span><i style="background:#3a4256"></i>data file load</span><span><i style="border:1px dashed #5d6579"></i>referenced, not on disk (saved games)</span></div>'),
    ],
  };
}

function batAsset(name) {
  const t = dosText(F[name].bytes);
  const about = name === 'AUTOEXEC.BAT' ? 'The boot disk\'s start-up file: it asks for the date and time (the game dates its saved games and chronicles), then starts INCINT.EXE.' : 'A launcher script from the 1996 repackaging for DOSBox. It is not part of the 1984 release.';
  return {
    id: name, group: 'Other', title: name, sub: name === 'AUTOEXEC.BAT' ? 'Boot script' : '1996 repackaging launcher', file: name, icon: 'file',
    views: [['text', 'Text'], ['hex', 'Hex']],
    render: (stage) => textView(stage, null, t.text, true),
    inspector: () => [sec('About', `<p>${about}</p>`), sec('File', kv([['Lines', t.text.split('\n').length], ['Size', `${F[name].bytes.length} B`]]))],
  };
}
function pifAsset(name) {
  const p = parsePif(F[name].bytes);
  return {
    id: name, group: 'Other', title: name, sub: 'Windows program info file', file: name, icon: 'file',
    views: [['fields', 'Fields'], ['hex', 'Hex']],
    render: (stage) => textView(stage, [['Title', p.title], ['Program', p.program], ['Start directory', p.dir || '—'], ['Parameters', p.params || '—'], ['Memory min / max', `${p.minMem} / ${p.maxMem} KB`]], null),
    inspector: () => [sec('About', `<p>Added by a later owner to run TRADES.EXE under Windows. The path <code>${esc(p.program)}</code> shows where the files were kept before the 1996 repackaging.</p>`)],
  };
}

// --- shared views
function textView(stage, fields, text, numbered = false) {
  toolbar();
  stage.classList.add('scroll');
  const body = text == null ? '' : numbered
    ? `<pre>${text.split('\n').map((l, i) => `<span style="color:var(--faint);user-select:none">${String(i + 1).padStart(3)}  </span>${esc(l)}`).join('\n')}</pre>`
    : `<pre>${esc(text)}</pre>`;
  stage.innerHTML = `<div class="textview">${fields ? `<dl class="kv" style="margin-bottom:18px">${fields.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}${body}</div>`;
}

function hexView(stage, asset) {
  const fname = asset.file && F[asset.file] ? asset.file : null;
  toolbar(tg(null, h('input', { class: 'input', id: 'hexGo', placeholder: 'Go to offset (e.g. 0x2007)', style: 'min-width:200px', onkeydown: (e) => { if (e.key === 'Enter') { const v = parseInt(e.target.value, e.target.value.startsWith('0x') ? 16 : 10); if (!isNaN(v)) focusHex(v); } } })));
  stage.classList.add('scroll');
  if (!fname) { stage.innerHTML = '<div class="stage-empty">No single file behind this asset.</div>'; return; }
  const b = F[fname].bytes, regions = asset.regions?.() || [];
  const colorAt = new Array(b.length);
  for (const r of regions) for (let i = r.s; i < r.e && i < b.length; i++) colorAt[i] = r.color;
  let out = '';
  for (let o = 0; o < b.length; o += 16) {
    let hx = '', as = '';
    for (let i = o; i < o + 16; i++) {
      if (i >= b.length) { hx += '   '; continue; }
      const v = b[i], c = colorAt[i];
      const style = c ? ` style="color:${c}"` : '';
      hx += `<span data-o="${i}"${style}${!c && v === 0 ? ' class="b0"' : ''}>${v.toString(16).padStart(2, '0').toUpperCase()}</span> `;
      as += `<span data-o="${i}"${style}>${esc(v >= 32 && v < 127 ? String.fromCharCode(v) : v === 0 ? '·' : CP437[v] || '.')}</span>`;
    }
    out += `<div class="row" data-r="${o}"><span class="addr">${o.toString(16).padStart(6, '0').toUpperCase()}</span><span class="bytes">${hx}</span><span class="ascii">${as}</span></div>`;
  }
  const uniq = [...new Map(regions.map((r) => [r.label.replace(/\d+/g, '#'), r])).values()];
  stage.innerHTML = `${uniq.length ? `<div class="hex-legend">${uniq.map((r) => `<span class="chip"><span class="dot" style="background:${r.color}"></span>${esc(r.label.replace(/\d+/g, '#'))}</span>`).join('')}</div>` : ''}<div class="hexdump">${out}</div>`;
  const dump = stage.querySelector('.hexdump');
  dump.addEventListener('mouseover', (e) => {
    const o = e.target.dataset?.o; if (o == null) return;
    const i = +o, reg = regions.find((r) => i >= r.s && i < r.e);
    dump.querySelectorAll('span.hl').forEach((x) => x.classList.remove('hl'));
    dump.querySelectorAll(`span[data-o="${i}"]`).forEach((x) => x.classList.add('hl'));
    const w = i + 1 < b.length ? b[i] | (b[i + 1] << 8) : null;
    status(`${fname} · ${hex(i)} (${i}) · byte ${hex(b[i], 2)} = ${b[i]}${w != null ? ` · u16 ${w}` : ''}${reg ? ` · ${reg.label}` : ''}`);
    cursorCard([['Offset', `${hex(i)} (${i})`], ['Byte', `${hex(b[i], 2)} · ${b[i]} · ${b[i].toString(2).padStart(8, '0')}`], ...(w != null ? [['u16 LE', w]] : []), ...(reg ? [['Region', reg.label]] : [])]);
  });
  if (state.hexFocus != null) { const f = state.hexFocus; state.hexFocus = null; requestAnimationFrame(() => focusHex(f)); }
}
function focusHex(o) {
  const row = document.querySelector(`.hexdump .row[data-r="${o - (o % 16)}"]`); if (!row) return;
  document.querySelectorAll('.hexdump .row.focus, .hexdump span.hl').forEach((x) => x.classList.remove('focus', 'hl'));
  row.classList.add('focus'); row.scrollIntoView({ block: 'center' });
  document.querySelectorAll(`.hexdump span[data-o="${o}"]`).forEach((x) => x.classList.add('hl'));
}

// ---------------------------------------------------------------- inspector helpers
const sec = (title, ...html) => `<section class="insp-sec"><h4>${title}</h4>${html.join('')}</section>`;
const kv = (rows) => `<dl class="insp-kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
const cursorSec = () => sec('Cursor', '<div class="cursor-card" id="cursorCard"><div class="empty">Hover the image to inspect pixels and bytes.</div></div>');
function legendSec(map) {
  const idx = palIdx();
  return sec('Colours', `<div class="legend" style="grid-template-columns:1fr">${idx.map((ci, i) => `<span><i style="background:${CGA16[ci]}"></i><b class="mono">${i}</b> ${CGA16_NAMES[ci]}${map ? ` <span style="color:var(--faint);margin-left:auto">${PIXEL_ROLE[i]}</span>` : ''}</span>`).join('')}</div>`,
    map ? `<p style="margin-top:10px;font-size:11.5px;color:var(--faint)"><span class="conf inferred">inferred</span> The colour roles come from INCINT's palette menu ("sea / plains / mountains") and from matching the art against MAP2.VAL.</p>` : '');
}
function fileSec(asset) {
  if (!asset.file || !F[asset.file]) return '';
  const f = F[asset.file], back = refIndex().back[asset.file] || [];
  return sec('File', kv([['Name', esc(f.name)], ['Size', `${kb(f.bytes.length)} B`], ['Records', `${(f.bytes.length / 128).toFixed(f.bytes.length % 128 ? 2 : 0)} × 128`]]),
    `<div class="hash" title="Click to copy SHA-256" data-copy="${f.sha || ''}">${f.sha ? 'SHA-256 ' + f.sha : 'hashing…'}</div>`,
    back.length && !/\.EXE$/.test(f.name) ? `<div style="margin-top:10px"><div style="color:var(--faint);font-size:11.5px;margin-bottom:6px">Loaded by</div><div class="refs">${back.map((r) => `<button class="chip" data-goto="${r.exe}" data-string="${r.s.offset}">${r.exe} · "${esc(r.s.text)}"</button>`).join('')}</div></div>` : '');
}
function renderInspector(preserve = false) {
  const a = state.current; if (!a) return;
  const parts = a.inspector?.() || [];
  const i = parts.findIndex((p) => p.includes('<h4>About'));
  parts.splice(i + 1, 0, fileSec(a));
  const card = preserve ? $('#cursorCard')?.innerHTML : null;
  const top = $('#inspector').scrollTop;
  $('#inspector').innerHTML = parts.join('');
  if (card && $('#cursorCard')) $('#cursorCard').innerHTML = card;
  if (preserve) $('#inspector').scrollTop = top;
}

// ---------------------------------------------------------------- sidebar & navigation
function renderSidebar() {
  const sb = $('#sidebar'); sb.innerHTML = '';
  for (const g of GROUPS) {
    const items = state.assets.filter((a) => a.group === g);
    if (!items.length) continue;
    const head = h('div', { class: 'group-head' }, h('span', {}, g),
      g === 'Music' ? h('button', { onclick: () => { state.jukebox = true; select(items[0].id); togglePlay(items[0]); toast('Playing all tunes'); } }, '▶ Play all') : h('span', { class: 'count' }, items.length));
    const group = h('div', { class: 'group' }, head);
    for (const a of items) {
      const th = h('span', { class: 'thumb' });
      if (a.thumb) th.dataset.thumb = '1'; else th.innerHTML = ICON[a.icon] || ICON.file;
      group.append(h('button', { class: 'item', 'data-id': a.id, 'aria-current': 'false', onclick: () => select(a.id), title: a.sub },
        th, h('span', { class: 'item-text' }, h('span', { class: 'item-title' }, a.title), h('span', { class: 'item-sub' }, a.sub)),
        h('span', { class: 'item-meta' }, a.file && F[a.file] ? fmtSize(F[a.file].bytes.length) : '')));
    }
    sb.append(group);
  }
  renderSidebarThumbs();
}
const fmtSize = (n) => (n >= 1024 ? (n / 1024).toFixed(1) + 'K' : n + 'B');
function renderSidebarThumbs() {
  document.querySelectorAll('.item').forEach((el) => {
    const a = state.byId.get(el.dataset.id), th = el.querySelector('.thumb');
    if (!a?.thumb) return;
    th.innerHTML = ''; th.append(a.thumb());
  });
}
function select(id, view) {
  const a = state.byId.get(id); if (!a) return;
  if (state.jukebox && a.kind !== 'tune') state.jukebox = false;
  const changed = state.current !== a;
  state.current = a;
  state.view = view && a.views.some(([v]) => v === view) ? view : changed ? a.views[0][0] : state.view;
  if (!a.views.some(([v]) => v === state.view)) state.view = a.views[0][0];
  document.querySelectorAll('.item').forEach((el) => {
    const on = el.dataset.id === id; el.setAttribute('aria-current', String(on));
    if (on && changed) el.scrollIntoView({ block: 'nearest' });
  });
  $('#crumbs').innerHTML = `<h1>${esc(a.title)}</h1><span class="file">${esc(a.file || '')}</span>`;
  $('#tabs').innerHTML = '';
  $('#tabs').append(...a.views.map(([v, label]) => h('button', { class: 'tab', role: 'tab', 'aria-selected': String(v === state.view), onclick: () => select(id, v) }, label)));
  history.replaceState(null, '', `#${encodeURIComponent(id)}/${state.view}`);
  renderView(a, state.view);
  renderInspector();
  markPlaying();
}
function renderView(a, view, { keep } = {}) {
  const stage = $('#stage');
  let saved = null;
  if (keep && state.vp) saved = { s: state.vp.scale };
  state.vp?.destroy?.(); state.vp = null;
  stage.className = 'stage'; stage.innerHTML = '';
  hoverCell = null;
  const scrollTop = keep ? stage.scrollTop : 0;
  if (view === 'hex') hexView(stage, a);
  else a.render(stage, view);
  if (keep) stage.scrollTop = scrollTop;
  if (!state.vp) status(`${a.title}${a.file ? ' · ' + a.file : ''}`);
  if (keep) renderInspector(true);
}
function step(d) {
  const i = state.assets.indexOf(state.current);
  const n = state.assets[(i + d + state.assets.length) % state.assets.length];
  select(n.id);
}
function stepView(d) {
  const vs = state.current.views.map(([v]) => v), i = vs.indexOf(state.view);
  select(state.current.id, vs[(i + d + vs.length) % vs.length]);
}

function exportPng() {
  const a = state.current; if (!a?.exportCanvas) return toast('Nothing to export in this view');
  const src = a.exportCanvas(), k = 4, ay = state.aspect ? 1.2 : 1;
  const c = h('canvas', { width: src.width * k, height: Math.round(src.height * k * ay) });
  const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false; ctx.drawImage(src, 0, 0, c.width, c.height);
  c.toBlob((blob) => {
    const link = h('a', { href: URL.createObjectURL(blob), download: `${(a.file || a.id).replace(/[^\w.-]+/g, '_')}${state.aspect ? '_4x3' : ''}.png` });
    link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    toast(`Exported ${c.width}×${c.height} PNG`);
  });
}

// ---------------------------------------------------------------- command palette
let palItems = [], palSel = 0;
function searchIndex() {
  const items = state.assets.map((a) => ({ icon: a.icon, title: a.title, sub: `${a.group} · ${a.file || a.sub}`, key: a.group, go: () => select(a.id), hay: `${a.title} ${a.file || ''} ${a.sub} ${a.group}`.toLowerCase() }));
  for (const exe of [...EXES(), 'BASRUN.EXE'].filter((n) => F[n]))
    for (const s of stringsOf(exe)) items.push({ icon: s.kind === 'play' ? 'music' : 'str', title: s.text, sub: `${exe} · ${hex(s.offset)} · ${s.kind}`, key: 'string', go: () => { state.focusString = s.offset; select(exe, 'strings'); }, hay: s.text.toLowerCase() });
  if (F['MAP2.VAL']) tactical().val.names.forEach((n, i) => items.push({ icon: 'data', title: n, sub: `MAP2.VAL · name ${String.fromCharCode(65 + i)} · line ${i + 3}`, key: 'name', go: () => select('MAP2.VAL', 'table'), hay: n.toLowerCase() }));
  return items;
}
let _idx;
function openPalette() {
  _idx ||= searchIndex();
  $('#palette').hidden = false; const inp = $('#paletteInput'); inp.value = ''; inp.focus(); filterPalette('');
}
function closePalette() { $('#palette').hidden = true; }
function filterPalette(q) {
  q = q.trim().toLowerCase();
  const score = (hay) => {
    if (!q) return 1;
    const i = hay.indexOf(q); if (i >= 0) return 100 - Math.min(i, 50) + (i === 0 ? 50 : 0);
    let p = 0; for (const ch of q) { p = hay.indexOf(ch, p); if (p < 0) return 0; p++; } return 10;
  };
  palItems = _idx.map((it) => ({ it, s: score(it.hay) })).filter((x) => x.s > 0 && (q || x.it.key !== 'string')).sort((a, b) => b.s - a.s).slice(0, 60).map((x) => x.it);
  palSel = 0; drawPalette();
}
function drawPalette() {
  const ul = $('#paletteList');
  ul.innerHTML = palItems.length ? palItems.map((it, i) => `<li role="option" data-i="${i}" aria-selected="${i === palSel}"><span class="pi">${ICON[it.icon] || ICON.file}</span><span class="pt"><b>${esc(it.title)}</b><small>${esc(it.sub)}</small></span><span class="pk">${esc(it.key)}</span></li>`).join('') : '<div class="palette-empty">No matches</div>';
  ul.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
}
function choosePalette(i) { const it = palItems[i]; if (!it) return; closePalette(); it.go(); }

// ---------------------------------------------------------------- global wiring
function applyChrome() {
  const app = $('#app');
  app.classList.toggle('crt', state.crt);
  app.classList.toggle('no-inspector', !state.inspector);
  $('#toggleCrt').setAttribute('aria-pressed', String(state.crt));
  $('#toggleAspect').setAttribute('aria-pressed', String(state.aspect));
  $('#toggleInspector').setAttribute('aria-pressed', String(state.inspector));
}
function toggle(k) { state[k] = !state[k]; store.set(k, state[k]); applyChrome(); if (k === 'aspect') state.vp?.fit(); if (k === 'inspector') setTimeout(() => state.vp?.fit(), 0); }

function wire() {
  $('#openPalette').onclick = openPalette;
  $('#openHelp').onclick = () => ($('#help').hidden = false);
  $('#toggleCrt').onclick = () => toggle('crt');
  $('#toggleAspect').onclick = () => toggle('aspect');
  $('#toggleInspector').onclick = () => toggle('inspector');
  const vol = $('#volume');
  const setV = () => { vol.style.setProperty('--v', vol.value * 100 + '%'); store.set('vol', +vol.value); if (state.audioReady) setVolume(+vol.value); };
  vol.value = store.get('vol', 0.5); vol.style.setProperty('--v', vol.value * 100 + '%');
  vol.oninput = () => { state.audioReady = true; setV(); };
  document.addEventListener('pointerdown', () => { if (!state.audioReady) { state.audioReady = true; setVolume(+vol.value); } }, { once: true });
  for (const ov of ['#palette', '#help']) $(ov).addEventListener('mousedown', (e) => { if (e.target === e.currentTarget) e.currentTarget.hidden = true; });
  $('#paletteInput').oninput = (e) => filterPalette(e.target.value);
  $('#paletteList').onclick = (e) => { const li = e.target.closest('li'); if (li) choosePalette(+li.dataset.i); };
  $('#paletteList').onmousemove = (e) => { const li = e.target.closest('li'); if (li && +li.dataset.i !== palSel) { palSel = +li.dataset.i; drawPalette(); } };

  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-goto]');
    if (g && g.dataset.goto) { e.preventDefault(); if (g.dataset.string) state.focusString = +g.dataset.string; select(g.dataset.goto, g.dataset.string ? 'strings' : undefined); return; }
    const c = e.target.closest('[data-copy]');
    if (c && c.dataset.copy) { navigator.clipboard?.writeText(c.dataset.copy); toast('SHA-256 copied'); }
  });

  document.addEventListener('keydown', (e) => {
    const pal = !$('#palette').hidden, help = !$('#help').hidden;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); pal ? closePalette() : openPalette(); return; }
    if (pal) {
      if (e.key === 'Escape') closePalette();
      else if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palItems.length - 1, palSel + 1); drawPalette(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(0, palSel - 1); drawPalette(); }
      else if (e.key === 'Enter') choosePalette(palSel);
      return;
    }
    if (help) { if (e.key === 'Escape' || e.key === '?') $('#help').hidden = true; return; }
    if (e.target.matches('input, textarea')) { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    const map = {
      ArrowDown: () => step(1), j: () => step(1), ArrowUp: () => step(-1), k: () => step(-1),
      ArrowRight: () => stepView(1), ArrowLeft: () => stepView(-1),
      '/': () => openPalette(), '?': () => ($('#help').hidden = false),
      ' ': () => { if (state.current?.kind === 'tune') togglePlay(state.current); else if (state.playing) { state.jukebox = false; stopPlay(); } },
      '+': () => state.vp?.zoom(1.25), '=': () => state.vp?.zoom(1.25), '-': () => state.vp?.zoom(0.8), '0': () => state.vp?.fit(),
      c: () => toggle('crt'), a: () => toggle('aspect'), i: () => toggle('inspector'), e: exportPng,
      g: () => toggleOverlay('grid'), t: () => toggleOverlay('terrain'), l: () => toggleOverlay('cities'),
      b: () => setPal({ bg: (state.pal.bg + 1) % 16 }),
      h: () => {
        const lo = state.lastOffset; if (lo == null) return toast('Hover a pixel first');
        if (typeof lo === 'object') { state.hexFocus = lo.off; select(lo.file, 'hex'); } else { state.hexFocus = lo; select(state.current.id, 'hex'); }
      },
    };
    if ('1234'.includes(k) && k.length === 1) { const x = PRESETS[+k - 1]; setPal({ pal: x.pal, bright: x.bright, bg: x.bg }); e.preventDefault(); return; }
    if (k === 'Escape' && state.jukebox) { state.jukebox = false; stopPlay(); return; }
    const fn = map[k] || map[k.toLowerCase?.()];
    if (fn) { e.preventDefault(); fn(); }
  });
  window.addEventListener('hashchange', fromHash);
}
function fromHash() {
  const [id, view] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (id && state.byId.has(id)) { select(id, view); return true; }
  return false;
}

// ---------------------------------------------------------------- boot
(async function boot() {
  applyChrome();
  wire();
  await load();
  buildAssets();
  const bt = $('#brandTitle'); bt.textContent = ''; bt.append(fontCanvas('INCUNABULA', '#55FFFF', 2));
  bt.querySelector('canvas').style.height = '10px';
  renderSidebar();
  $('#app').removeAttribute('data-loading');
  if (!fromHash()) select('INCU.PIC');
  status(`${Object.keys(F).length} files · ${state.assets.length} assets · ${state.assets.filter((a) => a.kind === 'tune').length} tunes`);
})();
