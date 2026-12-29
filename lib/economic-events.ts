import { moveDate } from './balta-model';
import { marketClosedReason } from './market-calendar';
export type EconomicEvent = { date: string; label: string; source: string; href: string };
export function schedule(holidays: string[] = []) {
  const events: EconomicEvent[] = [];
  events.push({date:'2027-01-04',label:'새해 첫 거래일 · 선물 09:45, 주식 10:00 개장',source:'한국거래소',href:'https://www.kif.re.kr/KIF/Publication/OthersDetail.aspx?ControlNo=371144&NodeID=402'});
  function add(label: string, source: string, href: string, dates: string[]) {
    for (const d of dates) events.push({ date: '2027-' + d, label, source, href });
  }
  add(
    '한국은행 통화정책방향 결정회의',
    '한국은행',
    'https://www.bok.or.kr/cdnFileSrc/portal/44824ee833934c1c8013acfb996a87ef/2/filedown.pdf',
    ['01-14', '02-25', '04-09', '05-27', '07-15', '08-26', '10-15', '11-25'],
  );
  add('미국 CPI 발표 · 08:30 ET', 'BLS', 'https://www.bls.gov/schedule/news_release/cpi.htm', [
    '01-13',
    '02-11',
    '03-10',
    '04-13',
    '05-12',
    '06-10',
    '07-14',
    '08-11',
    '09-14',
    '10-14',
    '11-10',
    '12-10',
  ]);
  const fed = 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm';
  add('FOMC 회의 종료일 · 미국 현지', 'Fed', fed, [
    '01-27',
    '03-17',
    '04-28',
    '06-09',
    '07-28',
    '09-15',
    '11-17',
  ]);
  add('FOMC 통화정책 전략 회의 종료일 · 미국 현지', 'Fed', fed, ['10-27']);
  for (let month = 1; month <= 12; month++) {
    let d = '2027-' + String(month).padStart(2, '0') + '-08';
    while (new Date(d + 'T00:00Z').getUTCDay() !== 4) d = moveDate(d, 1);
    while (marketClosedReason(d, holidays)) d = moveDate(d, -1);
    events.push({
      date: d,
      label: 'KOSPI200 월물 옵션' + (month % 3 === 0 ? '·분기 선물' : '') + ' 최종거래일 추정',
      source: 'KRX',
      href: 'https://global.krx.co.kr/contents/GLB/02/0201/0201040201/GLB0201040201.jsp',
    });
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}
