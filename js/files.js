"use strict";
//=====================================================================================
//  File loading + parsers (original Incunabula data files; nothing pre-extracted)
//=====================================================================================
const u16 = (b,o)=> b[o] | (b[o+1]<<8);
function dosText(bytes){ let end=bytes.indexOf(0x1a); if(end<0) end=bytes.length; let s='';
  for(let i=0;i<end;i++) s+=String.fromCharCode(bytes[i]); return s.replace(/\r\n/g,'\n'); }
function parseBsave(bytes){ if(bytes[0]!==0xfd) return null; const len=u16(bytes,5);
  return { len, data: bytes.subarray(7, 7+len) }; }
function decodeCga(fb){ const out=new Uint8Array(320*200);
  for(let y=0;y<200;y++){ const base=(y&1)*0x2000+(y>>1)*80;
    for(let x=0;x<320;x++){ const b=fb[base+(x>>2)]??0; out[y*320+x]=(b>>(6-2*(x&3)))&3; } } return out; }
function parseGet(bytes,o=0){ const wbits=u16(bytes,o), h=u16(bytes,o+2); const w=wbits>>1, rb=(wbits+7)>>3;
  const px=new Uint8Array(w*h);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){ const b=bytes[o+4+y*rb+(x>>2)]; px[y*w+x]=(b>>(6-2*(x&3)))&3; }
  return { w,h,px }; }
const HEX_STRIDE = 2176;
function parseHexQuadrant(bytes){ const w=320,h=144,px=new Uint8Array(w*h);
  for(let k=0; k*HEX_STRIDE+4 < bytes.length; k++){ if(u16(bytes,k*HEX_STRIDE)!==320) break;
    const g=parseGet(bytes,k*HEX_STRIDE); const ox=(k%2)*160, oy=(k>>1)*48;
    for(let y=0;y<g.h;y++) px.set(g.px.subarray(y*g.w,(y+1)*g.w),(oy+y)*w+ox); }
  return { w,h,px }; }
function parseShp(bytes){ const text=dosText(bytes); const ints=text.trim().split(/\s+/).map(Number);
  const buf=new Uint8Array(ints.length*2); ints.forEach((v,i)=>{buf[i*2]=v&255;buf[i*2+1]=(v>>8)&255;});
  return parseGet(buf,0); }
function parseVal(bytes){ const lines=dosText(bytes).split('\n'); const nums=l=>l.trim().split(/\s+/).map(Number);
  const name=lines[0].trim(); const header=nums(lines[1]); const [cols,rows]=header.length===2?header:[20,12];
  const names=lines.slice(2,28).map(l=>l.trim());
  const cities=lines.slice(28,38).map(l=>{const[c,r]=nums(l); return {col:c,row:r};});
  const cells=lines.slice(38,38+cols*rows).map(l=>{const[t,v]=nums(l); return {terrain:t,value:v};});
  return { name,cols,rows,names,cities,cells }; }

const GAMEFILES = ['MAP2.VAL','MAP2.GBL','MAP21.HEX','MAP22.HEX','MAP23.HEX','MAP24.HEX','HEXGRID1.SHP','INCU.PIC','WINNER.BLD'];
const G = {}; // parsed game data

async function loadFiles(){
  const raw = {};
  for (const f of GAMEFILES){
    const resp = await fetch('game/'+f);
    if (!resp.ok) throw new Error('fetch '+f+' -> '+resp.status);
    raw[f] = new Uint8Array(await resp.arrayBuffer());
  }
  G.val = parseVal(raw['MAP2.VAL']);
  G.gbl = decodeCga(parseBsave(raw['MAP2.GBL']).data);      // 320x200 indexed (global map)
  G.incu = decodeCga(parseBsave(raw['INCU.PIC']).data);     // title screen
  G.winner = parseBsave(raw['WINNER.BLD']).data;            // 40x25 char/attr text page
  G.hexgrid = parseShp(raw['HEXGRID1.SHP']);                // 160x48 grid tile sprite
  // assemble 640x288 tactical terrain from the four quadrants (NW,NE,SW,SE)
  const q = { NW:parseHexQuadrant(raw['MAP21.HEX']), NE:parseHexQuadrant(raw['MAP22.HEX']),
              SW:parseHexQuadrant(raw['MAP23.HEX']), SE:parseHexQuadrant(raw['MAP24.HEX']) };
  const W=640,H=288, big=new Uint8Array(W*H);
  const place=(src,ox,oy)=>{ for(let y=0;y<144;y++) big.set(src.px.subarray(y*320,(y+1)*320),(oy+y)*W+ox); };
  place(q.NW,0,0); place(q.NE,320,0); place(q.SW,0,144); place(q.SE,320,144);
  G.tactical = { w:W, h:H, px:big };
}
