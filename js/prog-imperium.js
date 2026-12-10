"use strict";
//=====================================================================================
//  IMPERIUM.EXE — interactive tactical map, human orders, order execution
//=====================================================================================
PROG.imperium = async function(){
  const C5 = S.C5;
  const FNX1 = (a,b)=> (a<1)||(a>S.C17)||(b<1)||(b>S.C18);
  const FNX2 = (x,y,w)=> x>=0 && y+w<320 && y>=0;
  const V4 = [0,-1,0,1,-1,0,1,-1,0,1];   // hex dir col offsets 1..9
  const V5 = [0,1,2,1,0,0,0,-1,-2,-1];   // hex dir row offsets
  const V6 = [0,40,0,0,0];                // fleet cost
  const V9s = [0,'coast','plain','desert','mountain','sea'];
  randomize(S.C3);
  SCREEN(1); COLOR(S.C21,S.C22);
  const gb = d.gbuf;
  // cursor box sprite 32x16
  const V41 = { w:32,h:16,px:new Uint8Array(32*16).fill(3) };
  const grid = G.hexgrid;                 // 160x48 hex outline sprite
  // cursor/window state
  let V70=6, V71=2, V88=2, V90=2, V78=1;
  let V65=0;                               // order-overflow flag

  // ---- rendering ----
  function cropTerrain(){ const sx=(V88-1)*5*32, sy=(V90-1)*2*24;
    for(let y=0;y<144;y++) for(let x=0;x<320;x++){ const mx=sx+x,my=sy+y;
      gb[y*320+x] = (mx<640&&my<288) ? G.tactical.px[my*640+mx] : 0; } }
  function overlayGrid(){ for(const [gx,gy] of [[0,0],[160,0],[0,48],[160,48],[0,96],[160,96]]) d.put(gx,gy,grid,'OR'); }
  function clearBottom(){ d.line(0,144,319,199,0,true); }
  function drawTokens(){ const V89=(V88-1)*5, V91=(V90-1)*2;
    for(let lc=0;lc<=9;lc++) for(let lr=0;lr<=5;lr++){
      const col=V89+lc+1, row=V91+lr+1; if (col<1||col>S.C17||row<1||row>S.C18) continue;
      let V94=lc*4+1; const V95=lr*3+2; if (ODD(lr)) V94+=2;
      if (lc===9 && ODD(lr)) continue;
      for(let V77=2;V77<=4;V77++){ if (S.C7[col][row][V77]===0) continue;
        const own=IDIV(S.C7[col][row][V77],1000); const cnt=MOD(S.C7[col][row][V77],100);
        let tr=V95, tc=(V77>2?2:0)+V94; if (V77===4){ tr=V95+1; tc=V94; }
        LOCATE(tr,tc); W((S.C2[own]||'?').charAt(0));
        LOCATE(tr,tc+1); W(cnt>9?'+':String(cnt)); }
      if (S.C7[col][row][5]>=1 && V94<=38){ const own=IDIV(S.C7[col][row][5],1000);
        LOCATE(V95+1,V94+2); W((S.C2[own]||'?').charAt(0));
        const sz=MOD(S.C7[col][row][5],100); if (sz===1){ LOCATE(V95+1,V94+3); d.putChar(127); } if (sz===2){ LOCATE(V95+1,V94+3); d.putChar(15); } }
    }
  }
  function drawCursorBox(){ const V89=(V88-1)*5, V91=(V90-1)*2; const lc=V70-V89, lr=V71-V91;
    const px=lc*32+(ODD(lr)?16:0), py=lr*24; // outline the hex
    d.line(px,py,px+31,py,3,false); d.line(px,py+23,px+31,py+23,3,false);
    d.line(px,py,px,py+23,3,false); d.line(px+31,py,px+31,py+23,3,false); }
  function render(){ setWindow(); cropTerrain(); overlayGrid(); drawTokens(); drawCursorBox(); clearBottom(); }
  function setWindow(){ V88=Math.min(3,Math.max(1,Math.floor(V70/5)+1)); V90=Math.min(4,Math.max(1,Math.floor(V71/2)+1)); }

  // direction pad (GOSUB 4850)
  function dirPad(){ LOCATE(20,25); W('  8'); LOCATE(21,25); W(' 7 9'); LOCATE(22,25); W('4 X 6'); LOCATE(23,25); W(' 1 3'); LOCATE(24,25); W('  2'); }
  // token-at-hex info (GOSUB 870)
  function hexInfo(){ for(let V77=2;V77<=4;V77++){ if (IDIV(S.C7[V70+1][V71+1][V77],1000)!==V78) continue;
      const V76=IDIV(MOD(S.C7[V70+1][V71+1][V77],1000),100), V75=MOD(S.C7[V70+1][V71+1][V77],100);
      if (V76===9 || V76===V75){ LOCATE(21,1); W('All tokens have orders'); TAB(25); return; }
      LOCATE(20,1); const n=V75-V76; NUM(n); if (V76+1===V75){ W('token can move. '); TAB(25); } else { W('tokens can move.'); TAB(25); } return; } }

  // ---- GOSUB 3450: move the cursor by direction V111 (tactical) ----
  async function moveCursor(V111){ await SOUND(V71*90+V70*8+37,0.5);
    let V114=V4[V111]+V70, V115=V5[V111]+V71;
    if (ODD(V115) && (V111===1||V111===7)) V114-=V4[V111];
    else if (!ODD(V115) && (V111===3||V111===9)) V114-=V4[V111];
    if (V114<0 || S.C17-1<V114 || V115<0 || S.C18-1<V115 || (ODD(V115) && S.C17-2<V114)){ await dragons(); return; }
    V70=V114; V71=V115; }
  async function dragons(){ LOCATE(25,1); W('Here be dragons');
    if (S.C6>0) await PLAY('t180l8 d.   o1b16 o2c d4'); else { await BEEP(); } await BEEP();
    LOCATE(25,1); TAB(39); }

  // ---- GOSUB 4900: give token orders ----
  async function tokenOrders(){
    let V77; for(V77=2;V77<=4;V77++){ if (IDIV(S.C7[V70+1][V71+1][V77],1000)===V78) break; }
    if (V77>4){ LOCATE(19,1); W('No '+(S.C2[V78]||'').charAt(0)+' tokens here'); TAB(25); await SOUND(800,S.C6); await BEEP(); await BEEP(); clearBottom(); return; }
    let V124=MOD(S.C7[V70+1][V71+1][V77],100), V125=IDIV(MOD(S.C7[V70+1][V71+1][V77],1000),100);
    if (!(V124===V125 || V125<9)){ LOCATE(19,1); W('Max tokens have orders'); TAB(25); await BEEP(); await BEEP(); clearBottom(); return; }
    for(;;){
      let V126=V124-V125; if (V125+V126>9) V126=9-V125;
      LOCATE(22,35); W(V126<=0?'0':String(V126));
      if (V126<=0) break;
      LOCATE(21,1); W('Direction?  0 to end'); TAB(25); const k=await K();
      if (k==='Q' || k==='0'){ break; }
      if (k==='P'){ /* pin: order in place */ await issue(V77,1,V70,V71,V125); V125=MOD(IDIV(S.C7[V70+1][V71+1][V77],100),10); continue; }
      if (k<'1' || k>'9'){ await SOUND(100,S.C6*2); continue; }
      const V111=parseInt(k);
      if (V111===2 || V111===8){ LOCATE(19,1); W('One hex at a time'); TAB(25); await SOUND(200,S.C6*3); continue; }
      let V112=V4[V111]+V70, V113=V5[V111]+V71;
      if (ODD(V113) && (V111===3||V111===9)) V112-=V4[V111];
      else if (!ODD(V113) && (V111===1||V111===7)) V112-=V4[V111];
      const inb = V113>=0 && V113<S.C18 && V112>=0 && ((!ODD(V113) && V112<S.C17) || (ODD(V113) && S.C17-1>V112));
      if (!(inb && S.C7[V112+1][V113+1][1]!==5)){
        if (S.C7[V112+1] && S.C7[V112+1][V113+1] && S.C7[V112+1][V113+1][1]===5){ LOCATE(19,1); W('Need ship for sea hex'); TAB(25); continue; }
        await dragons(); continue; }
      let V127; if (V126===1) V127=1; else { LOCATE(21,1); W('How many?  0 to cancel'); TAB(25); const q=await K(); if (q==='Q') break; V127=parseInt(q)||0; if (V127<=0) continue; if (V127>V126) V127=V126; }
      await issue(V77,V127,V112,V113,V125); V125 += V127;
    }
    await BEEP(); await BEEP(); clearBottom();
  }
  async function issue(V77,V127,V112,V113,V125){
    if (V125+V127>9) V127=9-V125;
    S.C33++; if (S.C33>200){ V65=-1; S.C33=INT(RND()*200)+1; }
    const i=S.C33; S.C35[i]=V78*1000+V77*10+V127; S.C36[i]=V70*100+V71+101; S.C37[i]=V112*100+V113+101;
    if (V65) S.C33=200;
    S.C7[V70+1][V71+1][V77] += V127*100;
  }

  // ---- GOSUB 1520 / 5650: fleet build + orders (simplified, functional) ----
  async function fleetBuild(){
    if (S.C7[V70+1][V71+1][1]!==1){ LOCATE(19,1); W('Must be in port city to build fleet'); TAB(39); await BEEP(); await BEEP(); LOCATE(19,1); TAB(39); return; }
    // find the player's port here
    let V85=0; for(let k=1;k<=S.C24;k++){ if (Math.abs(S.C23[k][1])===V78 && IDIV(S.C23[k][2],100)-1===V70 && MOD(S.C23[k][2],100)-1===V71){ V85=k; break; } }
    if (V85===0){ LOCATE(19,1); W('You have no port here'); TAB(39); await SOUND(200,S.C6*3); await BEEP(); return; }
    S.C4++; S.C28[S.C4][1]=V78; S.C28[S.C4][2]=V70*100+V71+101; S.C15[V78][16]-=V6[1]; S.C23[V85][1]=-V78;
    LOCATE(19,1); W('Fleet based at'); NUM(V70+1); NUM(V71+1); TAB(39); await BEEP();
    await fleetOrders();
  }
  async function fleetOrders(){
    // collect a path of directions plus pickup/drop, store in queue as a negative order
    let str='';
    LOCATE(20,1); W('Ready for ship orders'); TAB(39);
    LOCATE(21,1); W('Use <ins> load, <del> unload, dirs 1-9, <space> end'); TAB(39);
    for(;;){ LOCATE(22,1); W('Next order?'); TAB(39); const k=await K();
      if (k===' ') break;
      if (k>='1'&&k<='9'&&k!=='2'&&k!=='8'){ await SOUND(V71*90+V70*8+37,0.3); str+=k; continue; }
      if (k==='0'){ LOCATE(22,1); W('How many tokens to pick up?'); TAB(39); const q=await K(); str+='P'+(q>='0'&&q<='9'?q:'0'); continue; }
      if (k==='.'){ LOCATE(22,1); W('How many tokens to drop?'); TAB(39); const q=await K(); str+='D'+(q>='0'&&q<='9'?q:'0'); continue; }
    }
    S.C33++; const i=S.C33; S.C35[i]=-(V78*1000+S.C4); S.C36[i]=S.C28[S.C4][2]; S.C37[i]=0;
    S.fleetStr = S.fleetStr || {}; S.fleetStr[i]=str;
  }

  // ---- G: global map ----
  async function globalMap(){ SCREEN(1); d.cls(); BLOAD_GBL();
    let x=(V70)*16, y=(V71)*12; if (!ODD(V71+1) && S.C17>V70) x+=7; if (S.C29) d.put(x,y,S.C29);
    LOCATE(25,1); W('Global map - any key'); await K(); render(); }

  // ---- H: help ----
  async function help(){ clearBottom();
    LOCATE(19,1); W('<0/Ins> orders  (T)actical (G)lobal');
    LOCATE(20,1); W('(F)leet  (P)op  (H)elp  (Q)uit');
    LOCATE(21,1); W('1-9 move cursor (5=stay)'); }

  // ======== GOSUB 4510: per-human command loop ========
  clearBottom();
  for(V78=1; V78<=C5; V78++){
    if (!S.C15[V78][18]) continue;
    FLUSH();
    if (S.C14[V78] < -4000) continue;
    // does the player have any tokens on the map?
    let found=false;
    for(let col=1;col<=S.C17 && !found;col++) for(let row=1;row<=S.C18 && !found;row++) for(let V77=2;V77<=4;V77++){ if (IDIV(S.C7[col][row][V77],1000)===V78){ found=true; break; } }
    if (!found) continue;
    // position cursor on one of the player's hexes
    outer: for(let col=1;col<=S.C17;col++) for(let row=1;row<=S.C18;row++) for(let V77=2;V77<=4;V77++){ if (IDIV(S.C7[col][row][V77],1000)===V78){ V70=col-1; V71=row-1; break outer; } }
    render();
    // command loop (GOSUB 1070 -> 1100)
    let V79='';
    cmd: for(;;){
      render(); dirPad();
      LOCATE(25,1); W(S.C2[V78]+((S.C2[V78]||'').slice(-1)==='s'?"' command?":"'s command?")); TAB(39);
      LOCATE(19,24); W(V9s[S.C7[V70+1][V71+1][1]]+':'); NUM(V70+1); NUM(V71+1); TAB(39);
      if (V79!=='H') hexInfo();
      V79 = await K();
      if (V79>='1'&&V79<='9'){ await moveCursor(parseInt(V79)); continue; }
      if (V79==='0'){ render(); dirPad(); await tokenOrders(); continue; }
      if (V79==='G'||V79==='g'){ await globalMap(); continue; }
      if (V79==='T'||V79==='t'){ render(); continue; }
      if (V79==='H'||V79==='h'){ await help(); continue; }
      if (V79==='P'||V79==='p'){ render(); continue; }
      if (V79==='F'||V79==='f'){ render(); dirPad(); await fleetBuild(); continue; }
      if (V79==='Q'||V79==='q'){ break cmd; }
      LOCATE(19,1); W('Command not understood.'); TAB(39); await BEEP();
    }
  }
  for(let k=1;k<=S.C24;k++) S.C23[k][1]=Math.abs(S.C23[k][1]);

  // ======== GOSUB 6090: execute the order queue ========
  await executeOrders();
  return 'ibattle';

  async function executeOrders(){
    // reset orders-counters on all queued hexes
    for(let V96=1;V96<=S.C33;V96++){ if (S.C35[V96]<0) continue;
      const V74=IDIV(S.C36[V96],100), V73=MOD(S.C36[V96],100), V77=IDIV(MOD(S.C35[V96],100),10);
      if (V74>=1&&V74<=S.C17&&V73>=1&&V73<=S.C18) S.C7[V74][V73][V77] = IDIV(S.C7[V74][V73][V77],1000)*1000 + MOD(S.C7[V74][V73][V77],100); }
    if (S.C33<1) return;
    // process in random order
    let V133=INT(RND()*S.C33)+1; const V134=V133; let guard=0;
    for(;;){ if (guard++>5000) break;
      // find next non-zero
      let scan=0; while(S.C35[V133]===0){ V133++; if (V133>S.C33) V133=1; scan++; if (V133===V134 && scan>0){ await drawTokensPhase(); S.C4=0; return; } if (scan>S.C33*2){ await drawTokensPhase(); S.C4=0; return; } }
      const V78o=IDIV(S.C35[V133],1000);
      if (V78o<0){ await fleetExec(V133); V133=INT(RND()*S.C33)+1; continue; }
      const V135=IDIV(S.C36[V133],100), V136=MOD(S.C36[V133],100);
      if (S.C7[V135][V136][1]===4 && RND()>0.8){ S.C35[V133]=0; V133=INT(RND()*S.C33)+1; continue; }
      const V137=IDIV(S.C37[V133],100), V138=MOD(S.C37[V133],100);
      const V139=IDIV(MOD(S.C35[V133],100),10);
      let V140=0; for(let t=2;t<=4;t++){ if (IDIV(S.C7[V137][V138][t],1000)===V78o || S.C7[V137][V138][t]===0){ V140=t; break; } }
      if (V140===0){ S.C35[V133]=0; V133=INT(RND()*S.C33)+1; continue; }
      const V141=MOD(S.C35[V133],10);
      if (S.C12[V78o]===4 && S.C30){ if (await bribeCheck(V133,V137,V138,V78o)){ V133=INT(RND()*S.C33)+1; continue; } }
      S.C7[V135][V136][V139] -= V141; if (MOD(S.C7[V135][V136][V139],100)===0) S.C7[V135][V136][V139]=0;
      if (S.C7[V137][V138][V140]===0) S.C7[V137][V138][V140]=V78o*1000;
      S.C7[V137][V138][V140] += V141; S.C35[V133]=0;
      for(let V74=1;V74<=S.C33;V74++){ if (S.C35[V74]===0) continue;
        const own=IDIV(S.C35[V74],1000); if (own===V78o || (S.C12[V78o]!==4 && S.C15[V78o][own+8]>0)) continue;
        if (IDIV(S.C36[V74],100)===V137 && MOD(S.C36[V74],100)===V138) S.C35[V74]=0; }
      V133=INT(RND()*S.C33)+1;
    }
    await drawTokensPhase(); S.C4=0;
  }
  async function drawTokensPhase(){ cropTerrain(); overlayGrid(); drawTokens(); clearBottom();
    LOCATE(25,1); W('Movement complete'); await sleepMs(500*speedScale()); }
  async function bribeCheck(V133,V137,V138,V78o){
    for(let V143=2;V143<=4;V143++){ const V144=IDIV(S.C7[V137][V138][V143],1000);
      if (V144===V78o || V144===0 || S.C12[V144]===4) continue;
      if (S.C15[V144][V78o+8]<=0 || S.C15[V78o][V144+8]<=0) continue;
      const V145=S.C15[V144][V78o+8]/S.C15[V78o][V144+8];
      if (RND()<=V145){ S.C35[V133]=0; return true; } }
    return false; }
  async function fleetExec(V133){
    // simplified fleet execution: move the fleet's carried tokens along its path
    const str = (S.fleetStr && S.fleetStr[V133]) || '';
    const V78f=Math.abs(IDIV(S.C35[V133],1000)); S.C35[V133]=0;
    let col=IDIV(S.C36[V133],100), row=MOD(S.C36[V133],100); let carried=0;
    for(let i=0;i<str.length;i++){ const ch=str[i];
      if (ch==='P'){ const n=parseInt(str[++i])||0; for(let t=2;t<=4;t++){ if (IDIV(S.C7[col][row][t],1000)===V78f){ let take=Math.min(n,MOD(S.C7[col][row][t],100)); S.C7[col][row][t]-=take; if (MOD(S.C7[col][row][t],100)===0) S.C7[col][row][t]=0; carried+=take; break; } } }
      else if (ch==='D'){ const n=parseInt(str[++i])||0; for(let t=2;t<=4;t++){ if (IDIV(S.C7[col][row][t],1000)===0 || IDIV(S.C7[col][row][t],1000)===V78f){ const put=Math.min(n,carried); if (S.C7[col][row][t]===0) S.C7[col][row][t]=V78f*1000; S.C7[col][row][t]+=put; carried-=put; break; } } }
      else if (ch>='1'&&ch<='9'){ const V111=parseInt(ch); let nc=V4[V111]+col, nr=V5[V111]+row;
        if (ODD(nr) && (V111===1||V111===7)) nc-=V4[V111]; else if (!ODD(nr) && (V111===3||V111===9)) nc-=V4[V111];
        if (FNX1(nc,nr)) break; if (S.C7[nc][nr][1]!==1 && S.C7[nc][nr][1]!==5) break; col=nc; row=nr; }
    }
    if (carried>0) S.C9[V78f]-=carried;
  }
};
