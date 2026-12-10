"use strict";
//=====================================================================================
//  IMPEVAL.EXE — computer-player order generation (fills C33/C35/C36/C37)
//=====================================================================================
PROG.impeval = async function(){
  const C5 = S.C5;
  const FNX1 = (a,b)=> (a<1)||(a>S.C17)||(b<0)||(b>S.C18);   // note: V8%>=0 lower bound (DEF FNX1 line 130)
  const V3d = [null,{c:-1,r:1},{c:0,r:2},{c:1,r:1},{c:-1,r:0},{c:0,r:0},{c:1,r:0},{c:-1,r:-1},{c:0,r:-2},{c:1,r:-1}];
  // V3%(law,1..5) aggression table
  const V3L = arr2(4,5);
  { const dat=[30,100,100,100,10, 40,90,90,70,20, 60,30,50,50,50, 80,0,30,50,80]; let k=0; for(let i=1;i<=4;i++) for(let j=1;j<=5;j++) V3L[i][j]=dat[k++]; }
  const V5t = arr(5), V6t = arr(5);        // terrain thresholds (0 in original)
  const Vscore = arr2(9,0);                // V3%(dir,10) score, [.,11] diffusion
  const Vsc = () => Vscore;                // alias
  // score arrays: use two plain arrays indexed by dir
  const sc10 = arr(9), sc11 = arr(9);
  const V2a = arr(7);                       // mpu-pop per player
  let V9;                                   // phase indicator

  SCREEN(1); COLOR(S.C21,S.C22);
  S.C20 = S.C20 + 1;                        // 160
  V9 = (S.C20 + 1) % 2 + 1;                 // 165
  S.C33 = 0;                                // 170

  const aggr = (V27,V38)=> (S.C25[V27]===3 && S.C38[V38]<C5*0.5) || ((S.C25[V27]===1||S.C25[V27]===2) && S.C38[V38]<S.C38[V27]);
  function dest(V15,V16,V10,V14){ let V17=V3d[V15].c*V16+V10, V18=V3d[V15].r*V16+V14;
    if (ODD(V18) && (V15===1||V15===7)) V17-=V3d[V15].c;
    else if (!ODD(V18) && (V15===3||V15===9)) V17-=V3d[V15].c; return {V17,V18}; }
  function diffuse(){ sc11[2]+=sc11[3]/3; sc11[4]+=sc11[3]/3; sc10[1]+=sc10[2]/3; sc10[3]+=sc10[2]/3; sc11[3]=0; sc10[2]=0; }
  function cityNear(V17,V18){ let V23=0; for(let a=V17-2;a<=V17+2;a++) for(let b=V18-2;b<=V18+2;b++){ if(a===V17&&b===V18) continue;
    if (a<0||a>S.C17||b<0||b>S.C18) continue; if (Math.abs(V17-a)+Math.abs(V18-b)>3) continue; if (S.C7[a][b][5]>1000){ V23=1; return V23; } } return V23; }
  function terrMult(V17,V18,V27){ let V48=1; const V50=S.C7[V17][V18][1];
    if (V50===1) V48=1.2; if (V50===3) V48=0.2; if (V50===4 && V2a[V27]>0) V48=V3L[S.C12[V27]][4]/100; return V48; }
  function help(V27,V38,V39,V16,V33){ // GOSUB 11900 -> V35 (also consumes RND)
    if (S.C12[V27]===4 && S.C15[V27][V38+8]>0 && S.C30){ const V48 = S.C15[V38][V27+8]/(S.C15[V27][V38+8]||1);
      if (RND()>V48 || S.C15[V38][18]) return RND()*V33 + V39*V33/(V16*2); else return -(V33*2)/(V16*V16); }
    let V35 = V33*V39/V16;
    if (S.C25[V27]===4 || (S.C15[V27][V38]>S.C20 && S.C15[V27][V38]>S.C15[V38][V27]))
      V35 += (RND()+RND())*V3L[S.C12[V27]][5]*S.C15[V38][V27]/((S.C15[V27][V38]||1)*10);
    if (aggr(V27,V38)) V35 *= (RND()+RND()+1);
    return V35; }

  // ---- issue a move order from best-scored direction (GOSUB 11409 / 13480) ----
  function issueOrder(V10,V14,V30,V27,V33,sixDir){
    let guard=0;
    retry: for(;;){ if (guard++>16) return;
      const V40 = MOD(S.C7[V10][V14][V30],100);
      let V47 = MOD(S.C7[V10][V14][V30],100) - IDIV(MOD(S.C7[V10][V14][V30],1000),100);
      // chance to hold if friendly tokens share the hex
      for(let V41=2;V41<=4;V41++){ if (V41===V30 || S.C7[V10][V14][V41]<1) continue;
        for(let r=1;r<=V40;r++){ if (RND()>0.5){ return placeOrder(V10,V14,V30,V27,1,V10,V14,V47); } } }
      diffuse();
      let V34=0,V44=0,V45=0,V46=0,V31=0;
      for(let V15=1;V15<=9;V15++){ if (sc10[V15]>V34){ V44=V34; V34=sc10[V15]; V46=V45; V45=V15; } }
      if (V45<=0){
        if (RND()>0.5) return placeOrder(V10,V14,V30,V27,1,V10,V14,V47);
        let moved=false;
        for(let V15=1;V15<=9;V15++){ const {V17,V18}=dest(V15,1,V10,V14);
          if (FNX1(V17,V18) || S.C7[V17][V18][1]>4 || RND()>0.7) continue;
          let V32=INT(RND()*V47)+1; if (V31+V32>=9) V32=9-V31;
          return placeOrder(V10,V14,V30,V27,V32,V17,V18,V47); }
        return;
      }
      const {V17,V18}=dest(V45,1,V10,V14); if (FNX1(V17,V18)) return;
      let V32 = V47;
      if (V33*3>V34){ if (V9===2 && V32>4) V32=INT(RND()*V32)+1; if (MOD(S.C7[V17][V18][2],100)<V32) V32=INT(RND()*V32)+1; }
      else { if (!(V9===1 && (S.C7[V17][V18][1]<3 || S.C7[V17][V18][1]===4))){ if (V5t[S.C7[V17][V18][1]]<V32){ V32=INT(RND()*V5t[S.C7[V17][V18][1]])+1; } } else V32=INT(RND()*MOD(S.C7[V10][V14][V30],100))+1; }
      if (S.C7[V17][V18][1]>4){ sc10[V45]=0; continue retry; }
      const res = placeOrder(V10,V14,V30,V27,V32,V17,V18,V47);
      // possible second order (11710/11720)
      const V31b = IDIV(MOD(S.C7[V10][V14][V30],1000),100);
      const V32left = V47 - res;
      if (!(V32left<1 || V31b>=9 || MOD(S.C7[V10][V14][V30],100)<=V31b)){
        if (V46!==V45 && V46>0 && RND()>0.2){ sc10[V45]=0; continue retry; } }
      return;
    }
  }
  function placeOrder(V10,V14,V30,V27,V32,V17,V18,V47){
    if (V32>V47) V32=V47;
    const cur = IDIV(MOD(S.C7[V10][V14][V30],1000),100); // orders already given to this stack this turn
    if (cur+V32>9) V32=9-cur;   // keep the orders-given digit (and the C35 units digit) 0..9; the original's "V32=V47" fast-paths overflow this into the owner digit
    if (V32<1) return 0;        // no room left: record nothing
    S.C33++; const i=S.C33;
    S.C35[i]=V27*1000+V30*10+V32; S.C36[i]=V10*100+V14; S.C37[i]=V17*100+V18;
    S.C7[V10][V14][V30] += V32*100;
    return V32;
  }

  // ---- khanate AI (GOSUB 11000) ----
  function khanateAI(V10,V14,V30,V27,V32avail){
    const V33=60;
    for(let V15=1;V15<=9;V15++){ sc10[V15] = (S.C7[V10][V14][1]!==3)? -V33*0.5 : V33*1.5; sc11[V15]=0; }
    let V34=0;
    for(let V16=1;V16<=9;V16++){
      for(let V15=1;V15<=9;V15++){ if (V15===5) continue;
        const {V17,V18}=dest(V15,V16,V10,V14);
        if (FNX1(V17,V18)){ if (V16<2) sc10[V15]-=250; else sc10[V15]-=100/V16; continue; }
        if (S.C7[V17][V18][1]>4) continue;
        if (S.C7[V17][V18][1]===3){ sc10[V15] += -V33/(V16+2); }
        else {
          let V36=-1;
          for(let V37=2;V37<=4;V37++){ if (S.C7[V17][V18][V37]===0) break;
            V36=0; const V38=IDIV(S.C7[V17][V18][V37],1000); let V35;
            if (V38===V27){ if (V9===1 && RND()>0.3) V35=V33*5/V16; else V35=-(V33*2)/V16; }
            else if (S.C12[V38]!==4){ V35 = help(V27,V38,3,V16,V33); }
            else { V35=-V33/V16; if (aggr(V27,V38)) V35=V33*(RND()+1)/V16; }
            sc10[V15]+=V35; if (S.C15[V38][18]) sc10[V15]*=1.5; }
          if (V36) sc10[V15] += V9*V33*2/V16;
          if (S.C7[V17][V18][5]!==0){ const V38=IDIV(S.C7[V17][V18][5],1000); const V39=V3L[S.C12[V27]][1]/10+6; help(V27,V38,V39,V16,V33);
            if (!(V9===1 || V16>1)){ sc10[V15] += (RND()+RND())*V32avail*V33; }
            else { sc10[V15] += (V33+50)*V3L[S.C12[V27]][1]/V16; if (S.C15[V38][18] && sc10[V15]<20000) sc10[V15]*=1.5; } }
        }
        if (sc10[V15]>V34) V34=sc10[V15];
      }
      if (V33*6<V34 && V16>=3) break;
      if (V33*4<V34 && V16>=4) break;
    }
    issueOrder(V10,V14,V30,V27,V33,false);
  }

  // ---- normal AI (GOSUB 13000) ----
  function normalAI(V10,V14,V30,V27,V32avail){
    const V33=80;
    for(let V15=1;V15<=6;V15++){ sc10[V15] = (S.C7[V10][V14][1]!==3)? -V33*0.5 : V33*1.5; sc11[V15]=0; }
    for(let V16=1;V16<=9;V16++){
      for(let V15=1;V15<=6;V15++){
        const {V17,V18}=dest(V15,V16,V10,V14); let V35=0;
        if (FNX1(V17,V18)){ if (V16<2) sc10[V15]-=250; else sc10[V15]-=100/V16; continue; }
        if (S.C7[V17][V18][1]>4) continue;
        let V36=-1;
        for(let V37=2;V37<=4;V37++){ if (S.C7[V17][V18][V37]===0) break;
          V36=0; const V38=IDIV(S.C7[V17][V18][V37],1000);
          if (V38===V27){ if (V9===1 && RND()>0.3) V35=V35+V33*2/V16; else V35=V35-V33*2/V16; }
          else if (S.C12[V38]!==4 && S.C15[V27][V38+8]<1){ V35 = help(V27,V38,3,V16,V33); }
          else { if (MOD(S.C7[V17][V18][V37],100) > (S.C12[V27]*0.1+1)*MOD(S.C7[V10][V14][V30],100)) { V35 = help(V27,V38,3,V16,V33); }
            else { V35 = V35 - (RND()+RND())*V33/V16*3; if (S.C12[V27]===1) V35 = V35 + (RND()+RND())*V33/V16*3; } }
        }
        if (V36) V35 = V9*V33*5/V16;
        V35 = V35 * terrMult(V17,V18,V27); sc10[V15]+=V35;
        if (S.C7[V17][V18][5]!==0){ const V38=IDIV(S.C7[V17][V18][5],1000);
          if (!(V38===V27 && MOD(S.C7[V17][V18][5],1000)===2)){ const V39=V3L[S.C12[V27]][1]/10+4; help(V27,V38,V39,V16,V33);
            if (V9===1 || V16>1){ if (sc10[V15]<20000) sc10[V15] += V3L[S.C12[V27]][1]*V35/(V16*5); if (S.C15[V38][18]){ if (sc10[V15]<20000) sc10[V15]*=1.3; else sc10[V15]=20000; } }
            else { sc10[V15] += RND()*V32avail*V35; if (sc10[V15]>20000) sc10[V15]=20000; } } }
        if (sc10[V15]>Infinity) {}
      }
      let V34=0; for(let V15=1;V15<=6;V15++) if (sc10[V15]>V34) V34=sc10[V15];
      if (V33*6<V34 && V16>2) break;
      if (V33*4<V34 && V16>3) break;
    }
    issueOrder(V10,V14,V30,V27,V33,true);
  }

  // ---- GOSUB 10000: main order generation ----
  LOCATE(10,10); W('Computer players '); LOCATE(11,10); W('issuing orders....'); TAB(39);
  for(let V27=1;V27<=C5;V27++){ if (S.C15[V27][18]) continue; V2a[V27]=S.C15[V27][17]-S.C9[V27]; }
  for(let V10=1;V10<=S.C17;V10++) for(let V14=1;V14<=S.C18;V14++){
    if (S.C7[V10][V14][1]>4) continue;
    for(let V30=2;V30<=4;V30++){ if (S.C7[V10][V14][V30]===0) continue;
      const V27=IDIV(S.C7[V10][V14][V30],1000); if (S.C15[V27][18]) continue;
      const V31=IDIV(MOD(S.C7[V10][V14][V30],1000),100); const V32=MOD(S.C7[V10][V14][V30],100)-V31;
      if (V31>=9 || V31>=V32) continue;
      if (S.C12[V27]===4) khanateAI(V10,V14,V30,V27,V32); else normalAI(V10,V14,V30,V27,V32);
    }
  }

  return 'imperium';
};
