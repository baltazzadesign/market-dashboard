import { type Layout, type Panel } from './desk';

export const widths = [4, 6, 8, 12];
export function columns(draft: Layout, k: Panel) {
  return draft.widths?.[k] ?? (draft.half.includes(k) ? 6 : 12);
}
export function resizeCard(draft: Layout, k: Panel, width: number): Layout {
  if (!widths.includes(width)) return draft;
  return {
    ...draft,
    half: [...draft.half.filter((x) => x !== k), ...(width === 6 ? [k] : [])],
    widths: { ...draft.widths, [k]: width },
  };
}
export function moveCard(draft: Layout, k: Panel, target: Panel): Layout {
  const at = draft.order.indexOf(target);
  if (at < 0 || k === target || !draft.order.includes(k)) return draft;
  const order = draft.order.filter((x) => x !== k);
  order.splice(at, 0, k);
  return { ...draft, order };
}
