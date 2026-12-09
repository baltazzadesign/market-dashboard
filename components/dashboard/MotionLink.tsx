'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';

let pending: Animation | null = null;

export function leavePage(href: string, navigate: () => void) {
  pending?.cancel();
  const main = document.querySelector('main');
  const previous = location.href;
  const target = new URL(href, previous);
  const level = document.documentElement.dataset.motion;
  if (!main?.animate || !level || level === 'OFF' || document.hidden ||
      target.origin !== location.origin || target.pathname === location.pathname) {
    navigate();
    return;
  }
  const animation = main.animate([{opacity: 1}, {opacity: .18}], {duration: level === 'HIGH' ? 145 : 90, easing: 'ease-in'});
  animation.id = 'balta-route-exit';
  pending = animation;
  const cancel = () => animation.cancel();
  const finishWhenHidden = () => { if (document.hidden) animation.finish(); };
  window.addEventListener('popstate', cancel);
  document.addEventListener('visibilitychange', finishWhenHidden);
  animation.finished.then(() => {
    if (pending === animation && location.href === previous) navigate();
  }, () => {}).finally(() => {
    window.removeEventListener('popstate', cancel);
    document.removeEventListener('visibilitychange', finishWhenHidden);
    if (pending === animation) pending = null;
  });
}

export default function MotionLink({href, replace, scroll, onNavigate, ...props}: ComponentProps<typeof Link>) {
  const router = useRouter();
  return <Link {...props} href={href} replace={replace} scroll={scroll} onNavigate={event => {
    if (onNavigate || typeof href !== 'string' || document.documentElement.dataset.motion === 'OFF') {
      onNavigate?.(event);
      return;
    }
    if (new URL(href,location.href).pathname === location.pathname) return;
    event.preventDefault();
    leavePage(href, () => replace ? router.replace(href,{scroll}) : router.push(href,{scroll}));
  }}/>;
}
