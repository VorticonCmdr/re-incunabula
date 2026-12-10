"use strict";
//=====================================================================================
//  COMMON state (the CHAIN-shared variables C1$..C39%)
//=====================================================================================
let S = null;
function arr(n, fill=0){ return new Array(n+1).fill(fill); }
function arr2(a,b,fill=0){ const o=new Array(a+1); for(let i=0;i<=a;i++) o[i]=new Array(b+1).fill(fill); return o; }
function arr3(a,b,c,fill=0){ const o=new Array(a+1); for(let i=0;i<=a;i++){ o[i]=new Array(b+1); for(let j=0;j<=b;j++) o[i][j]=new Array(c+1).fill(fill);} return o; }
function newState(){
  return {
    C1:'MAP2', C2:arr(7,''), C3:0, C4:0, C5:0, C6:1, C7:arr3(20,12,5),
    C8:arr(63), C9:arr(7), C10:arr(7), C11:arr(7), C12:arr(7), C13:arr(23),
    C14:arr(7), C15:arr2(7,18), C16:'', C17:0, C18:0, C19:arr2(7,12),
    C20:0, C21:0, C22:0, C23:arr2(20,2), C24:0, C25:arr(7), C26:['choleric','phlegmatic','melancholic','sanguine'],
    C27:1, C28:arr2(20,2), C29:null, C30:0, C31:0, C32:arr(7), C33:0,
    C34:arr(200), C35:arr(200), C36:arr(200), C37:arr(200), C38:arr(15), C39:arr2(7,29),
  };
}
