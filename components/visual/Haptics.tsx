'use client';
let last=0;
export function tap(strong=false){
  try{
    if(typeof navigator.vibrate!=='function'||document.hidden||document.documentElement.dataset.haptic!=='on'||Date.now()-last<(strong?1200:140))return;
    last=Date.now();
    navigator.vibrate(strong?[22,55,22]:9);
  }catch{}
}
