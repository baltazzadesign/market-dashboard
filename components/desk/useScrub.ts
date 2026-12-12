'use client';
import { useEffect, useRef, useState, type PointerEvent as P } from 'react';
export function useScrub(sync: boolean) {
  const [locked, set] = useState<number | null>(null),
    [other, receive] = useState<number | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const id = useRef({});
  function cancel() {
    clearTimeout(hold.current);
  }
  function down(e: P, fromX: (x: number) => number | null) {
    cancel();
    if (e.pointerType === 'mouse') return;
    const x = e.clientX;
    hold.current = setTimeout(() => {
      const m = fromX(x);
      if (m != null) {
        set(m);
        send(m);
      }
    }, 450);
  }
  function send(minute: number | null) {
    if (sync&&document.documentElement.dataset.sync!=='false') window.dispatchEvent(new CustomEvent('desk-minute', { detail: { minute, id: id.current } }));
  }
  useEffect(() => {
    function move(e: Event) {
      const d = (e as CustomEvent).detail;
      if (document.documentElement.dataset.sync!=='false'&&id.current !== d.id) receive(d.minute);
    }
    function reset(){receive(null);set(null)}
    window.addEventListener('balta-display',reset)
    if (sync) window.addEventListener('desk-minute', move);
    return () => {
      cancel();
      window.removeEventListener('balta-display',reset)
      window.removeEventListener('desk-minute', move);
    };
  }, [sync]);
  return {
    down,
    cancel,
    locked,
    other,
    send,
    reset: () => {
      set(null);
      send(null);
    },
  };
}
