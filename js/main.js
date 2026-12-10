"use strict";
//=====================================================================================
//  Boot
//=====================================================================================
const MSG = document.getElementById('msg');
function showMsg(html){ MSG.innerHTML = html; MSG.classList.remove('hide'); }
function hideMsg(){ MSG.classList.add('hide'); }

document.getElementById('scale').addEventListener('change', e=>{ d.setScale(+e.target.value); });
document.getElementById('sound').addEventListener('change', e=>{ Sound.on(e.target.checked); });
document.getElementById('speed').addEventListener('change', e=>{ SPEED = +e.target.value; });
document.getElementById('restart').addEventListener('click', ()=>{ location.reload(); });
document.getElementById('forget').addEventListener('click', async ()=>{
  if (!confirm('Forget the game files stored in this browser? You will be asked for them again.')) return;
  await cacheClear(); location.reload(); });

// Bring your own game: ask for the original files (loose files, the folder, or a .zip).
function askFiles(missing){
  return new Promise(resolve=>{
    const partial = missing.length < GAMEFILES.length;
    showMsg('<div id="byog"><div class="big">INCUNABULA</div>'+
      'This page is an engine only &mdash; bring your own copy of the game.<br>'+
      '<b>Drop the game folder, its files, or a .zip of it here</b>'+
      '<div class="pick"><button id="pickFiles">Choose files or .zip…</button> '+
      '<button id="pickDir">Choose folder…</button></div>'+
      (partial ? '<small class="warn">Still missing: '+missing.join(', ')+'</small>' : '')+
      '<small>Needed: '+GAMEFILES.join(' · ')+'<br>'+
      'The files stay in your browser (remembered for next time) and are never uploaded.</small></div>');
    const pick = dir=>{ const inp=document.createElement('input'); inp.type='file'; inp.multiple=true;
      if (dir) inp.webkitdirectory=true;
      inp.onchange=()=>done(collectFiles([...inp.files])); inp.click(); };
    document.getElementById('pickFiles').onclick=()=>pick(false);
    document.getElementById('pickDir').onclick=()=>pick(true);
    const over=e=>{ e.preventDefault(); MSG.classList.add('drag'); };
    const leave=()=>MSG.classList.remove('drag');
    const drop=e=>{ e.preventDefault(); leave();
      const entries=[...e.dataTransfer.items].map(i=>i.webkitGetAsEntry&&i.webkitGetAsEntry()).filter(Boolean);
      done(collectFiles([...e.dataTransfer.files], entries)); };
    window.addEventListener('dragover',over); window.addEventListener('dragleave',leave); window.addEventListener('drop',drop);
    async function done(p){
      window.removeEventListener('dragover',over); window.removeEventListener('dragleave',leave); window.removeEventListener('drop',drop);
      showMsg('<div><div class="big">INCUNABULA</div>Reading files…</div>');
      try { resolve(await p); } catch(err){ alert('Could not read those files: '+err.message); resolve({}); }
    }
  });
}

async function main(){
  d.setScale(+document.getElementById('scale').value);
  try { await loadFiles(askFiles); }
  catch(err){ showMsg('<div><div class="big">Could not load game files</div>'+
    'Error: '+err.message+'<small>Press <kbd>Forget files</kbd> and provide an intact copy of the game.</small></div>'); return; }
  hideMsg();
  S = newState();
  let next = 'incint';
  while(next){ const fn = PROG[next]; if(!fn){ showMsg('Missing program: '+next); return; } next = await fn(); }
  showMsg('<div><div class="big">GAME OVER</div>Press <kbd>Restart</kbd> to play again.</div>');
}
window.addEventListener('load', main);
