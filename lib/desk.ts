import { type MarketRow, minuteLabel, isValidDate, formatNumber as n } from './balta-model';
import { calculateMarketPulse, type MarketPulse, type PulseSectorSnapshot } from './market-pulse';
export const panels = {
  stats: '지수 · Market Pulse',
  charts: '가격 · 수급 차트',
  context: '시장 요약 · 이벤트',
  watch: '관심 종목',
  capital: '자금 흐름',
  flows: '투자자 세부 수급',
  ranks: '환율 · 순위 · 뉴스',
  heat: '업종 · 종목 지도',
  links: '빠른 메뉴',
};
export type Panel = keyof typeof panels;
export const modes = ['기본', '트레이딩', '집중', '브리핑', '멀티 모니터', '간편'] as const;
export type Mode = (typeof modes)[number];
export const dockDefaults = ['/', '/flow', '/ai-trading', '/stock-flow', '/pulse'];
export type Layout = { mode: Mode; order: Panel[]; hidden: Panel[]; half: Panel[]; widths?:Partial<Record<Panel,number>>; dock: string[] };
export const preset = (mode: Mode): Layout => {
  const list: Record<Mode, Panel[]> = {
    기본: Object.keys(panels) as Panel[],
    트레이딩: ['stats', 'charts', 'watch', 'ranks', 'context', 'flows', 'heat', 'capital'],
    집중: ['charts', 'stats'],
    브리핑: ['context', 'stats', 'capital', 'heat', 'charts', 'flows'],
    '멀티 모니터': ['charts', 'stats', 'context', 'ranks', 'watch', 'flows', 'capital', 'heat'],
    간편: ['stats', 'watch', 'context', 'charts'],
  };
  const visible = list[mode],
    hidden = (Object.keys(panels) as Panel[]).filter((x) => !visible.includes(x));
  return {
    mode,
    order: [...visible, ...hidden],
    hidden,
    half: ['기본', '트레이딩', '멀티 모니터'].includes(mode) ? ['watch', 'context'] : [],
    dock: dockDefaults,
  };
};
export const unique = <T>(a: T[]) => [...new Set(a)];
export function layoutOf(x?: Partial<Layout>): Layout {
  const base = preset(modes.includes(x?.mode as Mode) ? x!.mode! : '기본');
  const keys = (a: Panel[] | undefined, d: Panel[]) =>
    Array.isArray(a) ? unique(a.filter((k) => Object.hasOwn(panels, k))) : d;
  const dock = Array.isArray(x?.dock)
    ? unique(
        x.dock.filter(
          (t) =>
            typeof t === 'string' &&
            [
              '/',
              '/flow',
              '/ai-trading',
              '/stock-flow',
              '/pulse',
              '/command','/equity','/events','/smart-money','/monitor','/lab','/compare','/atlas','/practice','/close','/dna','/charts','/glance',
              '/journal',
              '/alerts',
              '/replay',
              '/history',
              '/research',
              '/daily',
              '/ai-research',
              '/board',
              '/mypage',
            ].includes(t),
        ),
      )
    : [];
  return {
    ...base,
    order: unique([...keys(x?.order, []), ...base.order]),
    hidden: keys(x?.hidden, base.hidden).slice(0, base.order.length - 1),
    half: keys(x?.half, base.half),
    ...(x?.widths&&typeof x.widths==='object'?{widths:Object.fromEntries(Object.entries(x.widths).filter(([k,w])=>Object.hasOwn(panels,k)&&[4,6,8,12].includes(w)))}:{}),
    dock: dock.length === 5 ? dock : base.dock,
  };
}
export type Ticket = {
  id: string;
  date: string;
  minute: number;
  code: string;
  name: string;
  entry: number;
  quantity: number;
  exit: number | null;
  closed: string;
  closeMinute: number;
  pattern: string;
  mistake: string;
  note: string;
  context?: string;
};
export type Bookmark = { id: string; date: string; minute: number; note: string };
export type SignalRule = {
  code: string;
  target: number;
  side: 'above' | 'below';
  volume: number;
  ai: boolean;
};
export type Rules = {
  quiet?:{start:string;end:string}
  priority?:'all'|'stock'|'price'
  enabled: boolean;
  flow: boolean;
  delay: boolean;
  pulse: number;
  stocks: SignalRule[];
};
export type Notice = { id: string; stamp: string; title: string; href: string };
export const defaultRules: Rules = { enabled: false, flow: true, delay: true, pulse: 70, stocks: [] };
export function validRules(r: Rules): r is Rules {
  return (
    r &&
    (r.priority===undefined||['all','stock','price'].includes(r.priority))&&
    (r.quiet===undefined||!!r.quiet&&[r.quiet.start,r.quiet.end].every(v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)))&&
    [r.enabled, r.flow, r.delay].every((t) => typeof t === 'boolean') &&
    Number.isInteger(r.pulse) &&
    r.pulse >= 0 &&
    r.pulse <= 100 &&
    Array.isArray(r.stocks) &&
    r.stocks.length <= 5 &&
    r.stocks.every(
      (t) =>
        t &&
        typeof t.code === 'string' &&
        /^\d{6}$/.test(t.code) &&
        typeof t.ai === 'boolean' &&
        ['above', 'below'].includes(t.side) &&
        Number.isFinite(t.volume) &&
        t.volume >= 0 &&
        t.volume <= 1000 &&
        Number.isInteger(t.target) &&
        t.target >= 0 &&
        t.target < 1e10,
    ) &&
    unique(r.stocks.map((t) => t.code)).length === r.stocks.length
  );
}
export function validTime(t: Bookmark | Ticket) {
  return (
    t &&
    typeof t.id === 'string' &&
    /^[a-f0-9-]{36}$/.test(t.id) &&
    typeof t.date === 'string' &&
    isValidDate(t.date) &&
    Number.isInteger(t.minute) &&
    t.minute >= 0 &&
    t.minute < 1440 &&
    typeof t.note === 'string' &&
    t.note.length <= 1500
  );
}
export function validTrade(t: Ticket) {
  const positive = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 1e10;
  return (
    validTime(t) &&
    typeof t.code === 'string' &&
    /^\d{6}$/.test(t.code) &&
    [t.name, t.pattern, t.mistake].every((x) => typeof x === 'string' && x.length <= 50) &&
    positive(t.quantity) &&
    Number.isInteger(t.quantity) &&
    positive(t.entry) &&
    Number.isSafeInteger(Math.round(t.quantity * t.entry)) &&
    (t.exit === null ||
      (positive(t.exit) &&
        Number.isSafeInteger(Math.round(t.quantity * t.exit)) &&
        typeof t.closed === 'string' &&
        isValidDate(t.closed) &&
        Number.isInteger(t.closeMinute) &&
        t.closeMinute >= 0 &&
        t.closeMinute < 1440 &&
        (t.closed > t.date || (t.closed === t.date && t.closeMinute >= t.minute))))
  );
}
export function stats(rows: Ticket[]) {
  let cost = 0,
    amount = 0,
    wins = 0,
    count = 0;
  for (const t of rows)
    if (t.exit != null) {
      cost += t.entry * t.quantity;
      amount += (t.exit - t.entry) * t.quantity;
      wins += Number(t.exit > t.entry);
      count++;
    }
  return {
    amount,
    count,
    wins,
    rate: cost ? (100 * amount) / cost : null,
    win: count ? (100 * wins) / count : null,
  };
}
export function pulseSeries(
  rows: MarketRow[],
  market: MarketPulse['market'] = 'combined',
  snapshot: PulseSectorSnapshot | null = null,
) {
  const regular = rows.filter((r) => r.session === 'REGULAR' && r.minute >= 540 && r.minute <= 930);
  return regular.map((row, i) => ({
    minute: row.minute,
    pulse: calculateMarketPulse(regular.slice(Math.max(0, i - 16), i + 1), snapshot, market),
  }));
}
export function contributions(p: MarketPulse) {
  return p.factors.map((f) => ({
    name: f.name,
    points: !p.coverage || f.value === null ? null : (50 * f.weight * f.value) / p.coverage,
  }));
}
export function summarize(rows: MarketRow[], p: MarketPulse) {
  const r = rows.at(-1);
  if (!r) return '시장 기록 대기 중';
  const diff = r.breadthSource === 'LIVE' ? '상승 ' + n(r.up) + ' · 하락 ' + n(r.down) : '시장폭 대기';
  const flow =
    r.flowSource === 'LIVE'
      ? '외인 ' + n(r.foreignFlow, 0, true) + '억 · 기관 ' + n(r.instFlow, 0, true) + '억'
      : '수급 대기';
  return [
    r.time + ' 기준',
    r.kospi == null ? '' : 'KOSPI ' + n(r.kospi, 2),
    p.score == null ? '' : 'Pulse ' + p.score + ' ' + p.regime,
    diff,
    flow,
  ]
    .filter(Boolean)
    .join(' · ');
}
export function transitions(rows: MarketRow[]) {
  return rows.flatMap((r, i) => {
    const a = rows[i - 1];
    if (
      !a ||
      a.flowSource !== 'LIVE' ||
      r.flowSource !== 'LIVE' ||
      r.minute - a.minute > 5 ||
      r.session !== a.session
    )
      return [];
    return (['foreignFlow', 'instFlow'] as const).flatMap((k) => {
      const v = r[k],
        u = a[k];
      if (v == null || u == null || !((v > 0 && u <= 0) || (v < 0 && u >= 0))) return [];
      return [
        {
          id: r.date + r.time + k,
          date: r.date,
          time: r.time,
          minute: r.minute,
          label: (k === 'foreignFlow' ? '외국인' : '기관') + (v > 0 ? ' 순매수' : ' 순매도') + ' 전환',
          message: n(v, 0, true) + '억원',
          direction: v > 0 ? ('up' as const) : ('down' as const),
          level: '중' as const,
          source: '차트 분석' as const,
          type: 'NET_CROSS',
          diff: r.diff,
          marketScore: r.marketScore,
        },
      ];
    });
  });
}
export function intervalText(data: MarketRow[], lo: number, hi: number) {
  const rows = data.filter((r) => lo <= r.minute && r.minute <= hi),
    a = rows[0],
    b = rows.at(-1);
  if (!a || !b || a === b) return '';
  const flow = a.flowSource === 'LIVE' && b.flowSource === 'LIVE';
  return [
    minuteLabel(a.minute) + '–' + minuteLabel(b.minute),
    ...(['kospi', 'kosdaq', 'foreignFlow', 'instFlow'] as const).map((k, i) => {
      const x = a[k],
        y = b[k];
      if (x == null || y == null || (i >= 2 && !flow)) return '';
      return (
        ['코스피', '코스닥', '외인', '기관'][i] +
        ' ' +
        (i < 2 ? (x ? n((y / x - 1) * 100, 2, true) + '%' : '—') : n(y - x, 0, true) + '억')
      );
    }),
  ]
    .filter(Boolean)
    .join('  ·  ');
}
