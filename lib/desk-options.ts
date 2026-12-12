export const themes = ['블랙 골드', '딥 네이비', '모노크롬'] as const;
export const seasons = ['자동', '기본', '설날', '추석', '크리스마스', '새해'] as const;
export type Group = { name: string; codes: string[] };
export type Options = {
  theme: (typeof themes)[number];
  season: (typeof seasons)[number];
  haptic: boolean;
  groups: Group[];
  range: string;
  line: boolean;
  index: string;
};
export const defaults: Options = {
  theme: '블랙 골드',
  season: '자동',
  haptic: false,
  groups: [],
  range: '1D',
  line: false,
  index: 'kospi',
};
export function validOptions(p: Options): boolean {
  return (
    !!p &&
    themes.includes(p.theme) &&
    seasons.includes(p.season) &&
    typeof p.haptic === 'boolean' &&
    typeof p.line === 'boolean' &&
    ['1D', '1W', '1M', '3M', '1Y'].includes(p.range) &&
    ['kospi', 'kosdaq', 'kospi200', 'kosdaq150'].includes(p.index) &&
    Array.isArray(p.groups) &&
    p.groups.length <= 16 &&
    p.groups.every(
      (g) =>
        g &&
        typeof g.name === 'string' &&
        g.name.trim() &&
        g.name.length <= 14 &&
        Array.isArray(g.codes) &&
        g.codes.length <= 100 &&
        g.codes.every((c) => typeof c === 'string' && /^\d{6}$/.test(c)) &&
        new Set(g.codes).size === g.codes.length,
    ) &&
    new Set(p.groups.map((g) => g.name.trim())).size === p.groups.length
  );
}
export function seasonOn(d: string, s: Options['season']) {
  if (s !== '자동') return s;
  const part = d.slice(5);
  if (part >= '12-20' && part <= '12-26') return '크리스마스';
  if (part >= '12-30' || part <= '01-03') return '새해';
  if (/^2026-02-1[6-8]$|^2027-02-0[6-9]$/.test(d)) return '설날';
  if (/^2026-09-2[4-6]$|^2027-09-1[4-6]$/.test(d)) return '추석';
  return '기본';
}
