import { isValidDate } from './balta-model';

type Signal = { date: string; minute: number; price: number };
export function journalLink(stock:{code:string;name:string}, signal?:Signal) {
  const p = new URLSearchParams({ code:stock.code, name:stock.name.slice(0,50) });
  if (signal) {
    p.set('date',signal.date);
    p.set('minute',String(signal.minute));
    p.set('price',String(signal.price));
  }
  return '/journal?'+p;
}

export function signalDraft(p:URLSearchParams,today:string) {
  const date=p.get('date')??'', minute=Number(p.get('minute')), price=Number(p.get('price'));
  if (!/^\d{6}$/.test(p.get('code')??'') || !isValidDate(date) || date>today ||
    !Number.isInteger(minute) || minute<540 || minute>930 || !Number.isFinite(price) || price<=0 || price>1e10) return {};
  return {date,minute,entry:price,note:'AI 매매 후보 기준 · 실제 체결 시각과 매수가를 확인하세요.'};
}
