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

async function main(){
  d.setScale(+document.getElementById('scale').value);
  try { await loadFiles(); }
  catch(err){ showMsg('<div><div class="big">Could not load game files</div>'+
    'Error: '+err.message+'<small>Open this page over HTTP so <code>game/*.*</code> can be fetched — e.g. run <kbd>npm run dev</kbd> and open <code>/game.html</code>.</small></div>'); return; }
  hideMsg();
  S = newState();
  let next = 'incint';
  while(next){ const fn = PROG[next]; if(!fn){ showMsg('Missing program: '+next); return; } next = await fn(); }
  showMsg('<div><div class="big">GAME OVER</div>Press <kbd>Restart</kbd> to play again.</div>');
}
window.addEventListener('load', main);
