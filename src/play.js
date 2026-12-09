// IBM/Microsoft BASIC PLAY-statement interpreter, voiced as a PC speaker square wave.
// Octave 3 starts at middle C (BASIC manual), so O3 A = 440 Hz.

const SEMI = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** Parse a PLAY string into timed events. Each event keeps its source span for highlighting. */
export function parsePlay(src, init = {}) {
  const st = { o: 4, l: 4, t: 120, art: 7 / 8, ...init };
  st.o = init.o ?? 4;
  const s = src.toLowerCase();
  const events = [], warnings = [];
  let i = 0, time = 0;
  const num = () => { const m = /^\d+/.exec(s.slice(i)); if (!m) return null; i += m[0].length; return +m[0]; };
  const dots = () => { let d = 0; while (s[i] === '.') { d++; i++; } return d; };
  const dur = (len, d) => { let x = (4 / len) * (60 / st.t); let add = x; for (let k = 0; k < d; k++) { add /= 2; x += add; } return x; };
  while (i < s.length) {
    const start = i, ch = s[i++];
    if (ch === ' ' || ch === ';') continue;
    if (ch in SEMI) {
      let semi = SEMI[ch];
      if (s[i] === '#' || s[i] === '+') { semi++; i++; } else if (s[i] === '-') { semi--; i++; }
      const n = num(); const d = dots();
      const len = n || st.l, D = dur(len, d);
      const oct = st.o + Math.floor(semi / 12), sm = ((semi % 12) + 12) % 12;
      const freq = 440 * 2 ** (oct - 3 + (sm - 9) / 12);
      events.push({ type: 'note', t: time, d: D, on: D * st.art, freq, midi: 12 * (oct + 1) + sm + 12, name: ch.toUpperCase() + (semi !== SEMI[ch] ? (semi > SEMI[ch] ? '#' : '♭') : '') + (oct), span: [start, i] });
      time += D;
    } else if (ch === 'n') {
      const n = num() ?? 0; const d = dots(); const D = dur(st.l, d);
      if (n > 0) {
        const oct = Math.floor((n - 1) / 12), sm = (n - 1) % 12;
        events.push({ type: 'note', t: time, d: D, on: D * st.art, freq: 440 * 2 ** (oct - 3 + (sm - 9) / 12), midi: 12 * (oct + 2) + sm, name: 'N' + n, span: [start, i] });
      } else events.push({ type: 'rest', t: time, d: D, span: [start, i] });
      time += D;
    } else if (ch === 'p') {
      const n = num() || st.l; const d = dots(); const D = dur(n, d);
      events.push({ type: 'rest', t: time, d: D, span: [start, i] }); time += D;
    } else if (ch === 'o') {
      if (s[i] === '=') { i++; warnings.push('O= takes its value from a variable at run time (VARPTR$); the default octave is kept'); while (i < s.length && /[a-z0-9%!#$]/.test(s[i])) i++; if (s[i] === ';') i++; continue; }
      const n = num(); if (n != null) st.o = Math.min(6, n);
    } else if (ch === '>') st.o = Math.min(6, st.o + 1);
    else if (ch === '<') st.o = Math.max(0, st.o - 1);
    else if (ch === 'l') st.l = num() || st.l;
    else if (ch === 't') st.t = Math.max(32, Math.min(255, num() || st.t));
    else if (ch === 'm') {
      const m = s[i++];
      if (m === 'n') st.art = 7 / 8; else if (m === 'l') st.art = 1; else if (m === 's') st.art = 3 / 4;
      // MF / MB: foreground / background, no audible difference.
    } else warnings.push(`Unknown command '${ch}' at ${start}`);
  }
  return { events, duration: time, warnings, final: { ...st } };
}

let ctx = null, master = null;
export function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain(); master.gain.value = 0.12;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
    master.connect(lp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return { ctx, master };
}
export function setVolume(v) { audio().master.gain.value = v * 0.25; }

/** Play events; returns a handle with stop() and a promise resolving when done. */
export function playEvents(events, duration, { onNote } = {}) {
  const { ctx, master } = audio();
  const t0 = ctx.currentTime + 0.05;
  const nodes = [];
  for (const e of events) {
    if (e.type !== 'note') continue;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = e.freq;
    g.gain.setValueAtTime(0, t0 + e.t);
    g.gain.linearRampToValueAtTime(1, t0 + e.t + 0.003);
    g.gain.setValueAtTime(1, t0 + e.t + Math.max(0.004, e.on - 0.004));
    g.gain.linearRampToValueAtTime(0, t0 + e.t + e.on);
    o.connect(g).connect(master);
    o.start(t0 + e.t); o.stop(t0 + e.t + e.on + 0.01);
    nodes.push(o);
  }
  let raf, stopped = false, resolve;
  const done = new Promise((r) => (resolve = r));
  const tick = () => {
    if (stopped) return;
    const now = ctx.currentTime - t0;
    const cur = events.find((e) => now >= e.t && now < e.t + e.d);
    onNote?.(cur, now);
    if (now >= duration) { onNote?.(null, duration); resolve(); return; }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return {
    done,
    stop() { stopped = true; cancelAnimationFrame(raf); nodes.forEach((n) => { try { n.stop(); } catch {} }); onNote?.(null, 0); resolve(); },
  };
}
