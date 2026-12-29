"use client";
import { useState, useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";
export function Modal({ open, onClose, title, children, wide = false, full = false, className = "" }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; full?: boolean; className?: string }) {
  const [cinema,setCinema]=useState(false);
  const owned=useRef(false);
  useEffect(()=>{
    if(!open||!cinema)return;
    let disposed=false;
    const exit=()=>{if(owned.current&&!document.fullscreenElement)setCinema(false)};
    document.addEventListener('fullscreenchange',exit);
    async function enter(){
      if(document.fullscreenElement||!document.fullscreenEnabled)return;
      try{
        await document.documentElement.requestFullscreen();
        if(disposed){await document.exitFullscreen();return}
        owned.current=true;
        const orientation=screen.orientation as ScreenOrientation & {lock?:(mode:string)=>Promise<void>};
        await orientation.lock?.('landscape')
      }catch{/* Browser rotation restrictions: retain the full viewport layout. */}
    }
    void enter();
    return ()=>{
      disposed=true;
      document.removeEventListener('fullscreenchange',exit);
      if(owned.current){
        try{screen.orientation.unlock()}catch{}
        if(document.fullscreenElement===document.documentElement)void document.exitFullscreen().catch(()=>{});
        owned.current=false
      }
    }
  },[cinema,open]);
  useEffect(()=>{if(!open)setCinema(false)},[open]);
  const sheetStart=useRef<number|null>(null);
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
    if (open) { const overflow = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = overflow; }; }
  }, [open]);
  return <dialog ref={ref} className={"modal" + (cinema?" bt-cinema":"") + (wide ? " chart-modal" : "") + (full ? " chart-board-modal" : "") + (className ? " " + className : "")} aria-labelledby={id} onCancel={onClose} onClose={() => { if (open) onClose(); }} onClick={event => { if (event.target === event.currentTarget) { const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose(); } }}>
    <div className="modal-title" onTouchStart={e=>{sheetStart.current=e.touches[0]?.clientY??null}} onTouchEnd={e=>{if(sheetStart.current!==null&&window.innerWidth<=760&&(className.includes('ds-search')||className.includes('ds-sheet'))&&e.changedTouches[0].clientY-sheetStart.current>75)onClose();sheetStart.current=null}}><h2 id={id}>{title}</h2>{(wide||full)&&title.includes("차트")&&<button className="button small bt-rotate" aria-pressed={cinema} onClick={()=>setCinema(!cinema)}>{cinema?"원래 크기":"가로 전체화면"}</button>}<button className="button icon ghost" onClick={onClose} aria-label="닫기"><Icon name="close"/></button></div>{open ? children : null}
  </dialog>;
}
