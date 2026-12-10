"use strict";
//=====================================================================================
//  GW-BASIC style RNG (24-bit LCG) + RANDOMIZE
//=====================================================================================
let RNG_STATE = 0;
function randomize(v){ v = Math.abs(Math.trunc(v)); RNG_STATE = v & 0xFFFFFF; }
function RND(){ RNG_STATE = (16597501 * RNG_STATE + 12836547) % 16777216; return RNG_STATE / 16777216; }

//=====================================================================================
//  BASIC numeric helpers
//=====================================================================================
const INT = Math.floor;                 // BASIC INT = floor
const FIX = Math.trunc;                  // truncate toward zero
function IDIV(a,b){ return Math.trunc(Math.round(a) / Math.round(b)); } // BASIC \  (integer divide)
function MOD(a,b){ a = Math.round(a); b = Math.round(b); return a - b * Math.trunc(a/b); } // BASIC MOD
const ODD = n => (n % 2) !== 0;
function STR$(n){ return (n < 0 ? '-' : ' ') + Math.abs(n); }            // BASIC STR$ (sign space, no trailing)
const sleepMs = ms => new Promise(r => setTimeout(r, ms));
