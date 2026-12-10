"use strict";
//=====================================================================================
//  Sound: PC-speaker square-wave SOUND and PLAY (subset sufficient for the game tunes)
//=====================================================================================
const Sound = (() => {
  let actx = null, master = null;
  let enabled = true;
  function on(v){ enabled = v; }
  function ctx(){ if (!actx){ actx = new (window.AudioContext||window.webkitAudioContext)();
      master = actx.createGain(); master.gain.value = 0.10; master.connect(actx.destination); }
    if (actx.state === 'suspended') actx.resume(); return actx; }
  // SOUND freq, duration(ticks of 18.2Hz). freq 32000+ = silence.
  async function sound(freq, dur){ const ms = Math.max(0, dur) * (1000/18.2);
    if (enabled && freq < 20000 && freq > 20){ const c=ctx(); const o=c.createOscillator(), g=c.createGain();
      o.type='square'; o.frequency.value=freq; g.gain.value=0.9; o.connect(g).connect(master);
      const t=c.currentTime; o.start(t); o.stop(t+ms/1000); }
    await sleepMs(ms * speedScale()); }
  const SEMI = { c:0,d:2,e:4,f:5,g:7,a:9,b:11 };
  async function play(src){ if (!enabled){ return; }
    const st={o:4,l:4,t:120,art:7/8}; const s=src.toLowerCase(); let i=0; const c=ctx(); let t=c.currentTime+0.02;
    const num=()=>{ const m=/^\d+/.exec(s.slice(i)); if(!m) return null; i+=m[0].length; return +m[0]; };
    const dots=()=>{ let d=0; while(s[i]==='.'){d++;i++;} return d; };
    const dur=(len,d)=>{ let x=(4/len)*(60/st.t), add=x; for(let k=0;k<d;k++){add/=2;x+=add;} return x; };
    const evs=[];
    while(i<s.length){ const ch=s[i++];
      if(ch===' '||ch===';') continue;
      if(ch in SEMI){ let semi=SEMI[ch]; if(s[i]==='#'||s[i]==='+'){semi++;i++;} else if(s[i]==='-'){semi--;i++;}
        const n=num(); const d=dots(); const len=n||st.l; const D=dur(len,d);
        const oct=st.o+Math.floor(semi/12), sm=((semi%12)+12)%12; const freq=440*2**(oct-3+(sm-9)/12);
        evs.push({freq,t,on:D*st.art}); t+=D; }
      else if(ch==='p'){ const n=num()||st.l; const d=dots(); t+=dur(n,d); }
      else if(ch==='o'){ if(s[i]==='='){ i++; while(i<s.length&&/[a-z0-9%!#$]/.test(s[i])) i++; if(s[i]===';')i++; continue; } const n=num(); if(n!=null) st.o=Math.min(6,n); }
      else if(ch==='>') st.o=Math.min(6,st.o+1); else if(ch==='<') st.o=Math.max(0,st.o-1);
      else if(ch==='l') st.l=num()||st.l; else if(ch==='t') st.t=Math.max(32,Math.min(255,num()||st.t));
      else if(ch==='m'){ const m=s[i++]; if(m==='n')st.art=7/8; else if(m==='l')st.art=1; else if(m==='s')st.art=3/4; }
      else if(ch==='n'){ const n=num()??0; dots(); if(n>0){ const oct=Math.floor((n-1)/12),sm=(n-1)%12; evs.push({freq:440*2**(oct-3+(sm-9)/12),t,on:dur(st.l,0)*st.art}); } t+=dur(st.l,0); }
    }
    for(const e of evs){ const o=c.createOscillator(), g=c.createGain(); o.type='square'; o.frequency.value=e.freq;
      g.gain.setValueAtTime(0,e.t); g.gain.linearRampToValueAtTime(0.9,e.t+0.004);
      g.gain.setValueAtTime(0.9,e.t+Math.max(0.005,e.on-0.005)); g.gain.linearRampToValueAtTime(0,e.t+e.on);
      o.connect(g).connect(master); o.start(e.t); o.stop(e.t+e.on+0.02); }
    const total=(t-(c.currentTime))*1000; await sleepMs(Math.max(0,total)*speedScale());
  }
  return { on, sound, play };
})();

//=====================================================================================
//  Speed control
//=====================================================================================
let SPEED = 1;
function speedScale(){ return SPEED; }

