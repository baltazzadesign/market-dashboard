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
    if (sync) window.dispatchEvent(new CustomEvent('desk-minute', { detail: { minute, id: id.current } }));
  }
  useEffect(() => {
    function move(e: Event) {
      const d = (e as CustomEvent).detail;
      if (id.current !== d.id) receive(d.minute);
    }
    if (sync) window.addEventListener('desk-minute', move);
    return () => {
      cancel();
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
