'use client';
import { useTerminalData } from '../dashboard/useTerminalData';
import { formatNumber as n } from '@/lib/balta-model';
type Live = { live: boolean; at: string; items: { slot: string; foreign: number; institution: number }[] };
export function LiveMoney({ code }: { code: string }) {
  const { data, error } = useTerminalData<Live>('/api/desk/equity?mode=live&code=' + code, 60000);
  if (error) return <small>장중 가집계 조회 대기</small>;
  if (!data?.live) return null;
  const [v, old] = data.items;
  if (!v) return <small>외인·기관 가집계 대기</small>;
  const score = [v.foreign, v.institution].reduce((s, x) => s + (x > 0 ? 50 : x === 0 ? 25 : 0), 0);
  return (
    <div className="ds-stack">
      <div className="ds-line">
        <b>장중 수급 강도 {score} / 100</b>
        <small>
          {data.at} 조회 · 가집계 구분 {v.slot}
        </small>
      </div>
      <p>
        외국인 {n(v.foreign, 0, true)}주　기관 {n(v.institution, 0, true)}주
        {old
          ? ' · 이전 회차 대비 합계 ' +
            n(v.foreign + v.institution - old.foreign - old.institution, 0, true) +
            '주'
          : ''}
      </p>
      <small>
        순매수 주체당 50점, 보합 25점. 1분마다 조회하며 실제 집계 시각은 다를 수 있습니다. 장후 점수와
        별도입니다.
      </small>
    </div>
  );
}
