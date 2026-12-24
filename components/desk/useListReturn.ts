'use client';
import {useEffect, useRef} from 'react';
import {useDesk} from './Personal';

type Suspended = {href:string; at:number; top:number; value:unknown};
// Restore a matching account and URL once. Never keep prices or API responses.
export function useListReturn<T>(page:string, value:T, restore:(v:T)=>void, ready:boolean, valid:(x:T)=>boolean) {
  const {owner}=useDesk();
  const restored=useRef('');
  const position=useRef<number|null>(null);
  useEffect(()=>{
    if (!owner) return;
    const key='balta.resume.'+owner+'.'+page;
    if (restored.current!==key) {
      restored.current=key;
      try {
        const raw=sessionStorage.getItem(key);
        sessionStorage.removeItem(key);
        const prev:Suspended|null=raw?JSON.parse(raw):null;
        if(prev && prev.href===location.href && Date.now()-prev.at<600000 && Number.isFinite(prev.top) && valid(prev.value as T)){
          restore(prev.value as T);
          position.current=prev.top;
        }
      } catch { /* Storage may be disabled or out of date. */ }
    }
    function remember(event:MouseEvent) {
      const anchor=event.target instanceof Element ? event.target.closest('a') : null;
      if(!anchor || event.ctrlKey || event.metaKey || event.shiftKey || anchor.target==='_blank')return;
      try {
        if (anchor.origin===location.origin && anchor.closest('dialog') && /^\/(stock-flow|compare|cash-flow|ai-trading|equity)$/.test(anchor.pathname)) {
          sessionStorage.setItem(key,JSON.stringify({href:location.href,at:Date.now(),top:window.scrollY,value}));
        } else if (!anchor.dataset.stockCode) sessionStorage.removeItem(key);
      } catch { /* Browser navigation remains available without storage. */ }
    }
    document.addEventListener('click',remember,true);
    return ()=>document.removeEventListener('click',remember,true);
  },[owner,page,value,restore,valid]);
  useEffect(()=>{
    if (!ready || position.current===null) return;
    const handle=window.requestAnimationFrame(()=>{
      if(position.current!==null) window.scrollTo({top:position.current,behavior:'instant'});
      position.current=null;
    });
    return ()=>cancelAnimationFrame(handle);
  },[ready,value]);
}
