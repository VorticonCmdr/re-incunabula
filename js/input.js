"use strict";
//=====================================================================================
//  Keyboard input
//=====================================================================================
const Input = (() => {
  const buf = [];
  let waiter = null;
  function push(ch){ buf.push(ch); if (waiter){ const w=waiter; waiter=null; w(buf.shift()); } }
  window.addEventListener('keydown', e => {
    // ignore when typing in form controls
    if (e.target && /^(SELECT|INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    let ch = null;
    const k = e.key;
    if (k === 'Enter') ch = '\r';
    else if (k === 'Backspace') ch = '\b';
    else if (k === 'Escape') ch = 'Q';
    else if (k === 'Insert') ch = '0';
    else if (k === 'Delete') ch = '.';
    else if (k === 'ArrowUp') ch = '8';
    else if (k === 'ArrowDown') ch = '2';
    else if (k === 'ArrowLeft') ch = '4';
    else if (k === 'ArrowRight') ch = '6';
    else if (k.length === 1) ch = k;
    if (ch !== null){ e.preventDefault(); push(ch); }
  });
  function inkey(){ return buf.length ? buf.shift() : ''; }
  function flush(){ buf.length = 0; }
  function getKey(){ return new Promise(res => { if (buf.length) res(buf.shift()); else waiter = res; }); }
  return { inkey, flush, getKey, push };
})();
