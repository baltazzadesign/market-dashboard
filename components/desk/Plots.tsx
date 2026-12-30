'use client';
import { useMemo, useRef, useState, type PointerEvent } from 'react';
import { useTerminalData } from '../dashboard/useTerminalData';
import { useDevice, stockCode, pin, fields, valid } from './Device';
import type { StockFlowResponse } from '@/lib/stock-flow-model';
import type { Radar } from '@/lib/radar';
import { formatNumber as n } from '@/lib/balta-model';

export { fields, valid };
type Point = { t: string; v: number };
type Line = { a: Point; b?: Point; note?: string };
const clamp = (n: number, m: number, M: number) => Math.min(M, Math.max(m, n));
function trace(list: Point[], low: number, high: number) {
  const x = (i: number) => 6 + (i * 388) / Math.max(list.length - 1, 1);
  const y = (v: number) => 143 - (128 * (v - low)) / (high - low || 1);
  const path = list.map(({ v }, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join(' ');
  return { path, x, y };
}
export function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values),
    max = Math.max(...values);
  const { path } = trace(
    values.map((v) => ({ v, t: '' })),
    min,
    max,
  );
  return (
    <svg viewBox="0 0 400 160" className="dn-spark" aria-hidden preserveAspectRatio="none">
      <path d={path + ' L394 160 H6Z'} fill="currentColor" opacity=".08" />
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.65" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
function Canvas({ id, points, unit, digits, monitor }: { monitor:boolean; id: string; points: Point[]; unit: string; digits: number }) {
  const [mode, tool] = useState('조회'),
    [memo, type] = useState(''),
    [start, first] = useState<Point>(),
    [hover, show] = useState<Point>();
  const [limit, zoom] = useState(0),
    [offset, move] = useState(0);
  const [lines, save, error] = useDevice<Line[]>('lines.' + id, []);
  const pointers = useRef(new Map<number, number[]>()),
    gesture = useRef({ gap: 0, bars: 0, pinch: false });
  const size = monitor?points.length:Math.min(points.length, limit || points.length),
    end = points.length - clamp(offset, 0, points.length - size);
  const list = points.slice(end - size, end);
  const vals = list.map((p) => p.v),
    low = Math.min(...vals),
    high = Math.max(...vals),
    pad = (high - low || Math.abs(high) * 0.01 || 1) * 0.08;
  const { x, y, path } = trace(list, low - pad, high + pad);
  const current = (hover && list.find((p) => p.t === hover.t)) || list.at(-1)!;
  const idx = (p: Point) => list.findIndex((q) => q.t === p.t);
  const value = (v: number) => n(v, digits) + unit;
  const ticks = low === high ? [low] : [low, (low + high) / 2, high];
  const timeLabel = (t: string) => t.includes(' ') ? t.split(' ')[1] : t.slice(5);
  function pick(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const ix = clamp(
      Math.round(((((e.clientX - box.left) * 400) / box.width - 6) / 388) * (size - 1)),
      0,
      size - 1,
    );
    const v = low - pad + ((143 - ((e.clientY - box.top) * 160) / box.height) / 128) * (high - low + 2 * pad);
    return { p: list[ix], v: Number(v.toFixed(digits)) };
  }
  const resize = (count: number) => {
    zoom(clamp(Math.round(count), Math.min(6, points.length), points.length));
    show(undefined);
  };
  const gap = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));
  };
  function down(e: PointerEvent<SVGSVGElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const active = pointers.current;
    active.set(e.pointerId, [e.clientX, e.clientY]);
    if (active.size === 1) gesture.current.pinch = false;
    if (active.size === 2) gesture.current = { gap: gap(), bars: size, pinch: true };
  }
  function drag(e: PointerEvent<SVGSVGElement>) {
    const active = pointers.current;
    if (active.has(e.pointerId)) active.set(e.pointerId, [e.clientX, e.clientY]);
    if (active.size === 2 && !monitor) resize((gesture.current.bars * gesture.current.gap) / gap());
    else if (!active.size || !gesture.current.pinch) show(pick(e).p);
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    if (!pointers.current.delete(e.pointerId) || gesture.current.pinch) return;
    const { p, v } = pick(e);
    show(p);
    const a = { t: p.t, v };
    if (monitor || mode === '조회') return;
    if (mode === '추세선' && !start) {
      first(a);
      return;
    }
    if (mode === '메모' && !memo.trim()) return;
    const line: Line =
      mode === '추세선' ? { a: start!, b: a } : mode === '메모' ? { a: p, note: memo.trim() } : { a };
    save([...lines.slice(-39), line]);
    first(undefined);
    tool('조회');
    type('');
  }
  return (
    <>
      <div className="ds-line bt-plot-quote">
        <small>{current.t}</small>
        <b>{value(current.v)}</b>
      </div>
      <div className="bt-plot-area">
        <div className="bt-plot-axis">
          {ticks.map(v=><span key={v} style={{top:y(v)/1.6+'%'}}>{value(v)}</span>)}
        </div>
        <div className="bt-plot-inner">
      <svg
        viewBox="0 0 400 160"
        preserveAspectRatio="none"
        className="dn-plot"
        aria-label={id + ' 차트'}
        onPointerDown={down}
        onPointerMove={drag}
        onPointerUp={up}
        onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
        onPointerLeave={() => show(undefined)}
      >
        {ticks.map(v=><path key={v} d={'M6 ' + y(v) + ' H394'} stroke="currentColor" opacity=".13" strokeDasharray="3 4" />)}
        <path d={path + ' L394 159 H6Z'} fill="var(--accent)" opacity=".055" />
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="1.9" vectorEffect="non-scaling-stroke" />
        <path d={'M' + x(idx(current)) + ' 7V155'} stroke="currentColor" opacity=".4" />
        <circle cx={x(idx(current))} cy={y(current.v)} r="3.5" fill="var(--accent)" />
        {lines.map(({ a, b, note }, i) => {
          const ai = idx(a),
            bi = b ? idx(b) : -1;
          if (note)
            return ai < 0 ? null : (
              <g key={i}>
                <circle cx={x(ai)} cy={y(a.v)} r="6" fill="var(--foreground)" />
                <text x={x(ai)} y={y(a.v) + 3} fontSize="9" fill="var(--surface)" textAnchor="middle">
                  {i + 1}
                </text>
              </g>
            );
          if (b && (ai < 0 || bi < 0)) return null;
          return (
            <g key={i}>
              <line
                x1={b ? x(ai) : 6}
                x2={b ? x(bi) : 394}
                y1={y(a.v)}
                y2={y(b?.v ?? a.v)}
                stroke="var(--up)"
                strokeDasharray={b ? undefined : '5 3'}
                strokeWidth="1.5"
              />
              {!b && (
                <text x="394" y={y(a.v) - 3} textAnchor="end" fontSize="11" fill="currentColor">
                  {value(a.v)}
                </text>
              )}
            </g>
          );
        })}
        {!monitor&&start && idx(start) >= 0 && <circle cx={x(idx(start))} cy={y(start.v)} r="4" fill="var(--up)" />}
      </svg>
          <div className="bt-time-axis"><span>{timeLabel(list[0].t)}</span>{list.length>2&&<span>{timeLabel(list[Math.floor(list.length/2)].t)}</span>}{list.length>1&&<span>{timeLabel(list[list.length-1].t)}</span>}</div>
        </div>
      </div>
      <div className="ds-line">
        <small>{list[0].t.slice(5)}</small>
        <div className="ds-options">
          <button aria-label="축소" disabled={size === points.length} onClick={() => resize(size * 1.6)}>
            −
          </button>
          <button
            onClick={() => {
              zoom(0);
              move(0);
            }}
          >
            {size}개
          </button>
          <button aria-label="확대" disabled={size <= 6} onClick={() => resize(size * 0.65)}>
            ＋
          </button>
        </div>
        <small>{list.at(-1)?.t.slice(5)}</small>
      </div>
      {size < points.length && (
        <input
          aria-label="조회 구간"
          type="range"
          min={size}
          max={points.length}
          value={end}
          onChange={(e) => move(points.length - Number(e.target.value))}
        />
      )}
      <div className="ds-options">
        {['조회', '추세선', '수평선', '메모'].map((m) => (
          <button
            key={m}
            aria-pressed={mode === m}
            onClick={() => {
              first(undefined);
              tool(m);
            }}
          >
            {m}
          </button>
        ))}
        <button disabled={!lines.length} onClick={() => save(lines.slice(0, -1))}>
          되돌리기
        </button>
      </div>
      {mode === '메모' && (
        <input
          aria-label="차트 메모"
          maxLength={70}
          placeholder="메모를 입력한 뒤 표시할 지점을 누르세요"
          value={memo}
          onChange={(e) => type(e.target.value)}
        />
      )}
      {mode === '추세선' && <small>{start ? '끝점을 선택하세요.' : '시작점을 선택하세요.'}</small>}
      {error && <small role="alert">{error}</small>}
      {!!lines.length && (
        <details className="dn-private">
          <summary>저장한 표시 {lines.length}</summary>
          {lines.map(({ a, b, note }, i) => (
            <div key={i} className="ds-line">
              <small>
                {i + 1}. {a.t}　{note || value(a.v) + (b ? ' → ' + value(b.v) : '')}
              </small>
              <button onClick={() => save(lines.filter((_, j) => j !== i))}>삭제</button>
            </div>
          ))}
        </details>
      )}
    </>
  );
}
export function Plot({
  code,
  monitor = false,
  mini = false,
  preview = false,
}: {
  code: string;
  monitor?: boolean;
  mini?: boolean;
  preview?: boolean;
}) {
  const stock = stockCode(code),
    key = code as keyof typeof fields;
  const flow = useTerminalData<StockFlowResponse>(
    stock ? '/api/market/stock-flow?range=3M&code=' + code : null,
    preview ? 0 : 300000,
  );
  const market = useTerminalData<Radar>(!stock && valid(code) ? '/api/desk/radar' : null, 60000);
  const points = useMemo(
    () =>
      stock
        ? (flow.data?.rows || []).filter((x) => x.close > 0).map((x) => ({ t: x.date, v: x.close }))
        : (market.data?.rows || []).flatMap((x) =>
            x[key] == null ? [] : [{ t: x.date + ' ' + x.time, v: x[key]! }],
          ),
    [flow.data, market.data, stock, key],
  );
  const label = stock ? flow.data?.name || code : fields[key];
  const digits = code === 'kospi' || code === 'kosdaq' ? 2 : 0,
    unit = stock ? '원' : code.endsWith('Flow') ? '억' : '';
  const feed = stock ? flow : market;
  return (
    <div className="ds-stack dn-series">
      <div className="ds-line">
        <h3>
          {label}　<small>{stock ? '3개월 일봉' : '정규장'}</small>
        </h3>
        {!mini && !monitor && <button onClick={() => pin(code)}>고정</button>}
      </div>
      {feed.error && <small role="alert">{feed.error}</small>}
      {!points.length ? (
        <small>{feed.loading ? '불러오는 중…' : '저장된 값이 없습니다.'}</small>
      ) : mini ? (
        <>
          <div className="ds-line">
            <strong>{n(points.at(-1)?.v, digits) + unit}</strong>
            <small>{points.at(-1)?.t}</small>
          </div>
          <Spark values={points.map((p) => p.v)} />
        </>
      ) : (
        <Canvas
          monitor={monitor}
          key={code + (market.data?.date || '')}
          id={code + (market.data?.date || '')}
          points={points}
          unit={unit}
          digits={digits}
        />
      )}
    </div>
  );
}
