"use strict";
//=====================================================================================
//  SCRIBE.EXE — disasters, population/city adjustment, alliances
//=====================================================================================
PROG.scribe = async function(){
  const C5 = S.C5;
  const FNX1 = (a,b)=> (a<1)||(a>S.C17)||(b<1)||(b>S.C18);
  // ---- tables (GOSUB 2550) ----
  S.C3 = INT(RND());                 // consume one RND (C3%=RND -> 0)
  const V12 = arr2(4,11);
  { const dat=[15,-15,-10,15,15, 5,-5,25,25,-5, -10,-10,15,-10,0, 10,15,15,5,-15]; let k=0;
    for(let i=1;i<=4;i++) for(let j=1;j<=5;j++) V12[i][j]=dat[k++]; }
  const V18 = arr2(5,3);
  { const dat=[0,0,99, 90,4,6, 90,4,6, 60,1,10, 70,3,8, 0,0,99]; let k=0;
    for(let i=0;i<=5;i++) for(let j=1;j<=3;j++) V18[i][j]=dat[k++]; }
  const V18L = arr(7);               // V18%(player,4) terrain-limit loss accumulator
  const V22 = [0,'famine','plague','civil war','insurrection','earthquake'];
  const V21 = [0,'theocracy','oligarchy','utopia','khanate'];
  const V9 = [0,-1,0,1,-1,0,1,-1,0,1];
  const V10 = [0,1,2,1,0,0,0,-1,-2,-1];
  const V25mach = 0;
  let V26 = 19;                       // message row in SCREEN 1
  let V115 = 0;                       // gbl loaded flag
  const V2 = arr(7);                  // city losses per player this disaster
  const V14 = arr(30), V15 = arr(30), V11 = arr(5);

  function putHexG(col,row){ let x=col*16-16, y=row*12-12; if (!ODD(row) && S.C17>col) x+=7; if (S.C29) d.put(x,y,S.C29); }
  function bloadOnce(){ if (!V115){ V115=1; BLOAD_GBL(); } }

  // ---- GOSUB 2062: adjust disaster probability by law resistance + arcana ----
  function resist(V28,V68,V69){ V69 = (1 - V12[S.C12[V28]][V68]/100) * V69;
    if (V68===2) V69 = (1 - IDIV(MOD(S.C32[V28],10000)*0.1,1000)) * V69;
    if (V68===5) V69 = (1 - IDIV(S.C32[V28],10000)*0.1) * V69;
    if (V68===1) V69 = (1 - IDIV(MOD(S.C32[V28],1000)*0.1,100)) * V69;
    return V69; }

  // ---- GOSUB 1810: reduce populations in a hex ----
  function reducePop(V53,V54,V68,V69){ for(let V36=2;V36<=4;V36++){ if (S.C7[V53][V54][V36]<1) continue;
      const V28 = IDIV(S.C7[V53][V54][V36],1000); if (S.C38[V28]<1) continue;
      const p = resist(V28,V68,V69); let V89 = MOD(S.C7[V53][V54][V36],100); if (V89<1) continue;
      for(let i=1;i<=V89;i++){ if (RND()>p) continue; S.C7[V53][V54][V36]--; S.C9[V28]--; V18L[V28]++; }
      if (MOD(S.C7[V53][V54][V36],100)<1) S.C7[V53][V54][V36]=0; } }

  // ---- GOSUB 1960: reduce / revolt a city in a hex ----
  function reduceCity(V53,V54,V68,V69){ if (S.C7[V53][V54][5]===0) return;
    const p = resist(IDIV(S.C7[V53][V54][5],1000),V68,V69); if (RND()>p) return;
    const V28 = IDIV(S.C7[V53][V54][5],1000); if (S.C38[V28]<1) return;
    let V36; for(V36=2;V36<=4;V36++){ if (S.C7[V53][V54][V36]===0 || IDIV(S.C7[V53][V54][V36],1000)===V28) break; }
    if (V36>4) V36=4;
    const V91 = INT(RND()*4)+1;
    S.C7[V53][V54][V36] = V28*1000 + MOD(S.C7[V53][V54][V36],100) + V91;
    S.C7[V53][V54][5]=0; S.C9[V28]+=V91; S.C13[V28]--; V18L[V28] += -V91+6; V2[V28]++; }

  // ---- GOSUB 9902: civil war at a hex for player V28 ----
  function civilWar(V50,V51,V28){
    for(let V36=2;V36<=4;V36++){ if (IDIV(S.C7[V50][V51][V36],1000)!==V28) continue;
      for(let V134=V50-1;V134<=V50+1;V134++) for(let V135=V51-1;V135<=V51+1;V135++){ if (FNX1(V134,V135)) continue;
        for(let V136=2;V136<=4;V136++){ const V137=IDIV(S.C7[V134][V135][V136],1000);
          if (S.C15[V28][V137+8]>0 && S.C12[V28]!==4 && S.C12[V137]!==4) continue;
          if (V137===V28 || V137===0) continue;
          const V37=MOD(S.C7[V50][V51][V36],100); S.C7[V50][V51][V36]=V137*1000+V37;
          S.C9[V28]-=V37; S.C9[V137]+=V37; V18L[V28]+=V37; V18L[V137]-=V37;
          putHexG(V50,V51); return; } } }
    if (IDIV(S.C7[V50][V51][5],1000)!==V28) return;
    for(let V134=V50-1;V134<=V50+1;V134++) for(let V135=V51-1;V135<=V51+1;V135++){ if (FNX1(V134,V135)) continue;
      for(let V136=2;V136<=4;V136++){ const V137=IDIV(S.C7[V134][V135][V136],1000); // BASIC 10016 omits \1000 (a bug that stores a garbage owner and crashes with "Subscript out of range"); fixed here
        if (V137===V28 || V137===0) continue;
        S.C7[V50][V51][5]=V137*1000+1; S.C13[V28]--; if (S.C12[V137]!==4) S.C13[V137]++; V2[V28]++; if (S.C12[V137]!==4) V2[V137]--;
        putHexG(V50,V51); return; } }
  }

  // ---- GOSUB 8050: city-site spacing check ----
  function siteCheck(V50,V51){ let V52=0;
    for(let a=V50-2;a<=V50+2;a++) for(let b=V51-2;b<=V51+2;b++){ if (a===V50&&b===V51) continue;
      if (a<0||a>S.C17||b<0||b>S.C18) continue; if (Math.abs(V50-a)+Math.abs(V51-b)>3) continue;
      if (S.C7[a][b][5]>1000){ V52=1; return V52; } } return V52; }

  // ===================== GOSUB 1120: disasters =====================
  async function disasters(){
    if (S.C27+2 > S.C20) return;           // 1150 no disasters early
    SCREEN(1); COLOR(Math.abs(S.C21),Math.abs(S.C22));
    for(let V88=1; V88<=S.C27; V88++){
      for(let p=1;p<=C5;p++){ V18L[p]=0; V2[p]=0; }
      let V60=0; const V4=[0,0,0,0,0,0];
      if (S.C27/10+RND() < 0.6) continue;   // 1160
      bloadOnce();
      const V61 = RND(); let V68=0;
      if (V61<=0.23 && !V4[1]){ // famine
        V68=1; V4[1]=-1;
        famine: for(;;){ V60++; if (V60>200) break;
          const V62=INT(RND()*S.C17)+1, V63=INT(RND()*S.C18)+1;
          if (S.C7[V62][V63][1]>2 || S.C7[V62][V63][2]===0) continue;
          const V65=(RND()+RND()+RND())*(S.C27+1)*0.5, V64=(RND()+RND()+RND())*S.C27*0.5;
          for(let V53=Math.round(V62-V65);V53<=V62+V65;V53++) for(let V54=Math.round(V63-V64);V54<=V63+V64;V54++){
            if (FNX1(V53,V54)) continue; if (S.C7[V53][V54][1]>4) continue;
            if (S.C7[V53][V54][2]>0) reducePop(V53,V54,1,0.5);
            if (S.C7[V53][V54][5]>0) reduceCity(V53,V54,1,0.6);
            putHexG(V53,V54); }
          break famine; }
      } else if (V61<=0.45 && !V4[2]){ // plague
        V68=2; V4[2]=-1; LOCATE(19,1); W(V22[2]); TAB(39);
        let V62,V63; do { V62=INT(RND()*S.C17)+1; V63=INT(RND()*S.C18)+1; } while(S.C7[V62][V63][2]===0);
        V11[1]=INT(RND()*9)+1;
        for(let V71=2;V71<=4;V71++){ let g=0; do { V11[V71]=INT(RND()*9)+1; g++; let bad=false;
          for(let j=1;j<V71;j++){ if (V11[j]===V11[V71]||V11[V71]===5) bad=true; } if(!bad) break; } while(g<=20); }
        let V44=1; V14[1]=V62; V15[1]=V63;
        for(let V74=1;V74<=V44;V74++){ if (V14[V74]<=0) continue;
          V14[V74]=-V14[V74]; const V53=Math.abs(V14[V74]), V54=V15[V74];
          putHexG(V53,V54); reducePop(V53,V54,2,0.5); reduceCity(V53,V54,2,0.8);
          for(let V71=1;V71<=5;V71++){ const nc=(V9[V11[V71]]||0)+V53, nr=(V10[V11[V71]]||0)+V54;
            if (FNX1(nc,nr)) continue; let dup=false; for(let q=1;q<=V44;q++){ if (Math.abs(V14[q])===nc&&V15[q]===nr){dup=true;break;} } if(dup) continue;
            if (S.C7[nc][nr][2]===0 && S.C7[nc][nr][5]===0) continue;
            V44++; if (V44>30){ V44=30; break; } V14[V44]=nc; V15[V44]=nr; }
          V74=0; } // restart scan for unvisited (V14>0)
      } else if (V61<=0.65 && !V4[3]){ // civil war
        V68=3; V4[3]=-1; let V62,V63,g=0;
        do { V60++; if (V60>100) break; V62=INT(RND()*S.C17)+1; V63=INT(RND()*S.C18)+1; } while(S.C7[V62][V63][2]===0 && ++g<300);
        const V28=IDIV(S.C7[V62][V63][2],1000); const V69=resist(V28,3,0.5);
        for(let V50=V62-S.C27-2;V50<=V62+S.C27+2;V50++) for(let V51=V63-S.C27-2;V51<=V63+S.C27+2;V51++){
          if (RND()>V69 || FNX1(V50,V51)) continue; civilWar(V50,V51,V28); }
      } else if (V61<=0.8 && !V4[4]){ // insurrection
        V68=4; V4[4]=-1; let V28=0;
        for(let t=0;t<9;t++){ V28=INT(RND()*C5)+1; if (S.C38[V28]>0 && S.C13[V28]>0) break; }
        outer: for(let V53=1;V53<=S.C17;V53++) for(let V54=1;V54<=S.C18;V54++){
          if (IDIV(S.C7[V53][V54][5],1000)!==V28) continue;
          reduceCity(V53,V54,4,0.9); putHexG(V53,V54); break outer; }
      } else if (!V4[5]){ // earthquake
        V68=5; V4[5]=-1; let V62,V63,g=0;
        do { V62=INT(RND()*S.C17)+1; V63=INT(RND()*S.C18)+1; } while(S.C7[V62][V63][1]!==4 && ++g<400);
        for(let V53=V62-1;V53<=V62+1;V53++) for(let V54=V63-1;V54<=V63+1;V54++){ if (FNX1(V53,V54)) continue;
          putHexG(V53,V54); if (S.C7[V53][V54][2]>0) reducePop(V53,V54,5,0.8); if (S.C7[V53][V54][5]>0) reduceCity(V53,V54,5,0.7); }
      }
      // report
      d.line(0,144,319,199,0,true);
      LOCATE(18,1); W(V22[V68]||''); TAB(39);
      let V86=0; for(let p=1;p<=C5;p++){ V86 = Math.abs(V18L[p])+Math.abs(V2[p])+V86;
        if (V18L[p]>0 || V2[p]>0){ LOCATE(p+18,11); W(S.C2[p]+' lost'); NUM(V18L[p]); }
        if (V18L[p]<0 || V2[p]<0){ LOCATE(p+18,11); W(S.C2[p]+' gained'); NUM(Math.abs(V18L[p])); }
        if (V2[p]===1||V2[p]===-1) W(' 1 city'); else if (V2[p]>1||V2[p]<-1){ NUM(Math.abs(V2[p])); W('cities'); } }
      if (V86===0){ LOCATE(20,5); W('No losses'); TAB(39); }
      await K();
    }
  }

  // ===================== GOSUB 730: city build (called from pop phase) =====================
  function tryBuildCity(col,row,V36,V28,V34,msgRow){
    const V37 = MOD(S.C7[col][row][V36],100);
    if (V37<V34) return msgRow;
    if (S.C9[V28]-V34 < S.C13[V28]*2+2) return msgRow;
    if (S.C13[V28]>=9) return msgRow;
    for(let V48=2;V48<=4;V48++){ const V49=IDIV(S.C7[col][row][V48],1000);
      if (V49===0||V49===V28) continue; if (S.C15[V28][V49+8]<1 || S.C12[V49]===4) return msgRow; }
    if (siteCheck(col,row)){ LOCATE(msgRow,1); COLOR(V28+8,0); W(S.C2[V28]+' city site too near others'); TAB(39);
      msgRow++; if (msgRow>25){ msgRow=3; } return msgRow; }
    if (S.C7[col][row][5]<1) S.C7[col][row][5]=V28*1000;
    else if (IDIV(S.C7[col][row][5],1000)!==V28 || MOD(S.C7[col][row][5],10)>1) return msgRow;
    LOCATE(msgRow,1); COLOR(V28+8,0); W(S.C2[V28]+' builds ');
    S.C7[col][row][5]++; S.C13[V28]++; S.C9[V28]-=V34; S.C7[col][row][V36]-=V34;
    if (MOD(S.C7[col][row][5],10)===2){ S.C13[V28]--; W('major '); }
    else if (S.C7[col][row][1]===1){ W('port '); if (S.C24<20){ S.C24++; S.C23[S.C24][1]=V28; S.C23[S.C24][2]=col*100+row; } } // original DIM C23%(20,2) has no guard and would hit "Subscript out of range" past 20 ports; capped here
    W('city in'); NUM(row); NUM(col); TAB(39);
    msgRow++; if (msgRow>25) msgRow=3;
    return msgRow;
  }

  // ===================== GOSUB 260: population adjustment =====================
  async function population(){
    SCREEN(0); WIDTH(40); COLOR(10,0,3); CLS();
    for(let p=1;p<=C5;p++) V18L[p]=0;
    let V29=3; LOCATE(1,1); W('Population adjustment phase'); TAB(39);
    for(let col=1;col<=S.C17;col++) for(let row=1;row<=S.C18;row++){
      if (S.C7[col][row][1]>4) continue;
      LOCATE(V29,1);
      const V34 = V18[S.C7[col][row][1]][3], V35 = V18[S.C7[col][row][1]][2];
      for(let V36=2;V36<=4;V36++){ if (S.C7[col][row][V36]<1) break;
        const V28 = IDIV(S.C7[col][row][V36],1000); let V37 = MOD(S.C7[col][row][V36],100);
        if (V37<=0){ S.C7[col][row][V36]=0; continue; }
        if (S.C12[V28]!==4) V29 = tryBuildCity(col,row,V36,V28,V34,V29);
        V37 = MOD(S.C7[col][row][V36],100);
        if (V37>V35){ S.C7[col][row][V36]=V28*1000+V35; S.C9[V28]=S.C9[V28]-V37+V35; V18L[V28]=V18L[V28]-V35+V37; } }
      if (S.C7[col][row][5]>=1){ const V38 = IDIV(S.C7[col][row][5],1000);
        if (S.C38[V38]<1){ S.C7[col][row][5]=0; }
        else if (RND()>0.7 || S.C13[V38]*2<S.C9[V38]){ // city survives: consolidate stacks under owner
          for(let V36=2;V36<=4;V36++){ const V28=IDIV(S.C7[col][row][V36],1000); const V37=MOD(S.C7[col][row][V36],100);
            if (V28===0||V37===0){ if (V37===0) S.C7[col][row][V36]=0; continue; }
            if (V28!==V38){ S.C7[col][row][V36]=0; V18L[V28]+=V37; S.C9[V28]=S.C9[V28]-V37+1; }
            else { S.C7[col][row][V36]=V38*1000+1; V18L[V38]+=V37-1; S.C9[V38]=S.C9[V38]-V37+1; }
            if (V37===0) S.C7[col][row][V36]=0; }
        } else { // city reduced
          S.C7[col][row][5]=0; S.C13[V38]--; const V39=INT(RND()*5); S.C9[V38]+=V39;
          V29++; if (V29>25) V29=3; LOCATE(V29,1); V29++; COLOR(V38+8,0); W(S.C2[V38]+' city reduced ');
          for(let V36=2;V36<=4;V36++){ if (S.C7[col][row][V36]/100===V38){ S.C7[col][row][V36]+=V39; break; }
            if (S.C7[col][row][V36]/100===0){ S.C7[col][row][V36]=V38*1000+V39; break; } } } }
      // sort stacks 2,3,4 descending by count, clear slot 4
      let V40=MOD(S.C7[col][row][2],100),V41=MOD(S.C7[col][row][3],100),V42=MOD(S.C7[col][row][4],100);
      const SW=(i,j)=>{ const t=S.C7[col][row][i]; S.C7[col][row][i]=S.C7[col][row][j]; S.C7[col][row][j]=t; };
      if (V40<V41){ SW(2,3); const t=V40;V40=V41;V41=t; }
      if (V40<V42){ SW(2,4); }
      if (V41<V42){ SW(3,4); }
      S.C7[col][row][4]=0;
    }
    for(let p=1;p<=C5;p++){ if (V18L[p]<1) continue; LOCATE(V29,1); COLOR(p+8,0); W(S.C2[p]+' lost'); NUM(V18L[p]); W('to terrain limits'); TAB(39); V29++; if (V29>25) V29=3; }
    // compact ports
    let V44b=0; for(let i=1;i<=S.C24;i++){ S.C23[i][1]=Math.abs(S.C23[i][1]); if (S.C23[i][1]<=0) continue;
      V44b++; S.C23[V44b][1]=S.C23[i][1]; S.C23[V44b][2]=S.C23[i][2]; } S.C24=V44b;
    LOCATE(25,25); W(' <waiting>'); TAB(39); await K();
  }

  // ===================== GOSUB 5000: alliances =====================
  // helper GOSUB 6000
  function alliedFlag(V44){ if (S.C12[V44]===4) return 0;
    for(let q=1;q<=C5;q++){ if (S.C12[q]===4 && S.C38[q]>0) continue; if (S.C15[V44][q+8]>0) return -1; } return 0; }
  async function alliances(){
    SCREEN(0); WIDTH(40);
    let V92=0; const V8=arr(60); const V7=arr(7);
    let V93=0; for(let p=1;p<=C5;p++){ if (S.C38[p]<1) continue; V7[p]=alliedFlag(p); if (!V7[p]) V93++; }
    if (V93<2){ await allianceWrap(V8,V92); return; }
    // phase 1 proposals
    COLOR(15,1,0); CLS();
    for(let V28=1;V28<=C5;V28++){ if (S.C38[V28]<1||S.C12[V28]===4||V7[V28]) continue;
      if (!S.C15[V28][18]){ // computer propose (GOSUB 5560)
        if (RND()>0.2) continue; let V35=0,V107=0;
        for(let V97=1;V97<=C5;V97++){ if (S.C38[V97]<1||S.C12[V97]===4) continue;
          const h=S.C25[V28]; let V109=0;
          if (h===1){ if (S.C15[V28][V97]>S.C15[V97][V28]*3) continue; V109 = S.C38[V97]>S.C38[V28]?S.C38[V97]-S.C38[V28]:0; if (V109>V35){V35=V109;V107=V97;} }
          else if (h===2){ if (S.C15[V28][V97]>S.C15[V97][V28]*2) continue; V109 = S.C38[V97]<S.C38[V28]?S.C38[V28]-S.C38[V97]:0; if (V109>V35&&V109<4){V35=V109;V107=V97;} }
          else { if (S.C15[V28][V97]>S.C15[V97][V28]*RND()) continue; let V110=C5/3; if(V110<2)V110=2; V109 = S.C38[V97]>V110?C5-S.C38[V97]:0; if (V109>V35){V35=V109;V107=V97;} } }
        if (V35!==0){ V92++; V8[V92]=V28*10+V107; }
      } else { // human propose
        COLOR(15,1,0); CLS(); LOCATE(3,5); W('Alliance Phase 1: Proposals  ');
        LOCATE(5,5); W(S.C2[V28]+', you may seek '); LOCATE(6,10); W('alliances with:'); TAB(39);
        for(let V97=1;V97<=C5;V97++){ if (S.C38[V97]<1||V28===V97||S.C12[V97]===4||V7[V97]) continue;
          LOCATE(V97+7,5); W(S.C2[V97]); if (!S.C15[V97][18]) W(', '+S.C26[S.C25[V97]]); if (S.C12[V97]>0) W(', '+V21[S.C12[V97]]); }
        LOCATE(20,5); W('To propose alliance, enter'); TAB(39); LOCATE(21,5); W('first letter of name'); TAB(39);
        const k=await K(); if (k!=='0'){ for(let V97=1;V97<=C5;V97++){ if (V97===V28||(S.C2[V97]||'').charAt(0)!==k||V7[V97]) continue; V92++; V8[V92]=V28*10+V97; } }
      }
    }
    if (V92===0){ CLS(); LOCATE(5,2); W('No proposals made for alliances'); for(let t=1;t<=3;t++) await BEEP(); await allianceWrap(V8,0); return; }
    // phase 2 acceptance
    CLS();
    for(let V28=1;V28<=C5;V28++){ V7[V28]=alliedFlag(V28); if (S.C38[V28]<1||S.C12[V28]===4||V7[V28]) continue;
      if (!S.C15[V28][18]){ // computer accept (GOSUB 5770)
        for(let V46=1;V46<=V92;V46++){ if (MOD(V8[V46],10)!==V28) continue;
          const V97=IDIV(Math.abs(V8[V46]),10); const fa=alliedFlag(V97), fb=alliedFlag(V28);
          if (V97===V28 || fb || fa) continue;
          const V112 = S.C15[V97][18]?0.5:0.9; const h=S.C25[V28];
          if (h===1){ if (S.C38[V97]-1>S.C38[V28] || RND()>V112) V8[V46]=-Math.abs(V8[V46]); }
          else if (h===2){ if (S.C38[V97]>S.C38[V28]-1 || RND()>V112) V8[V46]=-Math.abs(V8[V46]); }
          else { let V110=C5/3; if(V110<2)V110=2; if (S.C38[V97]>V110 || RND()>V112) V8[V46]=-Math.abs(V8[V46]); } }
      } else { // human accept
        COLOR(0,7,0); CLS(); LOCATE(3,5); W('Alliance Phase 2: Acceptance');
        LOCATE(6,5); W(S.C2[V28]); LOCATE(7,5); W(' Messengers bring alliance'); LOCATE(8,5); W(' proposals from:');
        let V100=0; for(let V44=1;V44<=V92;V44++){ if (V8[V44]<1) continue; if (MOD(V8[V44],10)!==V28) continue;
          const V97=IDIV(V8[V44],10); LOCATE(V97+8,10); W(S.C2[V97]); V100++; }
        if (V100===0) continue;
        LOCATE(21,5); W('To accept an alliance, enter'); TAB(39); LOCATE(22,5); W('first letter of name'); TAB(39);
        const k=await K(); if (k==='0') continue;
        let V97=0; for(let q=1;q<=C5;q++){ if (q!==V28 && (S.C2[q]||'').charAt(0)===k && !V7[q]){ V97=q; break; } }
        if (V97===0) continue;
        for(let V104=1;V104<=V92;V104++){ if (IDIV(V8[V104],10)===V97){ V8[V104]=-Math.abs(V8[V104]); break; } }
      }
    }
    // resolve
    for(let V46=1;V46<=V92;V46++){ if (S.C38[V46]<1 || V8[V46]>0) continue;
      const V28=IDIV(Math.abs(V8[V46]),10), V97=MOD(Math.abs(V8[V46]),10);
      const fa=alliedFlag(V28), fb=alliedFlag(V97);
      if (fa || fb){ V8[V46]=Math.abs(V8[V46]); continue; }
      if (V28===V97) continue;
      S.C15[V28][V97+8]=1; S.C15[V97][V28+8]=1; V7[V28]=-1; V7[V97]=-1; }
    // phase 3 results
    if (V92>0){ COLOR(15,0,1); CLS(); LOCATE(3,5); W('Alliance Phase 3: Results');
      for(let V44=1;V44<=V92;V44++){ const V28=IDIV(Math.abs(V8[V44]),10), V97=MOD(Math.abs(V8[V44]),10);
        if (V28===V97) continue; LOCATE(V28+5,6); W(S.C2[V97]);
        if (V8[V44]>0 && S.C15[V28][V97+8]!==1) W(' rejected '); else W(' accepted '); W(S.C2[V28]); TAB(39); }
      await K(); }
    await allianceWrap(V8,V92);
  }
  // GOSUB 9000 + 9500
  async function allianceWrap(V8,V92){
    // 9000 break checks
    for(let p=1;p<=C5;p++){ if (S.C38[p]>0) continue; for(let q=1;q<=C5;q++){ S.C15[p][q+8]=0; S.C15[q][p+8]=0; } }
    for(let a=1;a<=C5-1;a++) for(let b=a;b<=C5;b++){ if (S.C12[a]===4||S.C12[b]===4||a===b||S.C15[a][b+8]<2) continue;
      await breakCheck(a,b); if (S.C15[a][b+8]<2) continue; await breakCheck(b,a); }
    // 9500 history + increment
    CLS(); LOCATE(2,5); W('Alliance history'); LOCATE(4,1);
    for(let a=1;a<=C5-1;a++){ if (S.C12[a]===4||S.C38[a]<1) continue;
      for(let b=a;b<=C5;b++){ if (S.C12[b]===4||S.C38[b]<1) continue; if (S.C15[a][b+8]<1) continue;
        W(SPACE(3)); W(S.C2[a]+' - '+S.C2[b]); const n=S.C15[a][b+8]; if (n===1) W(' 1 round'); else { NUM(n); PRN('rounds'); } } }
    await BEEP(); await BEEP();
    for(let a=1;a<=C5;a++) for(let b=1;b<=C5;b++){ if (S.C12[a]===4||S.C12[b]===4||a===b||S.C15[a][b+8]<1) continue; S.C15[a][b+8]++; }
  }
  // GOSUB 9200
  async function breakCheck(V71,V28){ COLOR(12,0,1); CLS(); let doBreak=false;
    if (!S.C15[V71][18]){ S.C25[V71]=Math.abs(S.C25[V71]); const h=S.C25[V71];
      if (h===1){ if (S.C38[V28]<S.C38[V71] && RND()>0.8) doBreak=true; }
      else if (h===2){ if (S.C38[V28]+1<=S.C38[V71] && RND()>0.9) doBreak=true; }
      else { let V110=C5/3; if(V110<2)V110=2; if (S.C38[V28]<V110 && RND()>0.8499999) doBreak=true; }
    } else { LOCATE(10,4); W(S.C2[V71]+', do you wish to continue   '); LOCATE(11,4); W('alliance with '+S.C2[V28]+'? (Y/N)    '); const k=await K(); if (k==='N') doBreak=true; }
    if (doBreak){ LOCATE(15,5); W(S.C2[V71]+' breaks with '+S.C2[V28]);
      S.C15[V71][V28+8]=0; S.C15[V28][V71+8]=0; S.C15[V28][V71]+=20; await BEEP(); } }

  // ========================= main flow =========================
  await disasters();
  await population();
  if (S.C30) await alliances();
  return 'scribe2';
};
