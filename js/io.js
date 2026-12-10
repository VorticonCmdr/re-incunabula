"use strict";
//=====================================================================================
//  Shared BASIC-like I/O helpers bound to the Display
//=====================================================================================
const d = Display;
function CLS(){ d.cls(); }
function LOCATE(r,c){ d.locate(r,c); }
function COLOR(a,b,c){ d.color(a,b,c); }
function SCREEN(m){ d.screen(m); }
function WIDTH(w){ d.width(w); }
function W(s){ d.writeStr(String(s)); }             // print fragment, no newline
function NL(){ d.newline(); }
function TAB(n){ d.tab(n); }
function NUM(n){ d.writeStr((n<0?'-':' ')+Math.abs(n)+' '); } // BASIC numeric field in PRINT with ;
function PR(...parts){ for(const p of parts){ if (typeof p==='number') NUM(p); else W(p); } }
function PRN(...parts){ PR(...parts); NL(); }         // print + newline
function SPACE(n){ return ' '.repeat(Math.max(0,n)); }
function STRING(n,code){ return String.fromCharCode(code).repeat(Math.max(0,n)); }
function printUsing(fmt, vals){
  let vi=0, i=0, out='';
  while(i<fmt.length){
    if(fmt[i]==='#'){ let wid=0; while(fmt[i]==='#'){wid++;i++;} // also allow a trailing fractional group (unused)
      let v=vals[vi++]; v = (v<0?-Math.round(-v):Math.round(v));
      let s=String(v); if(s.length<wid) s=' '.repeat(wid-s.length)+s;
      out+=s; }
    else { out+=fmt[i]; i++; }
  }
  d.writeStr(out);
}
async function K(){ const k = await Input.getKey(); return k; }       // INPUT$(1)
function INKEY(){ return Input.inkey(); }
function FLUSH(){ Input.flush(); }
async function INPUT_LINE(){ // BASIC INPUT (single string), echoes, Enter ends
  let s='';
  for(;;){ const k=await K();
    if(k==='\r') { return s; }
    if(k==='\b'){ if(s.length){ s=s.slice(0,-1); const p=d.pos(); d.locate(p.r,p.c-1); d.putChar(32); d.locate(p.r,p.c-1);} continue; }
    if(k.length===1 && k>=' '){ s+=k; d.writeStr(k); } }
}
async function SOUND(f,dur){ await Sound.sound(f,dur); }
async function PLAY(s){ await Sound.play(s); }
async function BEEP(){ await Sound.sound(32000,12); }
// BLOAD a CGA/text page into the graphics or text surface
function BLOAD_GBL(){ d.blitIndexed(G.gbl,320,200); }
function BLOAD_INCU(){ d.blitIndexed(G.incu,320,200); }

//=====================================================================================
//  Program registry + driver
//=====================================================================================
const PROG = {}; // name -> async fn returning next program name (or null)

async function waitAny(){ FLUSH(); return await K(); }

//=====================================================================================
//  Save / restore (original used disk drive B:; here we use localStorage)
//=====================================================================================
const SAVE_KEY = n => 'incunabula_save_' + n;
function listSaves(){ const out=[]; for(let i=0;i<=9;i++){ if(localStorage.getItem(SAVE_KEY(i))!=null) out.push(i); } return out; }
function saveGame(n){ localStorage.setItem(SAVE_KEY(n), JSON.stringify(S)); }
function restoreGame(n){ const j=localStorage.getItem(SAVE_KEY(n)); if(j==null) return false;
  S = JSON.parse(j); return true; }
