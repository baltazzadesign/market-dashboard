'use client';
import { useId,useEffect, useRef, useState } from 'react';
import { formatNumber as n } from '@/lib/balta-model';
import { barKey, chartWindow, type Viewport } from '@/lib/futures-chart';
import type { PlotBar } from '@/lib/futures-model';
import s from './FuturesChart.module.css';

const up = '#ff666b',
  down = '#55aaff',
  gold = '#edce98';
const color = (bar: PlotBar) => (bar.close >= bar.open ? up : down);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const kstDay = (bar: PlotBar) =>
  bar.timestamp && Number.isFinite(Date.parse(bar.timestamp))
    ? new Date(Date.parse(bar.timestamp) + 9 * 3600000).toISOString().slice(5, 10).replace('-', '/')
    : '';

export function FuturesPlot({
  bars,
  line,
  intraday,
  view,
  change,
}: {
  bars: PlotBar[];
  line: boolean;
  intraday: boolean;
  view: Viewport;
  change: (view: Viewport) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const shade=useId();
  const [{ width, height }, resize] = useState({ width: 600, height: 300 });
  const [focus, select] = useState<string>();
  const pinch = useRef<{ distance: number; count: number; anchor: number; fraction: number } | null>(null);
  const drag = useRef<{ x: number; start: number; moved: boolean; id: number } | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) resize({ width, height });
    });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const left = 6,
    right = width - 69,
    top = 12,
    floor = height - 26;
  const span = Math.max(1, right - left);
  const { start, end, count } = chartWindow(bars, span, view);
  const visible = bars.slice(start, end);
  const step = span / count;
  const volume = Math.max(0, ...visible.map((b) => b.volume ?? 0));
  const bottom = floor - (volume ? Math.min(68, height * 0.18) : 0);
  const min = Math.min(...visible.map((b) => (line ? b.close : b.low))),
    max = Math.max(...visible.map((b) => (line ? b.close : b.high)));
  const pad = (max - min) * 0.16 || Math.max(0.1, min * 0.001);
  const y = (price: number) => top + ((max + pad - price) / (max - min + 2 * pad)) * (bottom - top);
  const x = (i: number) => left + (i + 0.5) * step;
  const body = Math.min(16, step * 0.72);
  const active = focus ? visible.findIndex((b) => barKey(b) === focus) : -1;
  const cursor = active < 0 ? count - 1 : active;
  const chosen = visible[cursor],
    py = y(chosen.close);
  const groups: number[][] = [];
  visible.forEach((b, i) => {
    if (!i || b.breakBefore) groups.push([]);
    groups.at(-1)!.push(i);
  });
  // Keep every data break in the series, but avoid shading each individual bar.
  const boundaries=new Set<number>();
  let lastMark=-Infinity;
  for(const [i] of groups){
    if(!i)continue;
    if((i-lastMark)*step>=65 || visible[i].session!==visible[i-1].session || visible[i].contract_code!==visible[i-1].contract_code){
      boundaries.add(i);lastMark=i;
    }
  }
  const ticks = Math.min(count, Math.max(2, Math.floor(span / 66)));
  const priceStep = (max - min + pad * 2) / Math.max(3, Math.floor((bottom - top) / 45));
  const magnitude = 10 ** Math.floor(Math.log10(priceStep));
  const unit = Math.max(
    0.01,
    ([1, 2, 2.5, 4, 5, 6, 8].find((v) => v * magnitude >= priceStep) ?? 10) * magnitude,
  );
  const firstTick = Math.ceil((min - pad) / unit);
  const prices = Array.from(
    { length: Math.max(0, Math.floor((max + pad) / unit) - firstTick + 1) },
    (_, i) => (firstTick + i) * unit,
  );

  function moveTo(offset: number, size = count) {
    const stop = clamp(offset + size, size, bars.length);
    change({
      count: size >= bars.length ? Infinity : size,
      end: stop === bars.length ? undefined : barKey(bars[stop - 1]),
    });
    select(undefined);
  }
  function zoom(ratio: number) {
    const size = clamp(Math.round(count * ratio), Math.min(8, bars.length), bars.length);
    moveTo(end - size, size);
  }
  function point(clientX: number) {
    const i = clamp(
      Math.floor((clientX - box.current!.getBoundingClientRect().left - left) / step),
      0,
      count - 1,
    );
    select(barKey(visible[i]));
  }

  return (
    <>
      <div className={s.readout}>
        <div>
          <b>
            {intraday ? kstDay(chosen) + ' ' + chosen.time : chosen.time}{' '}
            {chosen.session === 'NIGHT' ? '야간' : '주간'}
          </b>
          {chosen.partial && <em>부분 수집</em>}
          <span>
            거래량 <strong>{n(chosen.volume)}</strong>
          </span>
        </div>
        <div>
          {(['open', 'high', 'low', 'close'] as const).map((k, i) => (
            <span key={k}>
              {['시', '고', '저', '종'][i]}{' '}
              <strong style={{ color: [undefined, up, down, gold][i] }}>{n(chosen[k], 2)}</strong>
            </span>
          ))}
        </div>
      </div>
      <div ref={box} className={s.plot+' bt-futures-plot'}>
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`선물 ${line ? '라인' : '캔들'} 차트 · ${visible[0].time} ~ ${visible.at(-1)!.time} · 좌우 방향키로 봉 선택`}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              select(undefined);
              return;
            }
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const at = clamp(start + cursor + (e.key === 'ArrowLeft' ? -1 : 1), 0, bars.length - 1);
            if (at < start) moveTo(at);
            if (at >= end) moveTo(at - count + 1);
            select(barKey(bars[at]));
          }}
          onTouchStart={(e) => {
            if (e.touches.length !== 2) return;
            drag.current = null;
            const [a, b] = [e.touches[0], e.touches[1]];
            const fraction = clamp(
              ((a.clientX + b.clientX) / 2 - e.currentTarget.getBoundingClientRect().left - left) / span,
              0,
              1,
            );
            pinch.current = {
              distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
              count,
              anchor: start + count * fraction,
              fraction,
            };
          }}
          onTouchMove={(e) => {
            const origin = pinch.current;
            if (!origin || e.touches.length !== 2) return;
            const [a, b] = [e.touches[0], e.touches[1]];
            const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
            const size = clamp(
              Math.round((origin.count * origin.distance) / Math.max(1, distance)),
              Math.min(8, bars.length),
              bars.length,
            );
            moveTo(Math.round(origin.anchor - size * origin.fraction), size);
          }}
          onTouchEnd={() => {
            pinch.current = null;
          }}
          onTouchCancel={() => {
            pinch.current = null;
          }}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            drag.current = { x: e.clientX, start, moved: false, id: e.pointerId };
            e.currentTarget.setPointerCapture(e.pointerId);
            point(e.clientX);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) {
              if (e.pointerType === 'mouse') point(e.clientX);
              return;
            }
            if (d.id !== e.pointerId) return;
            const dx = d.x - e.clientX;
            if (count < bars.length && (d.moved || Math.abs(dx) > 6)) {
              d.moved = true;
              moveTo(d.start + Math.round(dx / step));
            } else point(e.clientX);
          }}
          onLostPointerCapture={(e) => {
            if (drag.current?.id === e.pointerId) drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
            select(undefined);
          }}
          onPointerLeave={(e) => {
            if (!drag.current && e.pointerType === 'mouse') select(undefined);
          }}
        >
          {groups.map(([i, ...rest]) => {
            const a = left + i * step,
              length = (rest.length + 1) * step,
              night = visible[i].session === 'NIGHT';
            return (
              <g key={i}>
                {night && <rect x={a} width={length} y={top} height={floor - top} fill="#8e80de12" />}
                {intraday && boundaries.has(i) && (
                  <line x1={a} x2={a} y1={top} y2={floor} stroke="#968779" strokeOpacity=".52" strokeDasharray="3 6" />
                )}
              </g>
            );
          })}
          {prices.map((price) => (
            <g key={price}>
              <line x1={left} x2={right} y1={y(price)} y2={y(price)} stroke="#ffffff10" />
              {Math.abs(py - y(price)) > 18 && (
                <text x={width - 5} y={y(price) + 4} textAnchor="end">
                  {n(price, 2)}
                </text>
              )}
            </g>
          ))}
          {Array.from({ length: ticks }, (_, j) => {
            const i = Math.round((j * (count - 1)) / Math.max(1, ticks - 1)),
              bar = visible[i];
            return (
              <g key={i}>
                <line x1={x(i)} x2={x(i)} y1={top} y2={floor} stroke="#ffffff09" />
                <text x={clamp(x(i), left + 19, right - 19)} y={height - 7} textAnchor="middle">
                  {intraday ? bar.time : bar.time.slice(5).replace('-', '/')}
                </text>
              </g>
            );
          })}
          {volume > 0 && <line x1={left} x2={right} y1={bottom} y2={bottom} stroke="#ffffff24" />}
          {visible.map((b, i) => (
            <g key={i}>
              {!line && (
                <>
                  <line
                    x1={x(i)}
                    x2={x(i)}
                    y1={y(b.high)}
                    y2={y(b.low)}
                    stroke={color(b)}
                    strokeWidth={Math.min(1.45, step)}
                  />
                  <rect
                    x={x(i) - body / 2}
                    y={Math.min(y(b.open), y(b.close))}
                    width={body}
                    height={Math.max(1.4, Math.abs(y(b.open) - y(b.close)))}
                    fill={color(b)}
                  />
                </>
              )}
              {!!b.volume && (
                <rect
                  x={x(i) - body / 2}
                  y={floor - (b.volume / volume) * (floor - bottom - 6)}
                  width={body}
                  height={(b.volume / volume) * (floor - bottom - 6)}
                  fill={color(b)}
                  opacity={i === active ? 1 : 0.52}
                />
              )}
            </g>
          ))}
          {line&&<defs><linearGradient id={shade} x2="0" y2="1"><stop stopColor={gold} stopOpacity=".19"/><stop offset="1" stopColor={gold} stopOpacity=".01"/></linearGradient></defs>}
          {line&&groups.map(g=>g.length>1&&<polygon key={g[0]} fill={'url(#'+shade+')'} points={[x(g[0])+','+bottom,...g.map(i=>x(i)+','+y(visible[i].close)),x(g[g.length-1])+','+bottom].join(' ')}/>)}
          {line &&
            groups.map((g) =>
              g.length === 1 ? (
                <circle key={g[0]} cx={x(g[0])} cy={y(visible[g[0]].close)} r={2.3} fill={gold} />
              ) : (
                <polyline
                  key={g[0]}
                  fill="none"
                  stroke={gold}
                  strokeWidth={2.25}
                  strokeLinejoin="round"
                  points={g.map((i) => x(i) + ',' + y(visible[i].close)).join(' ')}
                />
              ),
            )}
          {!line &&
            max > min &&
            [max, min].map((price, j) => {
              const index = visible.findIndex((b) => (j ? b.low : b.high) === price);
              return (
                <text
                  key={j}
                  x={clamp(x(index), left + 36, right - 36)}
                  y={y(price) + (j ? 15 : -9)}
                  textAnchor="middle"
                  style={{ fill: j ? down : up, fontWeight: 600 }}
                >
                  {j ? '저' : '고'} {n(price, 2)}
                </text>
              );
            })}
          {active >= 0 && (
            <>
              <line x1={x(active)} x2={x(active)} y1={top} y2={floor} stroke={gold} strokeDasharray="3 3" />
              <g><circle cx={x(active)} cy={py} r={8} fill={gold} opacity={0.16}/><circle cx={x(active)} cy={py} r={4} fill={gold} stroke="#151515" /></g>
            </>
          )}
          <line x1={left} x2={right} y1={py} y2={py} stroke={gold} opacity={0.78} strokeDasharray="4 4" />
          <rect x={right + 1} y={py - 11} width={67} height={22} rx={6} fill={active >= 0 ? gold : color(chosen)} />
          <text x={right + 34} y={py + 4} textAnchor="middle" style={{ fill: '#1a150f', fontWeight: 700 }}>
            {n(chosen.close, 2)}
          </text>
        </svg>
      </div>
      <div className={s.nav}>
        <button aria-label="봉 간격 좁히기" disabled={count === bars.length} onClick={() => zoom(1.5)}>
          −
        </button>
        <button aria-label="봉 간격 넓히기" disabled={count <= 8} onClick={() => zoom(0.67)}>
          +
        </button>
        <input
          type="range"
          min={0}
          max={bars.length - count}
          aria-label="선물 차트 구간 이동"
          disabled={count === bars.length}
          value={start}
          onChange={(e) => moveTo(Number(e.target.value))}
        />
        <button aria-pressed={count === bars.length} onClick={() => moveTo(0, bars.length)}>
          전체
        </button>
        <button
          onClick={() => {
            change(end < bars.length ? { count } : {});
            select(undefined);
          }}
        >
          최신
        </button>
      </div>
      <div className={s.hint}>
        <span>
          {chosen.contract_code} · {count} / {bars.length}봉
        </span>
        <span>
          {intraday ? 'KST · 공백 압축' : '거래일 기준'}
          {end < bars.length ? ' · 과거 구간' : ''}
        </span>
      </div>
    </>
  );
}
