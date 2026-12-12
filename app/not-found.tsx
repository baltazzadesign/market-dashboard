import Link from 'next/link';
import { Icon } from '@/components/dashboard/Icon';
export default function Missing() {
  return (
    <main className="ds ds-page">
      <section className="ds-card ds-stack br-empty">
        <Icon name="search" size={32} />
        <small>404</small>
        <h1>페이지를 찾을 수 없어요</h1>
        <p>주소를 확인하거나 통합 검색에서 메뉴를 찾아보세요.</p>
        <Link href="/">대시보드로 이동 ↗</Link>
      </section>
    </main>
  );
}
