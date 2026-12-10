"use strict";
//=====================================================================================
//  Display: a 320x200 CGA surface that serves both SCREEN 1 (graphics, 40-col text)
//  and SCREEN 0 (text, 40/80 col with attributes). Scaled to the visible canvas.
//=====================================================================================
const Display = (() => {
  const cv = document.getElementById('screen');
  const cx = cv.getContext('2d');
  let scale = 3;
  // graphics surface (indexed 0..3) — only colours 1..3 are palette; 0 is background
  let gbuf = new Uint8Array(320 * 200);
  // text grid
  let tw = 40, th = 25;
  let tgrid = new Uint16Array(80 * 25); // packed (char | attr<<8)
  // state
  let mode = 0;                 // 0 text, 1 graphics
  let cr = 1, cc = 1;           // cursor (1-based)
  let fg = 7, bg = 0, border = 0;
  let gbg = 0, gpal = 0;        // graphics background colour index, palette 0/1
  let blink = true;
  // RGBA backbuffer
  let img = cx.createImageData(320, 200);

  function setScale(s){ scale = s; cv.width = tw===80 && mode===0 ? 640*1 : 320; relayout(); }
  function relayout(){
    const W = (mode===0 && tw===80) ? 640 : 320;
    cv.width = W; cv.height = 200;
    cv.style.width = (W*scale)+'px'; cv.style.height = (200*scale)+'px';
    img = cx.createImageData(W, 200);
  }
  function palIndexRGB(i){ return CGA16[i & 15]; }
  function gfxColor(c){ // map SCREEN 1 palette index 0..3 to a real CGA colour
    if (c === 0) return gbg & 15;
    const base = gpal ? [0,3,5,7] : [0,2,4,6];
    return base[c] + 0; // intensity handled by palette choice in this port
  }

  function screen(m){
    if (m !== mode){ mode = m; cr = 1; cc = 1;
      if (m === 1){ tw = 40; gbuf.fill(0); } else { tw = 40; tgrid.fill(0x0720); }
      relayout();
    }
  }
  function width(w){ tw = w; if (mode===0){ tgrid.fill((bg<<12)|(fg<<8)|0x20); } cr=1; cc=1; relayout(); }
  function color(a,b,c){
    if (mode === 1){ if (a!=null) gbg = a & 15; if (b!=null) gpal = b & 1; }
    else { if (a!=null) fg = a & 31; if (b!=null) bg = b & 15; if (c!=null) border = c & 15; }
  }
  function cls(){
    if (mode === 1) gbuf.fill(0);
    else tgrid.fill(((bg&15)<<12)|((fg&15)<<8)|0x20);
    cr = 1; cc = 1;
  }
  function locate(r,c){ if (r!=null) cr = r; if (c!=null) cc = c; }
  function scrollText(){
    // scroll text grid up one row
    for (let r=1;r<th;r++) for (let c=0;c<tw;c++) tgrid[(r-1)*80+c]=tgrid[r*80+c];
    const blankcell = ((bg&15)<<12)|((fg&15)<<8)|0x20;
    for (let c=0;c<tw;c++) tgrid[(th-1)*80+c]=blankcell;
  }
  function putChar(ch){
    if (mode === 1){
      // draw 8x8 glyph into gbuf: cell background -> colour 0, glyph -> colour 3
      const x0 = (cc-1)*8, y0 = (cr-1)*8;
      for (let y=0;y<8;y++){ const bits = FONT8[(ch&255)*8+y];
        for (let x=0;x<8;x++){ const px = x0+x, py=y0+y; if (px<320&&py<200)
          gbuf[py*320+px] = (bits & (0x80>>x)) ? 3 : 0; } }
    } else {
      if (cr>=1&&cr<=th&&cc>=1&&cc<=tw)
        tgrid[(cr-1)*80+(cc-1)] = ((bg&15)<<12)|((fg&15)<<8)|(ch&255);
    }
    cc++;
    if (cc > tw){ cc = 1; cr++; if (cr>th){ if(mode===0) scrollText(); cr = th; } }
  }
  function writeStr(s){ for (let i=0;i<s.length;i++) putChar(s.charCodeAt(i)); }
  function newline(){ cc = 1; cr++; if (cr>th){ if(mode===0) scrollText(); cr = th; } }
  function tab(n){ if (cc > n){ newline(); } while (cc < n) putChar(32); }

  // ---- graphics primitives ----
  function pset(x,y,c){ if (x>=0&&x<320&&y>=0&&y<200) gbuf[y*320+x]=c&3; }
  function hline(x1,x2,y,c){ if(x1>x2){const t=x1;x1=x2;x2=t;} for(let x=x1;x<=x2;x++) pset(x,y,c); }
  function lineBox(x1,y1,x2,y2,c,fill){
    if (fill){ if(y1>y2){const t=y1;y1=y2;y2=t;} for(let y=y1;y<=y2;y++) hline(x1,x2,y,c); return; }
    // Bresenham
    let dx=Math.abs(x2-x1), dy=Math.abs(y2-y1), sx=x1<x2?1:-1, sy=y1<y2?1:-1, err=dx-dy;
    for(;;){ pset(x1,y1,c); if(x1===x2&&y1===y2) break; const e2=2*err; if(e2>-dy){err-=dy;x1+=sx;} if(e2<dx){err+=dx;y1+=sy;} }
  }
  function paint(x,y,c,bord){ // flood fill up to border colour
    const target = gbuf[y*320+x]; if (c===bord) return;
    const st=[[x,y]];
    while(st.length){ const [px,py]=st.pop(); if(px<0||px>=320||py<0||py>=200) continue;
      const v=gbuf[py*320+px]; if(v===bord||v===c) continue;
      gbuf[py*320+px]=c; st.push([px+1,py],[px-1,py],[px,py+1],[px,py-1]); }
  }
  // GET region -> {w,h,px}
  function get(x1,y1,x2,y2){ if(x1>x2){const t=x1;x1=x2;x2=t;} if(y1>y2){const t=y1;y1=y2;y2=t;}
    const w=x2-x1+1,h=y2-y1+1,px=new Uint8Array(w*h);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){ const sx=x1+x,sy=y1+y; px[y*w+x]=(sx>=0&&sx<320&&sy>=0&&sy<200)?gbuf[sy*320+sx]:0; }
    return {w,h,px}; }
  // PUT sprite at (x,y) with action
  function put(x,y,spr,action){ const {w,h,px}=spr;
    for(let yy=0;yy<h;yy++) for(let xx=0;xx<w;xx++){ const dx=x+xx,dy=y+yy; if(dx<0||dx>=320||dy<0||dy>=200) continue;
      const s=px[yy*w+xx]; const i=dy*320+dx; const d=gbuf[i]; let r;
      switch(action){
        case 'PSET': r=s; break;
        case 'PRESET': r=3-s; break;
        case 'OR': r=d|s; break;
        case 'AND': r=d&s; break;
        default: r=d^s; break; // XOR
      }
      gbuf[i]=r&3; } }
  // blit an arbitrary indexed image (full 320x200 bload) directly
  function blitIndexed(src, w, h){ for(let i=0;i<Math.min(src.length,gbuf.length);i++) gbuf[i]=src[i]&3; }

  // ---- render to canvas ----
  function render(){
    const W = (mode===0 && tw===80) ? 640 : 320;
    if (img.width !== W) img = cx.createImageData(W, 200);
    const d = img.data;
    if (mode === 1){
      for (let i=0;i<320*200;i++){ const rgb = palIndexRGB(gfxColor(gbuf[i])); const o=i*4;
        d[o]=rgb[0]; d[o+1]=rgb[1]; d[o+2]=rgb[2]; d[o+3]=255; }
    } else {
      for (let r=0;r<th;r++) for(let c=0;c<tw;c++){
        const cell=tgrid[r*80+c]; const ch=cell&255; let at=(cell>>8)&255;
        let f=at&15, b=(at>>4)&15;
        if (b&8){ b&=7; if (!blink) f=b; } // blink attr
        const fr=palIndexRGB(f), br=palIndexRGB(b);
        for(let y=0;y<8;y++){ const bits=FONT8[ch*8+y];
          for(let x=0;x<8;x++){ const on=bits&(0x80>>x); const col=on?fr:br;
            const o=((r*8+y)*W + c*8+x)*4; d[o]=col[0]; d[o+1]=col[1]; d[o+2]=col[2]; d[o+3]=255; } }
      }
    }
    cx.putImageData(img, 0, 0);
  }
  setInterval(()=>{ blink = (Math.floor(Date.now()/400)%2)===0; render(); }, 60);

  return { cv, screen, width, color, cls, locate, writeStr, newline, tab, putChar,
    pset, line: lineBox, paint, get, put, blitIndexed, render, setScale,
    get mode(){return mode;}, get tw(){return tw;}, get gbuf(){return gbuf;},
    set gbg(v){gbg=v;}, get gbg(){return gbg;}, set gpal(v){gpal=v;}, get gpal(){return gpal;},
    pos(){return {r:cr,c:cc};}, setBlinkOff(){ blink=true; } };
})();
