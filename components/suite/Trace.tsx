'use client';
import { useDevice } from '../desk/Device';
import { useState } from 'react';
import { finite } from '@/lib/command';
import { formatNumber as n } from '@/lib/balta-model';
type Mark = { a: string; b: string; v: number; w: number; text: string };
export function Trace({
  values,
  labels,
  title,
  cursor,
  onMove,
  scope,
  draw = false,
}: {
  values: (number | null)[];
  labels: string[];
  title: string;
  cursor: number;
  onMove: (i: number) => void;
  scope: string;
  draw?: boolean;
}) {
  const [marks, save, error] = useDevice<Mark[]>('draw.' + scope, []);
  const [tool, setTool] = useState('탐색'),
    [memo, setMemo] = useState(''),
    [start, setStart] = useState<{ i: number; v: number } | null>(null);
  const valid = values.filter(finite);
  const lo = Math.min(...valid),
    hi = Math.max(...valid),
    span = hi - lo || Math.max(0.1, Math.abs(hi) * 0.002);
  const x = (i: number) => 6 + (588 * i) / Math.max(1, labels.length - 1),
    y = (v: number) =>
      valid.length && hi === lo ? 60 - ((v - lo) * 94) / span : 107 - (94 * (v - lo)) / span;
  const line = values
    .map((v, i) => (finite(v) ? (i && finite(values[i - 1]) ? 'L' : 'M') + x(i) + ' ' + y(v) : ''))
    .join(' ');
  const at = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(
      0,
      Math.min(
        labels.length - 1,
        Math.round(((((e.clientX - r.left) * 600) / r.width - 6) / 588) * (labels.length - 1)),
      ),
    );
  };
  return (
    <div className="bt-trace">
      <div className="ds-line">
        <b>{title}</b>
        <small>
          {labels[cursor]}　{finite(values[cursor]) ? n(values[cursor], 2) : '—'}
        </small>
      </div>
      {!valid.length ? (
        <small>이 시각에 맞는 기록이 없습니다.</small>
      ) : (
        <>
          <svg
            viewBox="0 0 600 120"
            preserveAspectRatio="none"
            aria-label={title}
            role="img"
            onPointerMove={(e) => {
              if (tool === '탐색' && e.pointerType !== 'touch') onMove(at(e));
            }}
            onPointerDown={(e) => {
              const i = at(e);
              onMove(i);
              if (!draw || tool === '탐색') return;
              const rect = e.currentTarget.getBoundingClientRect();
              const v =
                lo + (((hi === lo ? 60 : 107) - ((e.clientY - rect.top) * 120) / rect.height) * span) / 94;
              if (tool === '추세선' && !start) {
                setStart({ i, v });
                return;
              }
              const j = tool === '수평선' ? 0 : (start?.i ?? i);
              save([
                ...marks.slice(-39),
                {
                  a: labels[j],
                  b: labels[tool === '수평선' ? labels.length - 1 : i],
                  v: start?.v ?? v,
                  w: v,
                  text: tool === '메모' ? memo.trim() || n(v, 2) : '',
                },
              ]);
              setStart(null);
              setTool('탐색');
              setMemo('');
            }}
          >
            {[15, 60, 105].map((h) => (
              <path key={h} d={'M0 ' + h + 'H600'} stroke="var(--border)" />
            ))}
            <path
              d={line}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="1.6"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={x(cursor)}
              x2={x(cursor)}
              y1="0"
              y2="120"
              stroke="var(--subtle)"
              strokeDasharray="4 3"
            />
            {finite(values[cursor]) && (
              <circle cx={x(cursor)} cy={y(values[cursor])} r="4" fill="var(--accent)" />
            )}
            {start && <circle cx={x(start.i)} cy={y(start.v)} r="4" fill="var(--up)" />}
            {draw &&
              marks.map((m, k) => {
                const a = labels.indexOf(m.a),
                  b = labels.indexOf(m.b);
                if (a < 0 || b < 0) return null;
                return (
                  <g key={k}>
                    <line x1={x(a)} x2={x(b)} y1={y(m.v)} y2={y(m.w)} stroke="#72d6ca" strokeWidth="2" />
                    <circle cx={x(b)} cy={y(m.w)} r="3" fill="#72d6ca" />
                    <text x={Math.min(465, x(b))} y={Math.max(13, y(m.w) - 5)} fill="#72d6ca" fontSize="12">
                      {m.text || n(m.w, 2)}
                    </text>
                  </g>
                );
              })}
          </svg>
          <div className="ds-line">
            <small>
              {labels[0]} — {labels.at(-1)}
            </small>
            <small>
              {n(lo, 2)} ~ {n(hi, 2)}
            </small>
          </div>
          {draw && (
            <div className="ds-options">
              {['탐색', '수평선', '추세선', '메모'].map((t) => (
                <button
                  key={t}
                  aria-pressed={tool === t}
                  onClick={() => {
                    setTool(t);
                    setStart(null);
                  }}
                >
                  {t}
                </button>
              ))}
              <button disabled={!marks.length} onClick={() => save(marks.slice(0, -1))}>
                실행 취소
              </button>
              {tool === '메모' && (
                <input
                  aria-label="가격 메모"
                  value={memo}
                  maxLength={24}
                  onChange={(e) => setMemo(e.target.value)}
                  placeholder="메모 입력 후 차트 선택"
                />
              )}
              <small>
                {error ||
                  (tool === '탐색'
                    ? '기기별 저장'
                    : tool === '추세선' && !start
                      ? '시작점과 끝점을 차례로 선택'
                      : '차트에서 위치 선택')}
              </small>
            </div>
          )}
        </>
      )}
    </div>
  );
}
