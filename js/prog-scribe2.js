"use strict";
//=====================================================================================
//  SCRIBE2.EXE — law selection, ranking/elimination, win check, tribute,
//                BOL progression, status board, save menu, economy
//=====================================================================================
PROG.scribe2 = async function(){
  const C5 = S.C5;
  const FNX1 = (a,b)=> (a<1)||(a>S.C17)||(b<1)||(b>S.C18);
  // ---- tables (GOSUB 2550) ----
  S.C3 = INT(RND());
  const V4 = [2,4,5,6], V5f = [0.25,0.6,0.8,1.0];        // V4%(0..3), V5!(0..3)
  const V7 = arr2(80,4);                                  // V7%(.,1..3) law income modifiers (+ arcana prereqs col4)
  { const dat=[5,20,-20, 15,15,0, 20,0,30, 0,0,-70]; let k=0; for(let i=1;i<=4;i++) for(let j=1;j<=3;j++) V7[i][j]=dat[k++]; }
  const V11 = arr2(5,3);
  { const dat=[0,0,99, 90,4,6, 90,4,6, 60,1,10, 70,3,8, 0,0,99]; let k=0; for(let i=0;i<=5;i++) for(let j=1;j<=3;j++) V11[i][j]=dat[k++]; }
  const V33s='t200o3 l4 a2 o2aa p8 o3 a8a8g8 fd ', V48s='t200o3  l8aaaa l4gf8d o2abb', V49s='t200o3  l8p8aagag4f  d2 ';
  const V13 = ['tribe','clan','nation','empire','winner'];
  const V14n = [0,'theocracy','oligarchy','utopia','khanate'];
  const V1t = arr(4); V1t[1]=V1t[2]=V1t[3]=V1t[4]=1800;   // V1%(law,8) point thresholds
  const V9 = arr(20);                                     // arcana point values (zero in original)
  const V23 = 0;
  const V1 = arr2(7,7);                                   // adjacency / tribute matrix
  const V10 = arr(7);                                     // arcana-sum display (zero in original)

  // GOSUB 5550 — can a nation become a khanate? (allied flag)
  function v6flag(V22){ if (S.C12[V22]===4) return 0;
    for(let q=1;q<=C5;q++){ if (S.C12[q]===4 && S.C38[q]>0) continue; if (S.C15[V22][q+8]>0) return -1; } return 0; }

  // GOSUB 920 — law selection for new human nations
  async function lawSelect(){ SCREEN(0); WIDTH(40); COLOR(14,0,3); CLS();
    for(let V21=1;V21<=C5;V21++){ if (S.C12[V21]>0 || S.C38[V21]<1 || !S.C15[V21][18]) continue;
      LOCATE(7,6); W(S.C2[V21]+', you may '); TAB(39); LOCATE(8,6); W('choose a basis of law'); TAB(39);
      LOCATE(10,10); W('1 Theocracy'); LOCATE(11,10); W('2 Oligarchy'); LOCATE(12,10); W('3 Utopia');
      const V6 = v6flag(V21);
      if (S.C13[V21]<1 && !V6){ LOCATE(13,10); W('4 Khanate'); }
      if (S.C6>0 && !V23) await PLAY('o4 l8dl16deb');
      LOCATE(19,6); W('Press any other key to'); LOCATE(20,6); W('defer selection');
      const k=await K();
      if (k>'0' && k<'5') S.C12[V21]=+k;
      if (S.C12[V21]!==4) continue;
      if (S.C13[V21]>0 || V6){ S.C12[V21]=0; continue; }
      S.C15[V21][17]=0; S.C15[V21][16]=0;
    }
  }

  // GOSUB 2120 — ranking & elimination
  async function ranking(){
    for(let V30=1;V30<=C5;V30++){ S.C38[V30]=-1;
      if (S.C9[V30]>0 || S.C13[V30]>0){ // alive
        S.C14[V30] = IDIV(S.C15[V30][16],10) + IDIV(S.C15[V30][17],5) + S.C10[V30];
        V10[V30]=0;
        if (S.C12[V30]>=1){ for(let V32=1;V32<=12;V32++){ if (S.C19[V30][V32]===0) break; S.C14[V30]+=V9[S.C19[V30][V32]]; V10[V30]+=V9[S.C19[V30][V32]]; } }
        if (!(S.C11[V30]===3 || V5f[S.C11[V30]]*V1t[S.C12[V30]]>S.C14[V30] || (S.C12[V30]!==4 && V4[S.C11[V30]]>S.C13[V30]))){
          S.C11[V30]++; COLOR(9,7); LOCATE(V30+2,3); W(' '+S.C2[V30]+' advances to '+V13[S.C11[V30]]+' ');
          if (S.C6>0 && !V23) await PLAY(V33s); await BEEP(); }
      } else {
        if (S.C14[V30] < -4000) continue;
        S.C14[V30]=-5000; for(let i=1;i<=7;i++) S.C8[i*8+V30]=0; for(let i=1;i<=21;i++) S.C39[V30][i]=0;
        CLS(); COLOR(0,4,0); LOCATE(V30+2,3); W(' '+S.C2[V30]+' has been eliminated'); S.C38[V30]=0; await BEEP(); await BEEP(); await BEEP();
      }
    }
    for(let V21=1;V21<=C5;V21++){ let V35=-4500, V36=0;
      for(let V30=1;V30<=C5;V30++){ if (S.C38[V30]>0 || S.C14[V30]<V35) continue; V35=S.C14[V30]; V36=V30; }
      if (V36===0) break; S.C38[V36]=V21; }
  }

  // GOSUB 2830 — win / no-humans check. Returns 'win' or 'nohuman' or null
  async function winCheck(){
    let V50=0, V51=0, V52=0, V39=0, winner=false;
    for(let V30=1;V30<=C5;V30++){ if (S.C14[V30]<-4000) continue;
      if (S.C15[V30][18]) V50++;
      if (S.C31===3 && S.C11[V30]>=3){
        if (S.C12[V30]<4){ let own=false; for(let V32=12;V32>=1;V32--){ if (S.C19[V30][V32]===S.C12[V30]+15){ own=true; break; } } if (own){ V39=V30; winner=true; break; } }
        else { if (S.C14[V30]>=V1t[4]){ V39=V30; winner=true; break; } else continue; }
      }
      V52++; V39=V30;
    }
    if (!winner && V52>1){ return null; }          // game continues
    if (!winner && V50<=0){ CLS(); COLOR(0,3,1); LOCATE(5,5); W('No human players remain'); await K(); return 'nohuman'; }
    // triumphant — show WINNER.BLD (a 40x25 char/attr text page)
    SCREEN(1); d.cls(); const cells=G.winner;
    for(let r=0;r<25;r++) for(let c=0;c<40;c++){ const ch=cells[(r*40+c)*2]??32; LOCATE(r+1,c+1); d.putChar(ch); }
    COLOR(15,3,7); LOCATE(12,10); W(S.C2[V39]+' is triumphant');
    if (S.C6>0 && !V23) await PLAY(V33s+V48s+V49s); await BEEP();
    await statusBoard(); return 'win';
  }

  // GOSUB 2390 — main status board
  async function statusBoard(){ const V38=IDIV(S.C20+1,2);
    SCREEN(0); WIDTH(40); COLOR(10,0,4); CLS(); LOCATE(1,1); W('    I N C U N A B U L A   Round'); NUM(V38);
    let V39=0;
    for(let V21=1;V21<=C5;V21++) for(let V30=1;V30<=C5;V30++){ if (S.C38[V30]!==V21) continue;
      V39++;
      LOCATE(V39*2+1,1); COLOR(10,0); W(' '+V13[S.C11[V30]]+' '+S.C2[V30]);
      if (!S.C15[V30][18]) W(' '+S.C26[S.C25[V30]]); if (S.C12[V30]>0) W(' '+V14n[S.C12[V30]]);
      const V42 = (S.C12[V30]<1)? V1t[4] : V1t[S.C12[V30]];
      let V43 = S.C14[V30]/V42*37+1; if (V43<1) V43=1; if (V43>38) V43=38;
      LOCATE(V39*2+2,2); COLOR(12,4); W(STRING(INT(V43),178));
      LOCATE(17,8); COLOR(11,0); W(' Tokens   gpu  mpu       trade '); LOCATE(18,8); COLOR(11,0); W('    cities          arcana  ');
      LOCATE(V39+18,2); COLOR(11,0); W(S.C2[V30]); TAB(10); COLOR(10,0);
      if (S.C15[V30][16]>9999) S.C15[V30][16]=9999; if (S.C9[V30]>999) S.C9[V30]=999;
      printUsing('### ## #### #### ##### #####',[S.C9[V30],S.C13[V30],S.C15[V30][16],S.C15[V30][17],V10[V30],S.C10[V30]]);
    }
    await K();
  }

  // GOSUB 5340 — BOL progression table
  async function bolProgression(){ WIDTH(40); COLOR(10,0,0); CLS(); LOCATE(1,10); W('BOL Progression');
    LOCATE(3,2); W('To become: '); TAB(23); W('cities'); TAB(31); W('points');
    for(let V32=1;V32<=C5;V32++) for(let V30=1;V30<=C5;V30++){ if (S.C38[V30]!==V32) continue;
      COLOR(14,0); LOCATE(V32*2+4,1); W(' '+V13[S.C11[V30]+1]+', '+S.C2[V30]+' needs');
      if (S.C12[V30]===0){ W(' a BOL'); TAB(39); continue; }
      if (S.C12[V30]!==4){ let V102=V4[S.C11[V30]]-S.C13[V30]; if (V102<1) V102=0; TAB(26); NUM(V102); }
      let V103; if (S.C11[V30]===3) V103=0; else { V103=V5f[S.C11[V30]]*V1t[S.C12[V30]]-S.C14[V30]; if (V103<1) V103=0; }
      TAB(30); NUM(V103); TAB(39); }
    LOCATE(24,20); W('<Press any key....>'); await K();
  }

  // GOSUB 5710 — adjacency matrix for tribute (disc V18=3, step V19=1)
  function adjacency(){ const V18=3, V19=1;
    for(let a=1;a<=C5;a++) for(let b=1;b<=C5;b++) V1[a][b]=0;
    for(let col=1;col<=S.C17;col++) for(let row=1;row<=S.C18;row++){ if (S.C7[col][row][1]>4) continue;
      for(let V71=2;V71<=4;V71++){ const V105=IDIV(S.C7[col][row][V71],1000); if (V105===0) break;
        for(let a=col-V18;a<=col+V18;a+=V19) for(let b=row-V18;b<=row+V18;b+=V19){ if (FNX1(a,b)) continue; if (S.C7[a][b][1]>4) continue;
          for(let V118=2;V118<=4;V118++){ const V119=IDIV(S.C7[a][b][V118],1000); if (V119===V105||V119===0) continue; V1[V105][V119] += MOD(S.C7[a][b][V118],100); } } } }
  }

  // numeric entry helper (GOSUB 6060)
  async function numInput(){ FLUSH(); let V87=0; let k=await K();
    while(k>='0'&&k<='9'){ W(k); V87=V87*10+Math.abs(parseInt(k)); if (V87>3200) break; k=await K(); } return V87; }

  // GOSUB 4150 — tribute phase (scenario 3, rules on)
  async function tribute(){ let V80=0,V81=0;
    for(let V30=1;V30<=C5;V30++){ if (S.C38[V30]<1) continue; if (S.C12[V30]!==4) V80++; else V81++; }
    if (V81===0||V80===0) return;
    // phase 1: demands
    for(let V30=1;V30<=C5;V30++){ if (S.C38[V30]<1 || S.C12[V30]!==4) continue;
      for(let V85=1;V85<=C5;V85++){ S.C15[V30][V85+8]=0; S.C15[V85][V30+8]=0; }
      if (!S.C15[V30][18]){ await autoDemand(V30,V80); continue; }
      COLOR(15,0,4); CLS(); LOCATE(2,5); W('Tribute Phase 1: Demands');
      LOCATE(4,5); W(S.C2[V30]+', you may demand tribute:'); TAB(39);
      for(let V85=1;V85<=C5;V85++){ if (S.C12[V85]===4 || S.C38[V85]<1) continue;
        LOCATE(8,5); W('From '+V13[S.C11[V85]]+' '+S.C2[V85]); TAB(39);
        LOCATE(9,10); W('Minimum acceptable? '); let V87=await numInput();
        if (V87>0){ S.C15[V30][V85+8] = V87>1000?1000:V87; }
        LOCATE(10,10); W('Amount to ask for? '); V87=await numInput();
        if (V87>0){ S.C15[V85][V30+8] = V87>1000?1000:V87; }
        for(let ln=7;ln<=10;ln++){ LOCATE(ln,1); TAB(39); } }
    }
    // phase 2: payment
    COLOR(0,7,4); CLS();
    for(let V30=1;V30<=C5;V30++){ if (S.C38[V30]<1 || S.C12[V30]===4) continue;
      if (!S.C15[V30][18]){ autoPay(V30); continue; }
      COLOR(0,7,4); CLS(); LOCATE(2,5); W('Tribute Phase 2: Payment');
      for(let V85=1;V85<=C5;V85++){ if (S.C38[V85]<1 || S.C12[V85]!==4 || S.C15[V85][V30+8]<1) continue;
        if (S.C15[V30][16]<=0){ S.C15[V30][V85+8]=0; continue; }
        LOCATE(6,5); W(S.C2[V30]+', you have'); NUM(S.C15[V30][16]); W('gpu'); TAB(39);
        if (S.C15[V30][V85+8]<=0) continue;
        LOCATE(9,5); W(S.C2[V85]+' demands'); NUM(S.C15[V30][V85+8]); TAB(39);
        LOCATE(10,5); W('How much will you pay?'); let V87=await numInput();
        if (V87<=0) S.C15[V30][V85+8]=0; else S.C15[V30][V85+8] = V87>10000?10000:V87;
        if (S.C15[V30][V85+8]>S.C15[V30][16]){ LOCATE(11,5); W('You have only'); NUM(S.C15[V30][16]); W('to give'); TAB(39); await BEEP(); S.C15[V30][V85+8]=S.C15[V30][16]; }
        S.C15[V30][16]-=S.C15[V30][V85+8]; S.C15[V85][16]+=S.C15[V30][V85+8];
        for(let ln=9;ln<=11;ln++){ LOCATE(ln,1); TAB(39); } }
    }
    // phase 3: results (for human khanates)
    for(let V30=1;V30<=C5;V30++){ if (S.C38[V30]<1 || S.C12[V30]!==4 || !S.C15[V30][18]) continue;
      COLOR(12,0,7); CLS(); LOCATE(2,5); W('Tribute Phase 3: Results');
      LOCATE(5,5); COLOR(10,0,7); W(S.C2[V30]); LOCATE(6,14); COLOR(12,0); W('Asked    Received  %');
      for(let V85=1;V85<=C5;V85++){ if (S.C15[V30][V85+8]<1 || S.C12[V85]===4) continue;
        LOCATE(V85+7,3); W(S.C2[V85]); TAB(15); NUM(S.C15[V30][V85+8]); TAB(26); NUM(S.C15[V85][V30+8]); TAB(31); NUM(INT(S.C15[V85][V30+8]/S.C15[V30][V85+8]*100)); }
      await K();
    }
  }
  // GOSUB 4810 computer khanate demand
  async function autoDemand(V30,V80){ let V77 = V80>0 ? (S.C9[V30]*6+S.C20*15*RND())/V80 : 0;
    if (S.C15[V30][16]<0) V77 = V80>0 ? V77 + Math.abs(S.C15[V30][16])/V80 : 0;
    for(let V85=1;V85<=C5;V85++){ if (S.C12[V85]===4 || S.C38[V85]<1 || S.C38[V30]<1) continue;
      let V96, V95; if (S.C14[V30]>0){ V96 = S.C14[V85]>0 ? S.C14[V85]/S.C14[V30] : 1; }
      else { if (V1[V30][V85]===0 && RND()>0.3) continue; V95=S.C38[V85]-S.C38[V30]; V96=3; }
      let V97=1;
      switch(S.C25[V30]){
        case 1: V77 = V96>1 ? V77*1.5 : V77*1.3; if (V95<0) V77*=(RND()+RND()+1); V97=1; break;
        case 2: V77 = V96>1 ? V77*1.8 : V77*1.2; if (V95<0) V77*=(RND()+1); V97=2; break;
        case 3: V77 = S.C38[V85]<C5*0.5 ? V77*(RND()+1.3) : V77*1.2; V97=3; break;
        default: V77 = V77*((RND()+RND())*0.5+1); if (S.C15[V30][V85]>S.C15[V85][V30]) V77*=(RND()*V97+1); break;
      }
      V77 = V77*(S.C11[V85]/10+1); S.C15[V30][V85+8]=V77; S.C15[V85][V30+8]=V77*((RND()+RND())*0.5+1);
    }
  }
  // GOSUB 5100 computer pay tribute
  function autoPay(V30){ for(let V85=1;V85<=C5;V85++){ if (S.C38[V30]<1||S.C38[V85]<1||S.C12[V85]!==4||S.C15[V30][V85+8]<1) continue;
    if (V1[V85][V30]<=0){ S.C15[V30][V85+8]=0; continue; }
    const V96 = V1[V30][V85]/V1[V85][V30]; const V95=S.C38[V85]-S.C38[V30]; const V99=RND()+RND(); let V79;
    switch(S.C12[V30]){
      case 1: V79 = V96>2 ? V1[V85][V30]*V99*1.5 : V1[V85][V30]*V99; break;
      case 2: V79 = V96>0.8 ? V1[V85][V30]*V99*3 : V1[V85][V30]*V99; break;
      case 3: V79 = V96>0.5 ? V1[V85][V30]*4*V99 : V1[V85][V30]*V99; break;
      default: V79 = 0; S.C15[V30][V85+8]=0; continue;
    }
    if (S.C25[V30]<3 && V95<0) V79*=RND();
    if (S.C15[V30][16]<V79) V79=S.C15[V30][16]; if (V79<0) V79=0;
    if (S.C15[V30][V85+8]>V79) S.C15[V30][V85+8]=V79;
    S.C15[V30][16]-=S.C15[V30][V85+8]; S.C15[V85][16]+=S.C15[V30][V85+8]; } }

  // GOSUB 3200 — save / continue / player changes / quit. Returns 'quit' or null.
  async function saveMenu(){
    for(;;){ COLOR(13,0,7); CLS(); COLOR(10,0); LOCATE(2,25); W(new Date().toLocaleDateString()); LOCATE(3,25); W(new Date().toLocaleTimeString());
      LOCATE(10,4); W('(C)ontinue, (S)ave '); LOCATE(11,4); W('(P)layer changes or (Q)uit?'); let k=await K();
      if (k==='Q') return 'quit';
      if (k==='S'){
        LOCATE(12,5); W('Disk drive for save disk?'); LOCATE(13,5); W('Default: B'); await K();
        LOCATE(15,5); W('Game number to save? (0-9)'); let g=await K(); if (g<'0') g='0'; if (g>'9') g='9';
        COLOR(18,0); LOCATE(18,5); W(' Saving game as '+g); saveGame(+g);
        CLS(); COLOR(10,0); LOCATE(10,4); W('(C)ontinue or (Q)uit?'); const k2=await K(); if (k2==='Q') return 'quit';
        CLS(); COLOR(18,0); LOCATE(10,3); W('Continuing present game...'); return null;
      }
      if (k==='P'){
        for(;;){ CLS(); COLOR(12,0); LOCATE(5,4); W('Which player to change?'); LOCATE(6,4); W(' (0 for none)');
          let V64=0; for(let p=1;p<=C5;p++){ if (S.C15[p][18]) V64++; }
          for(let p=1;p<=C5;p++){ LOCATE(p+7,5); NUM(p); W(S.C2[p]); TAB(22); W(S.C15[p][18]?'human':'computer'); TAB(39); }
          LOCATE(20,5); const k2=await K();
          if (k2<'1' || parseInt(k2)>C5) break;
          const p=parseInt(k2);
          if (S.C15[p][18]===0){ S.C15[p][18]=-1; }
          else { if (V64===1){ await SOUND(600,2); await SOUND(200,1); continue; }
            S.C15[p][18]=0; if (S.C25[p]<1) S.C25[p]=INT(RND()*4)+1; if (S.C12[p]<1) S.C12[p]=INT(RND()*4)+1; }
        }
        continue;
      }
      return null; // continue
    }
  }

  // GOSUB 3580 — economy (income + production + growth)
  async function economy(){
    for(let V30=1;V30<=C5;V30++){ if (S.C12[V30]===4 && S.C20<5) continue;
      S.C15[V30][16] -= S.C9[V30]*6*(V7[S.C12[V30]][2]/100+1);
      S.C15[V30][16] -= S.C13[V30]*((V7[S.C12[V30]][0]||0)+1)*40;
      if (S.C15[V30][16]<0 && S.C38[V30]>0 && S.C20>3) deficit(V30);
      S.C9[V30]=0;
    }
    for(let col=1;col<=S.C17;col++) for(let row=1;row<=S.C18;row++){ if (S.C7[col][row][1]===5) continue;
      for(let V71=2;V71<=4;V71++){ if (S.C7[col][row][V71]<1) break;
        const V30=IDIV(S.C7[col][row][V71],1000);
        if (!(S.C20<3 || S.C38[V30]>0)){ S.C7[col][row][V71]=0; continue; }
        if (S.C12[V30]!==4){ const V72=MOD(S.C7[col][row][V71],10);
          for(let V74=1;V74<=V72;V74++){
            if (S.C7[col][row][1]===1||S.C7[col][row][1]===2) S.C15[V30][16] += ((RND()+RND())*15+2)*(V7[S.C12[V30]][3]/100+1)*(IDIV(MOD(S.C32[V30],1000)*0.1,100)+1);
            if (S.C7[col][row][1]===4) S.C15[V30][17] += ((RND()+RND())*7+2)*(V7[S.C12[V30]][3]/100+1)*(IDIV(MOD(S.C32[V30],100)*0.1,10)+1);
          } }
        let V75 = V11[S.C7[col][row][1]][1]/100; V75 = (V7[S.C12[V30]][1]/100+1)*V75;
        if (S.C15[V30][16]<0) V75 = V75 - IDIV(Math.abs(S.C15[V30][16])*0.15,100);
        if (V75<0.1) V75=0.1;
        const V72=MOD(S.C7[col][row][V71],10);
        for(let V76=1;V76<=2;V76++){ if (RND()>V75-(V76-1)/10) break; S.C7[col][row][V71]++; if (V72===1) break; }
        S.C9[V30] += MOD(S.C7[col][row][V71],10);
      }
    }
  }
  function deficit(V30){ // GOSUB 3970
    if (S.C15[V30][17]>=1){ let V77=Math.abs(S.C15[V30][16]); if (S.C15[V30][17]*2<V77) V77=S.C15[V30][17]*2;
      S.C15[V30][16]+=V77; S.C15[V30][17]-=V77*0.5; if (S.C15[V30][16]>=0) return; }
    for(let V32=1;V32<=21;V32++){ if (S.C39[V30][V32]<1) continue; const V77=Math.abs(S.C15[V30][16]); const V59=S.C39[V30][V32]; let V79=0;
      for(let V45=1;V45<=V59;V45++){ V79 = 0*V45*V45*10; if (V79>=V77){ S.C39[V30][V32]-=V45; S.C15[V30][16]+=V79; return; } }
      S.C15[V30][16]+=V79; }
  }

  // ========================= main flow =========================
  if (S.C31 >= 4){ await ranking(); S.C31 = S.C31 - 3; }   // restored game
  else if (S.C20 !== 0){
    adjacency();                        // GOSUB 5710 (V18=3,V19=1)
    await lawSelect();                  // 180
    await ranking();                    // 190
    const r = await winCheck();         // 200
    if (r==='win' || r==='nohuman') return null;
    if (S.C31===3 && S.C30) await tribute();  // 210
    await ranking();                    // 215
    await bolProgression();             // 218
  }
  if (S.C20 !== 0){ await statusBoard(); const q = await saveMenu(); if (q==='quit') return null; } // 220/230 (skipped when C20=0)
  await economy();                      // 240
  return 'impeval';
};
