"use strict";
//=====================================================================================
//  TRADES.EXE — production, trade negotiation, arcana acquisition
//=====================================================================================
const LET = n => String.fromCharCode(n+64);   // 1->'A'
PROG.trades = async function(){
  SCREEN(0); COLOR(null,null,6);
  // ---- constants / tables (GOSUB 2790) ----
  const V5 = arr2(4,5);
  { const dat=[5,15,-20, 15,10,5, 20,0,30, 0,0,-70]; let k=0;
    for(let i=1;i<=4;i++) for(let j=1;j<=3;j++) V5[i][j]=dat[k++]; }
  const V51 = (S.C31===2) ? 3 : S.C27;
  const V22 = 20, V93 = 12, V46 = 21, V12 = 6, V50 = 5, V95 = 18;
  randomize(S.C3);
  const V3 = [0,2,2,2,2,3, 3,3,3,4,4, 4,5,5,5,6, 6,7,7,8,8, 9];
  const V4 = [0,1,2,2,1,1, 3,1,3,2,2, 3,1,1,2,3, 2,2,3,3,3, 2];
  const V8 = [0,'salt','copper','millet','hides','rice','wine','barley','spice','timber','tin','oil','wool','wheat','perfume','cloth','silver','cattle','myrrh','dyestuff','ivory','gold'];
  let V43 = 0; for(let i=1;i<=21;i++) V43 += 1/Math.sqrt(V3[i]);
  const V11 = arr2(18,3);
  { const dat=[0,0,100, 5,7,100, 12,0,100, 5,0,100, 10,12,100, 10,0,100, 0,0,100, 0,0,100, 5,0,100, 0,0,100, 1,0,100, 1,0,100, 2,5,250, 5,8,250, 1,3,250, 14,15,350, 13,15,350, 13,14,350]; let k=0;
    for(let i=1;i<=18;i++) for(let j=1;j<=3;j++) V11[i][j]=dat[k++]; }
  const V9 = [0,'agriculture','architecture','drama','engineering','mathematics','medicine','metal working','music','navigation','numerology','pottery','writing','law','philosophy','theology','theocracy','oligarchy','utopia'];
  const V98 = 0;
  const C5 = S.C5;

  // shared transient locals (BASIC vars are program-global)
  const V1 = arr2(7,21);   // offer/bid matrix
  const V10 = arr(7);
  let V13 = 0, V14 = 0, V15 = 0, V16 = 0, V25 = 1, V27 = 1, V29 = 0, V34 = 0;
  let V38 = 0, V54 = 0, V55 = 0, V57 = 0, V59 = 0, V60 = 0, V65 = 0, V66 = 0, V68 = 0;

  // ---- GOSUB 350: compute trade values ----
  function computeValues(){ V15 = 0;
    for(let p=1;p<=C5;p++){ S.C10[p]=0;
      for(let g=1;g<=21;g++){ const over = S.C39[p][g]>V12; const q = over?V12:S.C39[p][g];
        if (over && V14) S.C39[p][g]=V12; S.C10[p] = V3[g]*q*q + S.C10[p]; }
      if (S.C10[p]>V22) V15++; }
  }
  // ---- GOSUB 740: produce one or more trade items for player V29, region V27, count V25 ----
  async function produceItem(){ V34++;
    for(let v33=1; v33<=V25; v33++){
      const V44 = RND()*V43; let V45 = 0, V19 = 1, found=false, guard=0;
      while(!found && guard++ < 100){
        for(V19=1; V19<=V46; V19++){ V45 = 1/Math.sqrt(V3[V19]) + V45;
          if (V4[V19]!==V27) continue; if (V45>V44){ found=true; break; } }
      }
      S.C39[V29][V19] += 1; COLOR(V27*2+8,0);
      if (S.C31!==2){ W(' '+S.C2[V29]);
        if (V27>2) W(' city '); else if (V34tempHex<21) { W(' at'); NUM(V34HexC); NUM(V34HexR); } else W(' ');
        W('produces '+V8[V19]); }
      if (RND()>0.5) await BEEP();
    }
  }
  // produceItem needs hex coords for the "at C R" message
  let V34tempHex = 21, V34HexC = 0, V34HexR = 0;

  // ---- GOSUB 888: relationship decay among wealthy players ----
  function relationDecay(){ for(let a=1;a<=C5;a++){ if (S.C10[a]<V22) continue;
    for(let b=1;b<=C5;b++){ if (S.C10[b]<V22) continue;
      if (a!==b) S.C39[a][b+22] -= 1;
      if (S.C39[a][b+22] > V50*4+V51) S.C39[a][b+22] = V50*4+V51;
      if (S.C39[a][b+22] < V50*-5-V51*2) S.C39[a][b+22] = V50*-5-V51*2; } } }

  // ---- GOSUB 500: excess gpu converted to trade items ----
  async function excessGpu(){ let V30=1;
    for(V29=1;V29<=C5;V29++){ if (S.C15[V29][16]<550) continue;
      const V20 = IDIV(S.C15[V29][16]-500,50);
      for(let v33=1;v33<=V20;v33++){ if (RND()>S.C15[V29][16]/1000) continue;
        if (V30===1){ COLOR(11,0); PRN('Excess gpu converted to trade items:'); } V30=2;
        V27=1; V25=1; V34tempHex=21; await produceItem(); S.C15[V29][16]-=60; if (S.C12[V29]===4) S.C15[V29][16]-=10; } }
  }

  // ---- GOSUB 400: production for the Traders scenario ----
  async function produceTraders(){ for(V29=1;V29<=C5;V29++){ const V24 = (V13===0)?10:5; V25=1;
    for(let v28=1;v28<=V24;v28++){ V27=INT(RND()*3)+1; V34tempHex=21; await produceItem(); } } }

  // ---- GOSUB 703: production from map tokens and cities ----
  async function produceNormal(){ CLS(); COLOR(7,0,3); V34=0;
    for(let col=1;col<=S.C17;col++) for(let row=1;row<=S.C18;row++){
      const V39 = S.C7[col][row][1];
      if (!(V39===3||V39===5)){
        for(let V40=2;V40<=4;V40++){ if (S.C7[col][row][V40]<1) break;
          V29 = IDIV(S.C7[col][row][V40],1000); V25=1;
          if (V39===1||V39===2) V27=1; else if (V39===4) V27=2;
          const V41 = S.C15[V29][18] ? 0 : 0.1;
          if (RND() < V5[S.C12[V29]][3]*0.2/100 + V41 + 0.2){ V34tempHex=col; V34HexC=col; V34HexR=row; await produceItem(); } }
      }
      if (S.C7[col][row][5]>=1){ V29 = IDIV(S.C7[col][row][5],1000);
        if (V29>0 && S.C12[V29]!==4){ V27=3; V25=(MOD(S.C7[col][row][5],10))*(RND()+RND()+RND()+1); V34tempHex=21; await produceItem(); }
        else { S.C7[col][row][5]=0; } }
    }
    await excessGpu();
    if (S.C31!==2){ await BEEP(); await BEEP(); }
    relationDecay();
  }

  // ---- GOSUB 2270: make an offer (player V54). Returns value offered into V55 ----
  async function makeOffer(){ V55=0;
    for(let p=1;p<=C5;p++) for(let g=1;g<=V46;g++) V1[p][g]=0;
    if (!S.C15[V54][18]){ // computer auto-offer (2630)
      const V90=80; V65=0; V60=0;
      for(V29=1;V29<=V46;V29++){ const over=S.C39[V54][V29]>V12; const V92=over?V12:S.C39[V54][V29];
        V65 += V92*V92*V3[V29];
        if (over){ V1[V54][V29]=V12; V60+=V1[V54][V29]; V55+=V12*V12*V3[V29]; }
        else if (RND()*S.C39[V54][V29]*2>1 && S.C39[V54][V29]<3){ V60+=S.C39[V54][V29]; V1[V54][V29]=S.C39[V54][V29]; V55+=S.C39[V54][V29]*S.C39[V54][V29]*V3[V29]; }
        if (V55>V90 || V60>6) break; }
      FLUSH(); return;
    }
    // human offer UI (2310)
    COLOR(0,2); CLS(); LOCATE(25,1); W(' '+S.C2[V54]+' to make an offer....');
    LOCATE(1,1); W('Trade      '); TAB(39); LOCATE(2,1); W('item'); TAB(19);
    for(let g=1;g<=7;g++) W((S.C2[g]||'  ').slice(0,2)+' ');
    COLOR(11,0);
    const redraw = g => { LOCATE(g+2,1); W(LET(g)); W(STR$(V3[g])); W(' '+V8[g]); TAB(19);
      const V88 = S.C39[V54][g]>V12 ? V12*V12 : S.C39[V54][g]*S.C39[V54][g];
      if (S.C39[V54][g]>0){ LOCATE(g+2,13); printUsing('## ###',[S.C39[V54][g], V3[g]*V88]); } };
    for(let g=1;g<=21;g++) redraw(g);
    COLOR(0,2);
    for(;;){ LOCATE(24,1); W(' Which item offered? <cr> to end'); TAB(38); const k=await K();
      V68 = k.charCodeAt(0)-64; if (V68>21) continue;
      if (V68<=0){ if (k.charCodeAt(0)===13) break; else continue; }
      if (S.C39[V54][V68]<=0){ COLOR(12,0); LOCATE(24,1); W('You have no '+k); TAB(39); COLOR(10,0); await BEEP(); await BEEP(); await BEEP(); continue; }
      let V75; if (S.C39[V54][V68]===1) V75=1; else { LOCATE(24,1); W('How many?'); TAB(39); const q=await K(); V75=parseInt(q)||0; if(V75<1)V75=1; }
      if (S.C39[V54][V68]<V75) V75=S.C39[V54][V68]; if (V75>V12) V75=V12;
      V1[V54][V68]=V75; V55 += V75*V75*V3[V68];
      LOCATE(V68+2,12); W(''); redraw(V68); LOCATE(V68+2,V54*3+16); NUM(V1[V54][V68]); LOCATE(24,1); TAB(40); }
    FLUSH();
  }

  // ---- GOSUB 1580: a bid from player V29 on V54's offer. Fills V1[V29][*], sets V59 ----
  async function getBid(){
    if (S.C15[V29][18]){ // human bid UI (1600)
      S.C10[V29]=0; COLOR(0,3); CLS();
      LOCATE(1,1); COLOR(14,0); W(SPACE(20)+(S.C2[V54]||'').slice(0,8)+"'s offer"); TAB(40); W(' ');
      COLOR(10,0); LOCATE(25,1); W(' '+S.C2[V29]+' to bid....'); TAB(39); COLOR(0,3);
      V59=0;
      const redraw = g => { LOCATE(g+1,1); W(LET(g)); W(STR$(V3[g])); W(' '+V8[g]); TAB(19);
        const V74 = S.C39[V29][g]>V12 ? V12*V12 : S.C39[V29][g]*S.C39[V29][g];
        if (S.C39[V29][g]>0){ LOCATE(g+1,13); printUsing(' ## ###',[S.C39[V29][g], V3[g]*V74]); }
        if (V1[V54][g]>0){ LOCATE(g+1,32); NUM(V1[V54][g]); }
        S.C10[V29] = V3[g]*V74 + S.C10[V29]; };
      for(let g=1;g<=21;g++) redraw(g);
      LOCATE(23,16); NUM(S.C10[V29]);
      for(;;){ LOCATE(24,1); W('Which item to trade? <cr> to quit '); TAB(39); const k=await K();
        V68 = k.charCodeAt(0)-64; LOCATE(24,1); TAB(39);
        if (V68>21) continue;
        if (V68<=0){ if (k.charCodeAt(0)===13) break; else continue; }
        if (S.C39[V29][V68]<=0){ LOCATE(24,1); W('You have no '+k); TAB(39); await BEEP(); await BEEP(); continue; }
        let V75; if (S.C39[V29][V68]===1) V75=1; else { LOCATE(24,28); COLOR(10,0); W('How many?'); const q=await K(); COLOR(0,3); V75=parseInt(q)||0; if(V75<1) continue; }
        if (S.C39[V29][V68]<V75) V75=S.C39[V29][V68]; if (V75>V12) V75=V12;
        V1[V29][V68]=V75; V59 += V75*V75*V3[V68];
        LOCATE(V68+1,14); NUM(S.C39[V29][V68]-V75); TAB(26); NUM(V1[V29][V68]); LOCATE(24,1); TAB(39); }
      FLUSH(); return;
    }
    // computer bid (1960)
    let V76=0, V77=0;
    for(let g=1;g<=V46;g++){ let V79 = S.C39[V29][g]>V12 ? V12 : S.C39[V29][g]; V76 += V3[g]*V79*V79;
      let v = V1[V54][g]+V79; if (V1[V54][g]+V79>V12) v=V12; V77 += V3[g]*v*v; }
    const V80 = V77 + S.C39[V29][V54+22] - V76;
    V59=0;
    for(let V82=1;V82<=V46;V82++){ if (S.C39[V29][V82]===0) continue;
      if (V1[V54][V82]>0){ V1[V29][V82]=0; continue; }
      const V83 = RND(); let V84 = S.C39[V29][V82]+V83; if (V12<V84) V84=V12;
      if (V59 + V84*V84*V3[V82] > V80) continue;
      V59 += V84*V84*V3[V82]; V1[V29][V82]=INT(V84); }
  }

  // letter -> player index (GOSUB 1571)
  function letterToPlayer(ch){ for(let p=1;p<=C5;p++){ if ((S.C2[p]||'').charAt(0)===ch) return p; } return 0; }

  // ---- GOSUB 1030: a full round of trading ----
  async function tradeRound(){ V16=0;
    for(V54=1;V54<=C5;V54++){ if (S.C10[V54]<V22) continue;
      await makeOffer();
      if (V55===0){ if (!S.C15[V54][18]) continue;
        for(V29=1;V29<=C5;V29++){ if (S.C10[V29]<V22) continue; if (V29!==V54) S.C39[V29][V54+22] -= V50*2+V51; }
        CLS(); LOCATE(20,1); W(' '+S.C2[V54]+' makes no offer'); TAB(39); await BEEP(); await BEEP(); continue; }
      V57=0; V66=0;
      for(V29=1;V29<=C5;V29++){ if (S.C10[V29]<V22) continue; if (V29===V54) continue;
        await getBid();
        if (V59===0) S.C39[V54][V29+22] -= V50 + V60;
        if (V59===0 || S.C15[V54][18]) continue;
        // computer offerer evaluates bid
        let V61 = S.C39[V54][V29+22], V62 = 0;
        for(let g=1;g<=V46;g++){ let V64 = S.C39[V54][g]-V1[V54][g]+V1[V29][g]; if (V64>V12) V64=V12;
          V62 += V1[V29][g]; V61 += V64*V64*V3[g]; }
        S.C39[V54][V29+22] = S.C39[V54][V29+22] - V60 + V62;
        if (V61 - V65 <= V57) continue;
        V57 = V61 - V65; V66 = V29;
      }
      if (S.C15[V54][18]){ // human offerer picks
        if (V57>0){ /* bids exist displayed in getBid */ }
        COLOR(11,0); LOCATE(25,1); W(' '+S.C2[V54]+', whose bid will you accept?'); TAB(39); const k=await K();
        V68 = letterToPlayer(k);
        if (V68===V54){ LOCATE(24,1); COLOR(12,0); W("You can't bid with yourself. "); TAB(39); await BEEP(); V54--; continue; }
        if (V68>=1 && V68<=C5){ V66=V68; V57=1; }
        else { for(V29=1;V29<=C5;V29++){ if (V29!==V54 && S.C10[V54]>V22) S.C39[V29][V54+22] -= V50*2; } continue; }
      }
      COLOR(14,0); CLS(); LOCATE(12,3); W(' '+S.C2[V54]);
      if (V57>0) W(' accepts bid from '+S.C2[V66]); else W(' rejects all bids.'); TAB(39);
      for(let t=1;t<=3;t++) await BEEP();
      CLS(); if (V57===0) continue;
      for(let g=1;g<=V46;g++){ S.C39[V66][g] = S.C39[V66][g]-V1[V66][g]+V1[V54][g];
        S.C39[V54][g] = S.C39[V54][g]-V1[V54][g]+V1[V66][g]; }
      S.C39[V54][V66+22] += V50*V51; S.C39[V66][V54+22] += V50*2+V51; V16++;
    }
  }

  // ---- GOSUB 4910: arcana list row ----
  function arcanaRow(V20, V99, star){ LOCATE(V99+V20,1); if (star) W('*');
    LOCATE(V99+V20,3); W(LET(V20)+' '+V9[V20]); TAB(24); NUM(V11[V20][3]); W('  ');
    if (V11[V20][1]>0) W(LET(V11[V20][1])+' '); if (V11[V20][2]>0) W(LET(V11[V20][2])+' '); }

  // ---- GOSUB 5000: computer auto-select arcana (sets V38) ----
  function autoArcana(V19){ V38=0; let V41=0, V115=0;
    for(V115=1;V115<=C5;V115++) V10[V115]=S.C14[V115]-S.C10[V115];
    for(let V89=1;V89<=C5;V89++){ if (V10[V115] > V10[V19]*0.8) V41 += 0.15; } // V115 == C5+1 here (faithful quirk)
    if (S.C11[V19]===3) V41 += 0.5;
    if (RND() > 0.9 - C5*0.1 + V41) return;
    V38 = V95 + S.C12[V19] - 3;
    for(;;){ let V104=0;
      if (V11[V38][1]>0){ V104++; V5[V104][4]=V11[V38][1]; }
      if (V11[V38][2]>0){ V104++; V5[V104][4]=V11[V38][2]; }
      let restart=false;
      while(V104>0){ const V20=V5[V104][4]; V104--; let have=false;
        for(let q=1;q<=V93;q++){ if (S.C19[V19][q]===V20){ have=true; break; } }
        if (!have){ V38=V20; restart=true; break; }
        if (V11[V20][1]>0){ V104++; V5[V104][4]=V11[V20][1]; } }
      if (!restart) break;
    }
  }

  // ---- GOSUB 4000: arcana acquisition ----
  async function arcana(){ CLS(); const V99=3, V100=15;
    for(let V19=1;V19<=C5;V19++){
      if (S.C12[V19]<1 || S.C12[V19]===4) continue;
      if (S.C10[V19]>100 && S.C15[V19][18] && !V98) await PLAY('t180l16 mb o2fdea');
      if (S.C10[V19]<100) continue;
      buyLoop: for(;;){
        if (S.C19[V19][V93]!==0){ COLOR(12,0,7); CLS(); LOCATE(5,5); W(S.C2[V19]+' holds max arcana '); await BEEP(); break; }
        if (!S.C15[V19][18]){ autoArcana(V19); }
        else {
          COLOR(14,0,7); CLS(); LOCATE(1,5); W('Arcana Acquisition'); LOCATE(2,24); W('Cost  Prereqs'); COLOR(11,0);
          for(let V20=1;V20<=V95;V20++) arcanaRow(V20,V99,false);
          if (S.C12[V19]>=1 && S.C12[V19]<=3){ COLOR(12,0);
            // show prereq chain of the law-arcana
            let V20 = S.C12[V19]+V100; V5[1][4]=V11[V20][1]; V5[2][4]=V11[V20][2]; let V104=2; arcanaRow(V20,V99,false);
            while(V104>0){ V20=V5[V104][4]; V104--; if (V11[V20][1]>0){V104++;V5[V104][4]=V11[V20][1];} if (V11[V20][2]>0){V104++;V5[V104][4]=V11[V20][2];} arcanaRow(V20,V99,false); } }
          COLOR(10,0); for(let q=1;q<=V93;q++){ const V20=S.C19[V19][q]; if (V20===0) break; arcanaRow(V20,V99,true); }
          LOCATE(25,1); COLOR(9,0); W(S.C2[V19]); COLOR(10,0); W(', you have'); NUM(S.C10[V19]); W('available'); TAB(39);
          COLOR(10,0); LOCATE(22,1); W('Which to purchase? <cr> to end'); TAB(39);
          const k=await K(); LOCATE(23,1); TAB(39); LOCATE(24,1); TAB(39);
          V38 = k.charCodeAt(0)-64;
          if (V38<1 || V38>V95){ break; }
          let already=false; for(let q=1;q<=V93;q++){ if (S.C19[V19][q]===V38){ LOCATE(23,2); W('You already have '+V9[V38]); TAB(39); already=true; break; } }
          if (already) continue;
          // prereq check
          let V104=0; if (V11[V38][1]>0){V104++;V5[V104][4]=V11[V38][1];} if (V11[V38][2]>0){V104++;V5[V104][4]=V11[V38][2];}
          let missing=0; while(V104>0){ const V20=V5[V104][4]; V104--; let have=false;
            for(let q=1;q<=V93;q++){ if (S.C19[V19][q]===V20){ have=true; break; } }
            if (!have){ COLOR(10,0); LOCATE(23,2); W('You need '+V9[V20]+' before '); TAB(39); LOCATE(24,2); W('you can buy '+V9[V38]); TAB(39); missing=1; break; }
            if (V11[V20][1]>0){V104++;V5[V104][4]=V11[V20][1];} if (V11[V20][2]>0){V104++;V5[V104][4]=V11[V20][2];} }
          if (missing) continue;
        }
        // ---- 4290 purchase execution ----
        if (V38===0) break;
        if (V11[V38][3] > S.C10[V19]){ if (!S.C15[V19][18]) break; LOCATE(23,2); W(V9[V38]+' costs'); NUM(V11[V38][3]); TAB(39); continue; }
        let slot=0; for(let q=1;q<=V93;q++){ if (S.C19[V19][q]===0){ slot=q; break; } }
        if (slot===0) break;
        S.C19[V19][slot]=V38;
        if (V38===4) S.C32[V19]+=10000; if (V38===6) S.C32[V19]+=1000; if (V38===11) S.C32[V19]+=100; if (V38===7) S.C32[V19]+=10; if (V38===9) S.C32[V19]+=1;
        if (S.C15[V19][18]){ COLOR(10,0); LOCATE(23,1); W(' You just purchased '+V9[V38]); TAB(39); await BEEP(); await BEEP(); await BEEP(); }
        else { CLS(); LOCATE(10,5); W(S.C2[V19]+' purchases '+V9[V38]); await BEEP(); await BEEP(); }
        // deduct cost from goods (4320)
        let V110 = V11[V38][3];
        for(let g=1;g<=21;g++){ if (S.C39[V19][g]<1) continue;
          let V111=0; const V112=S.C39[V19][g]; for(let t=1;t<=V112;t++){ V111++; if (V3[g]*V111*V111>=V110) break; }
          V110 = -(V3[g]*V111*V111 - V110); S.C39[V19][g] -= V111; if (V110<1) break; }
        S.C10[V19]=0; for(let g=1;g<=21;g++) S.C10[V19] += S.C39[V19][g]*S.C39[V19][g]*V3[g];
        if (!(S.C10[V19]>100 && S.C19[V19][V93]===0)) break; // 4440 loop condition
      }
    }
  }

  // ---- GOSUB 9000: standings (and Traders-scenario win) ----
  async function standings(){ SCREEN(0); COLOR(14,0); CLS(); let V118=0; const V7=arr(7); let V123=0;
    for(let p=1;p<=C5;p++) V7[p]=0;
    LOCATE(1,2); W('Standings at end of round'); NUM(V13);
    for(let g=1;g<=21;g++) for(let p=1;p<=C5;p++){ if (S.C39[p][g]===0) continue;
      if (S.C39[p][g]>V12) S.C39[p][g]=V12; V7[p]+=S.C39[p][g]*S.C39[p][g]*V3[g]; }
    for(let p=1;p<=C5;p++){ COLOR(S.C15[p][18]?14:10,0); LOCATE(p*2+3,1); NUM(p); TAB(4); NUM(V7[p]); TAB(10); W(S.C2[p]);
      let V122 = INT(V7[p]*35/1000)+1; if (V122>37) V122=37;
      COLOR(0, S.C15[p][18]?5:3); LOCATE(p*2+4,2); W(STRING(V122,178));
      if (V122<37){ COLOR(10,0); W('/'); }
      if (V7[p]>=1000 && V7[p]>=V118){ V118=V7[p]; V123=p; } }
    COLOR(10,0);
    if (V118===0){ LOCATE(24,1); W('Press any key....'); TAB(39); await K(); return; }
    LOCATE(22,4); COLOR(22,0); W(' '+S.C2[V123]+' wins '); await K(); return 'WIN';
  }

  // ========================= main flow =========================
  if (S.C31===2) await produceTraders(); else await produceNormal();
  CLS();
  for(;;){
    V14=0; computeValues();
    if (V15<2 && S.C31!==2) break;       // 301
    V13++;
    await tradeRound();                   // 304
    if (S.C31===2){ computeValues(); const r = await standings(); if (r==='WIN'){ return null; }
      if (S.C31===2) { await produceTraders(); CLS(); continue; } }
    if (V16!==0){ CLS(); LOCATE(5,5); W('Another round of trading?'); const k=await K(); if (k==='Y'||k==='y') continue; }
    break;
  }
  V14=1; computeValues();
  await arcana();
  CLS(); return 'scribe';
};
