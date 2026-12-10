"use strict";
//=====================================================================================
//  INCINT.EXE — title, main menu, player & scenario setup, starting positions
//=====================================================================================
PROG.incint = async function(){
  // --- title screen (incu.pic) with the three-flash fade ---
  SCREEN(1); COLOR(20,1); BLOAD_INCU();
  for(let v9=1; v9<=3; v9++){ COLOR(20,0); await sleepMs(260*speedScale()); COLOR(20,1); await sleepMs(260*speedScale()); }
  await SOUND(32000,30);
  S.C1 = 'MAP2';

  // --- main menu ---
  let C31;
  for(;;){
    SCREEN(0); WIDTH(40); COLOR(12,0,0); CLS();
    LOCATE(2,10); W('I N C U N A B U L A');
    COLOR(15,0); LOCATE(6,12); W('1 IMPERIUM');
    LOCATE(8,12); W('2 TRADERS'); LOCATE(10,12); W('3 INCUNABULA'); LOCATE(12,12); W('4 Saved game');
    COLOR(11,0); LOCATE(22,1); W('Copyright 1984, The Avalon Hill Game Co');
    LOCATE(23,1); W('Designed by Steve Estvanik'); LOCATE(24,1); W('All rights reserved.  Computer program');
    LOCATE(25,1); W('and audio visual display copyrighted');
    COLOR(15,0); LOCATE(17,8); W('Which scenario to play?');
    FLUSH(); const k = await K();
    C31 = parseInt(k,10)||0; if (C31<1) C31=1; else if (C31>4) C31=3;
    if (C31 < 4) break;
    // saved game
    const ok = await restoreMenu();      // loads S from storage (C31 = original scenario)
    if (ok === 0) continue;              // cancelled -> back to menu
    S.C31 = S.C31 + 3;                   // restored -> enter at scribe2 (4,5,6)
    return 'scribe2';
  }

  S.C6 = 1;
  COLOR(0,3,6); SCREEN(0); CLS();
  randomize( (parseInt((new Date().getSeconds()+'').padStart(2,'0').slice(-2),10)||1) *
             (parseInt(((new Date().getMinutes())+'').padStart(2,'0'),10)||1) );
  S.C3 = INT(RND()); S.C20 = 0;             // C3% = INT(RND) = 0 (deterministic later seeds)
  S.C31 = C31;

  let C5;   // total players
  if (C31 > 2){ C5 = 7; }
  else {
    LOCATE(5,3); W('Total number of players? (3-7)');
    for(;;){ const v=await K(); if (v>='3'&&v<='7'){ W(v); C5=+v; break; } }
  }
  S.C5 = C5;
  // number of human players
  LOCATE(6,3); W('Number of human players? (1-'+(C5-1)+')');
  let V12;
  for(;;){ const v=await K(); if (v>='0' && (+v)<=C5){ W(v); V12=+v; break; } }

  // --- human player names ---
  let V13 = 0;
  for (let i=1;i<=V12;i++){
    let V15; do { V15 = INT(RND()*C5)+1; } while (S.C2[V15] > '');
    COLOR(0,2); CLS(); V13++;
    let name;
    nameLoop: for(;;){
      LOCATE(5,2); W('Name for human player '+V13+' ');
      LOCATE(5,24); const raw = await INPUT_LINE();
      const f = raw.charAt(0);
      if (raw==='' || f<'A' || (f>'Z'&&f<'a') || f>'z') continue;
      // normalise: first upper, rest lowercased letters only
      let V17 = (f>'Z') ? String.fromCharCode(raw.charCodeAt(0)-32) : f;
      for (let j=1;j<raw.length;j++){ const ch=raw[j];
        if (ch<'['&&ch>'@') V17 += String.fromCharCode(ch.charCodeAt(0)+32);
        else if (ch<'A'||ch>'z'||(ch>'Z'&&ch<'a')) continue;
        else V17 += ch;
      }
      for (let q=1;q<=C5;q++){ if (S.C2[q] && S.C2[q].charAt(0)===V17.charAt(0)){
        LOCATE(22,3); W("Another's name starts with "+V17.charAt(0)); LOCATE(23,3); W('Try again...'); continue nameLoop; } }
      name = V17.slice(0,8); break;
    }
    S.C2[V15] = name; S.C15[V15][18] = -1;
  }

  // --- read scenario file ---
  S.C16 = G.val.name; S.C17 = G.val.cols; S.C18 = G.val.rows;
  const NAMES = G.val.names; // 26 names A..Z

  // --- computer player names ---
  for (let i=V12+1;i<=C5;i++){
    let V17;
    do { const idx = INT(RND()*26)+1; V17 = NAMES[idx-1];
      var dup=false; for(let q=1;q<=7;q++){ if(S.C2[q] && S.C2[q].charAt(0)===V17.charAt(0)){dup=true;break;} }
    } while(dup);
    let V15; do { V15=INT(RND()*C5)+1; } while(S.C2[V15] > '');
    S.C2[V15]=V17;
  }

  if (C31 === 2) return 'trades';

  // --- computer humour / basis of law assignment ---
  COLOR(0,2); CLS(); LOCATE(3,2); W('Computer-controlled-player assignments');
  LOCATE(7,2); W('Computer Humor? (A)ssigned or (R)andom'); let V23; { const v=await K(); V23 = (v==='A'||v==='a')?0:-1; }
  LOCATE(9,2); W('Basis of Law? (A)ssigned or (R)andom'); let V24; { const v=await K(); V24 = (v==='A'||v==='a')?0:-1; }
  if (!(V23 && V24)){
    CLS(); LOCATE(1,3); W('Humor'); TAB(24); W('Basis of Law');
    LOCATE(3,1); W('1 Choleric'); TAB(22); W('1 Theocracy');
    LOCATE(4,1); W('2 Phlegmatic'); TAB(22); W('2 Oligarchy');
    LOCATE(5,1); W('3 Melancholic'); TAB(22); W('3 Utopia');
    LOCATE(6,1); W('4 Sanguine'); TAB(22); W('4 Khanate');
  }
  for (let p=1;p<=C5;p++){
    if (S.C15[p][18]) continue;        // human
    if (V23){ S.C25[p] = INT(RND()*4); }
    else { LOCATE(p*2+6,1); W('Humor for '+S.C2[p]+'?'); const v=await K(); let n=parseInt(v)||0; if(n<1||n>4)n=4; S.C25[p]=n-1; }
    if (V24){ S.C12[p] = INT(RND()*4)+1; }
    else { LOCATE(p*2+7,1); W('Basis of Law for '+S.C2[p]+'?'); const v=await K(); let n=parseInt(v)||0; if(n<1||n>4)n=4; S.C12[p]=n; }
  }

  CLS();
  if (C31 !== 2){ await ruleSetup(); await paletteSetup(); }

  // --- player roster on the chosen palette ---
  SCREEN(1); COLOR(S.C21, S.C22); CLS();
  LOCATE(1,6); W(' I N C U N A B U L A');
  for (let p=1;p<=C5;p++){ LOCATE(p+3,6); W(S.C2[p]); if (!S.C15[p][18]){ TAB(25); W(S.C26[S.C25[p]]); } }

  // --- read cities + terrain, place starting tokens ---
  const V4 = arr(10), V5 = arr(10);
  for (let i=1;i<=10;i++){ V4[i]=G.val.cities[i-1].col; V5[i]=G.val.cities[i-1].row; }
  for (let col=1; col<=S.C17; col++) for (let row=1; row<=S.C18; row++){
    const cell = G.val.cells[(col-1)*S.C18 + (row-1)];
    S.C7[col][row][1] = cell.terrain; S.C7[col][row][5] = cell.value;
  }
  // starting positions: pass 1 = humans, pass 2 = computers
  for (let pass=1; pass<=2; pass++){
    for (let p=1;p<=C5;p++){
      const human = !!S.C15[p][18];
      if ((pass===1 && !human) || (human && pass===2)) continue;
      for(;;){ const ci = INT(RND()*10)+1; if (V4[ci]===0) continue;
        if (pass===2 || RND()<0.15){ /* place */ }
        else if (ci<4 || ci===10) continue;
        S.C7[V4[ci]][V5[ci]][2] = p*1000+2; S.C9[p]=2; V4[ci]=0; break; }
    }
  }
  // build the 16x16 diamond cursor sprite into C29
  d.line(7,0,0,3,false); d.line(0,3,0,11,false); d.line(0,11,7,15,false);
  d.line(7,15,15,11,false); d.line(15,11,15,3,false); d.line(15,3,7,0,false);
  d.paint(7,7,3,3);
  S.C29 = d.get(0,0,15,15);

  return 'scribe2';
};

// INCINT GOSUB 2300 — tribute/alliance rules + disaster level
async function ruleSetup(){
  LOCATE(8,3); W('Tribute and alliance rules? (Y/N)'); { const v=await K(); S.C30 = (v==='y'||v==='Y')?-1:0; W(S.C30?' Y':' N'); }
  LOCATE(10,3); W('Relative disaster level?');
  LOCATE(11,7); W('1 = average'); LOCATE(12,7); W('2 = bad times'); LOCATE(13,7); W('3 = truly bad times');
  let v; do { v = await K(); } while (v<'1'||v>'3'); S.C27 = +v;
}

// INCINT GOSUB 5000 — palette selection
async function paletteSetup(){
  SCREEN(0); WIDTH(40); COLOR(0,7,7); CLS(); LOCATE(1,9); W(' I N C U N A B U L A');
  LOCATE(3,4); W(' Palette  sea   plains  mountains ');
  const rows = [
    [6,8,'   1    brown   ','green    ','red'],
    [8,9,'   2    brown   ','green    ','red'],
    [10,13,'   3    brown   ','green    ','red'],
    [12,12,'   4    brown   ','green    ','red'],
    [14,8,'   5    white   ','cyan     ','magenta'],
    [16,9,'   6    white   ','cyan     ','magenta'],
    [18,10,'   7    white   ','cyan     ','magenta'],
    [20,12,'   8    white   ','cyan     ','magenta'],
  ];
  for(const [ln,bgc,a,b,c] of rows){
    LOCATE(ln-1,4); COLOR(14, bgc); TAB(38); LOCATE(ln,4);
    const greenC = ln<=12?10:11, redC = ln<=12?12:13;
    COLOR(14,bgc); W(a); COLOR(greenC); W(b); COLOR(redC); W(c); TAB(38);
  }
  LOCATE(24,4); COLOR(0,7); W('Which palette? '); const v=await K();
  let C21 = parseInt(v)||0; if (C21<1||C21>8) C21=1;
  let C22 = C21>4 ? 1 : 0; if (C21>4) C21 -= 4;
  if (C21===1) C21=16; else if (C21===2) C21=17;
  else if (C21===3) C21 = (C22===0)?21:18; else if (C21===4) C21=20;
  S.C21 = C21; S.C22 = C22;
  SCREEN(1); COLOR(C21, C22); CLS();
}

// INCINT GOSUB 13000 — restore a saved game. Returns 0 if cancelled.
async function restoreMenu(){
  COLOR(5,0,7); CLS();
  LOCATE(12,5); W('Disk drive for saved games?'); LOCATE(13,5); W('Default is B');
  await K(); // drive letter (ignored; localStorage)
  const saves = listSaves();
  CLS(); LOCATE(4,5); W('Drive B:');
  if (saves.length === 0){ LOCATE(6,5); W('No games are saved on B:'); await sleepMs(900*speedScale()); return 0; }
  LOCATE(6,5); W('The following games are saved:'); LOCATE(8,5); for(const n of saves) NUM(n);
  LOCATE(12,5); W('Which game to restore? ');
  let n;
  for(;;){ let v = await K(); W(v); if (v<'0') v='0'; if (v>'9') v='9'; const num=+v;
    if (saves.includes(num)){ n=num; break; }
    LOCATE(14,5); COLOR(4,0); W('There\'s no file '+v+'   '); LOCATE(12,5); W('Which game to restore? '); }
  CLS(); LOCATE(5,5); COLOR(20,0); W('Reading saved game '+n);
  restoreGame(n);
  return 1;
}
