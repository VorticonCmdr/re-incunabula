"use strict";
//=====================================================================================
//  IBATTLE.EXE — battle resolution
//=====================================================================================
PROG.ibattle = async function(){
  const C5 = S.C5;
  const V1 = [0,10,0,-10,20];                 // law combat modifiers
  const V6 = arr2(5,3);
  { const dat=[0,0,99, 90,4,6, 90,4,6, 60,1,10, 70,3,8, 0,0,99]; let k=0; for(let i=0;i<=5;i++) for(let j=1;j<=3;j++) V6[i][j]=dat[k++]; }
  const V2 = arr2(7,40);                      // kills matrix
  const V3d = [0,-1,0,1,-1,0,1,-1,0,1];
  const V3r = [0,1,2,1,0,0,0,-1,-2,-1];
  randomize(S.C3);
  SCREEN(1); COLOR(S.C21,S.C22); BLOAD_GBL();
  function enemy(a,b){ if (S.C12[a]===4 || S.C12[b]===4) return true;
    if (S.C15[b][a+8]>0 || S.C15[a][b+8]>0) return false; return true; }
  function putHexG(col,row){ let x=col*16-16, y=row*12-12; if (!ODD(row) && S.C17>col) x+=7; if (S.C29) d.put(x,y,S.C29); }
  let V21 = 19;
  function msgRow(){ if (V21>24) V21=19; V21++; }

  d.line(0,144,319,199,0,true); await PLAY('mf'); LOCATE(25,1); W('Battle phase'); TAB(39);
  V21 = 20;

  // GOSUB 5600 — sacked city loses trade goods to the sacker
  function stealGoods(V51,V24){ let V59=0; for(let g=1;g<=21;g++) V59+=S.C39[V51][g];
    if (V59<2) return; let V60=V59/(Math.abs(S.C13[V51])+1)+1; if (S.C12[V24]===4) V60*=(RND()+1);
    if (V59-2<V60) V60=V59-2; if (V60<1) return;
    for(let i=1;i<=V60;i++){ let g=INT(RND()*21), guard=0; do { g++; if (g>21) g=1; guard++; } while (S.C39[V51][g]<1 && guard<=21);
      if (S.C39[V51][g]>=1){ S.C39[V51][g]--; S.C39[V24][g]++; } } }

  // GOSUB 6000 — compact stacks 2,3
  function compact(V19,V18){ for(let V25=2;V25<=3;V25++){ if (MOD(S.C7[V19][V18][V25],100)>0 || MOD(S.C7[V19][V18][V25+1],100)===0) continue;
    S.C7[V19][V18][V25]=S.C7[V19][V18][V25+1]; S.C7[V19][V18][V25+1]=0; } }

  // combat at a hex
  async function combat(V19,V18){
    let again=true;
    while(again){ again=false;
      let V29=0, V30=0, V31=0; const V34=IDIV(S.C7[V19][V18][5],1000);
      for(let V25=2;V25<=4;V25++){ const own=IDIV(S.C7[V19][V18][V25],1000); V29+=MOD(S.C7[V19][V18][V25],100); if (own>0) V30++; if (S.C12[own]===4) V31=-1; }
      let V35=-1, guard=0;
      while( (((V6[S.C7[V19][V18][1]][2]<V29 || V31) && V30>1) || V35) && guard++<400 ){
        V35=0; putHexG(V19,V18);
        let V36=0,V37=0,V38=0,V39=0,V41=0,V42=0;
        for(let V20=2;V20<=4;V20++){ const cnt=MOD(S.C7[V19][V18][V20],100); const own=IDIV(S.C7[V19][V18][V20],1000);
          if (V38>0 && !enemy(own,V38)) continue;
          if (cnt<V36 && cnt<V37) continue;
          else if (cnt<V36){ V37=cnt; V39=own; V42=V20; }
          else { V37=V36; V39=V38; V42=V41; V36=cnt; V38=own; V41=V20; } }
        if (V38<1||V39<1||S.C38[V38]<1||S.C38[V39]<1||S.C9[V38]<1||S.C9[V39]<1) return;
        if (V38===V34) V36+=6;
        let V43=V36*(V1[S.C12[V38]]/100+1); V43=(S.C11[V38]*0.1+1)*V43;
        if (S.C15[V38][17]>0){ V43*=1.1; S.C15[V38][17]-=V36; }
        if (V39===V34) V37+=6;
        let V44=V37*(V1[S.C12[V39]]/100+1); V44=(S.C11[V39]*0.1+1)*V44;
        if (S.C15[V39][17]>0){ V44*=1.1; S.C15[V39][17]-=V37; }
        const V45=V44/(V43+V44);
        let V47, V48;
        if (RND()<V45){ // V38 loses
          V36--; S.C7[V19][V18][V41]--; S.C9[V38]--; V2[V38][V39]++;
          if (S.C6>0) await SOUND(V38*30+200,1);
          if (!(V36-(V38===V34?6:0)>0)){ S.C7[V19][V18][V41]=0; V30--; } V47=V38; V48=V39;
        } else { // V39 loses
          V37--; S.C7[V19][V18][V42]--; S.C9[V39]--; V2[V39][V38]++;
          if (S.C6>0) await SOUND(V39*30+200,1);
          if (!(V37-(V39===V34?6:0)>0)){ S.C7[V19][V18][V42]=0; V30--; } V47=V39; V48=V38;
        }
        if (S.C12[V48]===4 && S.C15[V47][16]>=0){ let V50=INT((RND()+RND())*13)+12;
          if (S.C15[V48][18]) V50*=0.8; else V50*=1.2; if (S.C12[V47]===4) V50*=0.5; if (S.C15[V47][16]<V50) V50*=RND();
          S.C15[V47][16]-=V50; S.C15[V48][16]+=V50; }
        V29--; putHexG(V19,V18); if (V30<2) break;
      }
      // city sack after combat
      for(let V25=2;V25<=3;V25++){
        const V51=IDIV(S.C7[V19][V18][5],1000); const V20=IDIV(S.C7[V19][V18][V25],1000);
        if (V51<1||V20<1||V20===V51 || (S.C12[V51]!==4 && S.C15[V20][V51+8]>0)) continue;
        if (MOD(S.C7[V19][V18][V25],100)<6) continue;
        S.C13[V51]--; S.C9[V51]+=6; const V24=V20;
        S.C7[V19][V18][V25+1]=V51*1000+6; S.C7[V19][V18][5]=0;
        LOCATE(V21,1); W(S.C2[V51]+' city reduced by '+S.C2[V20]); TAB(39); msgRow();
        if (S.C6>0) for(let t=1;t<=2;t++) await PLAY('o1t180  l16 efg l8 a.a16 ae');
        again=true; break;
      }
    }
  }

  // ======== main battle sweep ========
  for(let V19=1;V19<=S.C17;V19++) for(let V18=1;V18<=S.C18;V18++){
    // detect/merge (lines 4660-4740)
    let battle=false, V24=0;
    for(let V25=2;V25<=3;V25++){ if (S.C7[V19][V18][V25]===0) continue;
      const V20=IDIV(S.C7[V19][V18][V25],1000);
      if (MOD(S.C7[V19][V18][V25],100)<=0){ S.C7[V19][V18][V25]=0; const t=S.C7[V19][V18][V25]; S.C7[V19][V18][V25]=S.C7[V19][V18][V25+1]; S.C7[V19][V18][V25+1]=t; V25--; continue; }
      for(let V26=V25+1;V26<=4;V26++){ const V27=IDIV(S.C7[V19][V18][V26],1000);
        if (V27===V20){ S.C7[V19][V18][V25]+=MOD(S.C7[V19][V18][V26],100); S.C7[V19][V18][V26]=0; }
        if (V27===0) continue;
        if (enemy(V20,V27)){ battle=true; break; } }
      if (battle) break; }
    if (battle) await combat(V19,V18);
    compact(V19,V18);
    // city sack without combat (5390)
    for(let V25=2;V25<=3;V25++){ const V51=IDIV(S.C7[V19][V18][5],1000); const V20=IDIV(S.C7[V19][V18][V25],1000);
      if (V51<1||V20<1||V20===V51 || (S.C12[V51]!==4 && S.C15[V20][V51+8]>0)) continue;
      if (MOD(S.C7[V19][V18][V25],100)<6){ continue; }
      // (handled inside combat) — fallthrough sack:
      LOCATE(V21,1); W(S.C2[V20]+' sacks '+S.C2[V51]+' city at'); NUM(V19); NUM(V18); TAB(39);
      if (S.C12[V20]===4 && S.C15[V51][16]>=0){ let V50=INT((RND()+RND())*30)+30; if (S.C15[V51][16]<V50) V50*=RND();
        S.C15[V51][16]-=V50; S.C15[V20][16]+=V50; }
      stealGoods(V51,V20); msgRow();
      if (S.C6>0) await PLAY('t140l16 o2 g o3c4 o2c8.eg8. o3ce4'); }
  }

  // ======== losses report (5460) ========
  V21=19; let V54=-1;
  LOCATE(18,1); W(' Losses: ');
  for(let a=1;a<=C5;a++){ if (S.C38[a]<1||S.C9[a]<1) continue;
    for(let b=1;b<=C5;b++){ if (S.C38[b]<1||S.C9[b]<1) continue; if (b===a) continue; if (V2[a][b]===0) continue;
      if (V54){ V54=0; LOCATE(V21,1); W(S.C2[a]); TAB(39); LOCATE(V21,15); }
      W((S.C2[b]||'').charAt(0)); NUM(V2[a][b]); W(' ');
      S.C15[a][b] += V2[a][b]; V2[a][b]=0; }
    if (!V54){ msgRow(); V54=-1; } }
  if (V21!==19) await K();

  // ======== chain (lines 220-240) ========
  if (MOD(S.C20,2)===1) return 'impeval';
  if (S.C31===3) return 'trades';
  return 'scribe';
};
