"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";
export function Modal({ open, onClose, title, children, wide = false, full = false, className = "" }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; full?: boolean; className?: string }) {
  const sheetStart=useRef<number|null>(null);
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
    if (open) { const overflow = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = overflow; }; }
  }, [open]);
  return <dialog ref={ref} className={"modal" + (wide ? " chart-modal" : "") + (full ? " chart-board-modal" : "") + (className ? " " + className : "")} aria-labelledby={id} onCancel={onClose} onClose={() => { if (open) onClose(); }} onClick={event => { if (event.target === event.currentTarget) { const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose(); } }}>
    <div className="modal-title" onTouchStart={e=>{sheetStart.current=e.touches[0]?.clientY??null}} onTouchEnd={e=>{if(sheetStart.current!==null&&window.innerWidth<=760&&(className.includes('ds-search')||className.includes('ds-sheet'))&&e.changedTouches[0].clientY-sheetStart.current>75)onClose();sheetStart.current=null}}><h2 id={id}>{title}</h2><button className="button icon ghost" onClick={onClose} aria-label="닫기"><Icon name="close"/></button></div>{open ? children : null}
  </dialog>;
}
