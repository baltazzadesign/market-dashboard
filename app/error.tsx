'use client';
import {useEffect} from 'react'
import { Icon } from '@/components/dashboard/Icon';
export default function ErrorPage({
  reset,
  unstable_retry,
}: {
  reset: () => void;
  unstable_retry?: () => void;
}) {
  useEffect(()=>{window.dispatchEvent(new Event('balta-ui-error'))},[])
  return (
    <main className="ds ds-page">
      <section className="ds-card ds-stack br-empty">
        <Icon name="warning" size={32} />
        <h1>화면을 불러오지 못했어요</h1>
        <p>연결 상태를 확인한 뒤 다시 시도해 주세요.</p>
        <div className="ds-options">
          <button onClick={() => (unstable_retry ?? reset)()}>다시 시도</button>
          <a href="/">대시보드로 이동 ↗</a>
        </div>
      </section>
    </main>
  );
}
