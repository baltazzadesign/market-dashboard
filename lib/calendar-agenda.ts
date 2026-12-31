import { MARKET_HOLIDAYS_2026, MARKET_HOLIDAYS_2027, marketClosedReason } from "./market-calendar";
import { almanacDays, bankReleases, governmentDays, seasons } from "./calendar-dates";

export const categories = {
  holiday: "공휴일", memorial: "기념일", economy: "경제", market: "증시", seasonal: "절기·명절"
} as const;
export type EventKind = keyof typeof categories;
export type CalendarEvent = {
  date: string;
  title: string;
  kind: EventKind;
  time?: string;
  detail?: string;
  source: string;
  url?: string;
  alsoMemorial?: boolean;
};

export const FIRST_MONTH = "2026-01";
export const LAST_MONTH = "2027-12";
export const hasAgenda = (month:string) => month >= FIRST_MONTH && month <= LAST_MONTH;
export const kinds=Object.keys(categories) as EventKind[];
export function matchesKind(event:CalendarEvent, filter:EventKind|"all"){
  return filter==="all" || event.kind===filter || (filter==="memorial" && event.alsoMemorial===true);
}

type Source = [name:string, url?:string];
const law:Source=["국가법령정보센터","https://www.law.go.kr/LSW/lsInfoP.do?lsId=002065"];
const krx:Source=["한국거래소","https://www.krx.co.kr/contents/RGL/04/04030203/RGL04030203.jsp"];
const krxNotice:Source=["한국거래소","https://kind.krx.co.kr/external/2026/12/17/000119/20261216003059/99303.htm"];
const nyse:Source=["NYSE","https://www.nyse.com/trade/hours-calendars"];
const fed:Source=["미 연준","https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm"];
const fedRevision:Source=["미 연준","https://www.federalreserve.gov/newsevents/pressreleases/monetary20261112a.htm"];
const pad = (n:number)=>String(n).padStart(2,"0");
const iso = (year:number, code:string)=>year+"-"+code.slice(0,2)+"-"+code.slice(2,4);
const regions={US:"America/New_York",EU:"Europe/Berlin"} as const;

function hourFormatter(timeZone:string){
  return new Intl.DateTimeFormat("en-GB",{timeZone,hour:"2-digit",hourCycle:"h23"});
}
const regionHours={US:hourFormatter(regions.US),EU:hourFormatter(regions.EU)};

// The scheduled times below occur after the DST transition hour. Use the local
// clock offset on that day, then convert the entire timestamp including the date.
export function toSeoul(date:string, clock:string, region:keyof typeof regions){
  const noon=Date.parse(date+"T12:00:00Z");
  const localHour=Number(regionHours[region].format(noon));
  const stamp=Date.parse(date+"T"+clock+":00Z")+(12-localHour+9)*3600000;
  const kst=new Date(stamp).toISOString();
  return {date:kst.slice(0,10),time:kst.slice(11,16)};
}

function buildYear(year:2026|2027) {
  const output:CalendarEvent[]=[];
  const next=year===2027;
  const annual:Source=["한국천문연구원","https://astro.kasi.re.kr/kor/life/post/calendarData?year="+year];
  const holidays=next?MARKET_HOLIDAYS_2027:MARKET_HOLIDAYS_2026;
  function add(date:string,title:string,kind:EventKind,[source,url]:Source,time?:string,detail?:string){
    output.push({date,title,kind,source,url,time,detail});
  }
  // Weekend labels are read from the annual tables, not the weekday-only KRX predicate.
  for(const [date,title] of Object.entries(holidays)){
    if(date.endsWith("-12-31")) {
      add(date,"KRX 연말 휴장","market",next?krx:krxNotice,undefined,"국내 증시 휴장 · 공휴일 아님");
      continue;
    }
    const national=["삼일절","제헌절","광복절","개천절","한글날"].includes(title);
    const label=national?"국경일 · 공휴일":title.includes("대체")?"대체공휴일":"법정 공휴일";
    const src:Source=!next && ["노동절","제헌절"].includes(title) ? ["국가법령정보센터","https://www.law.go.kr/법령/관공서의공휴일에관한규정"] : annual;
    add(date,title,"holiday",src,undefined,label+" · 국내 증시 휴장");
  }
  for(const list of [governmentDays,almanacDays,seasons]){
    for(const [name,d26,d27] of list){
      const [code,time]=(next?d27:d26).split(" ");
      if(!code)continue;
      const date=iso(year,code);
      const same=output.find(e=>e.date===date&&e.title===name);
      if(same){same.alsoMemorial=true;continue;}
      const seasonal=list===seasons;
      add(date,name,seasonal?"seasonal":"memorial",list===governmentDays?law:annual,time,
        seasonal?(time?"24절기 · 절입 시각":"전통 명절·잡절"):list===governmentDays?"정부 기념일":"월력요항 기념일");
    }
  }
  const examId=next?"156692078":"156793207";
  add(iso(year,next?"1118":"1119"),(year+1)+"학년도 대학수학능력시험","memorial",
    ["대한민국 정책브리핑","https://www.korea.kr/briefing/"+(next?"pressReleaseView":"policyBriefingView")+".do?newsId="+examId],undefined,"국가 시험 · 공휴일 아님");

  const minutes:Source=["한국은행","https://www.bok.or.kr/portal/singl/crncyPolicyDrcMtg/listYear.do?menuNo=200755&mtgSe=A&pYear="+year];
  const bok:Source=["한국은행","https://www.bok.or.kr/portal/bbs/B0000501/view.do?menuNo=201264&nttId="+(next?"11067672":"10095030")];
  function series(codes:string,title:string,source:Source,clock?:string,detail?:string){
    for(const code of codes.split(" "))add(iso(year,code),title,"economy",source,clock,detail);
  }
  series(next?"0114 0225 0409 0527 0715 0826 1015 1125":"0115 0226 0410 0528 0716 0827 1022 1126",
    "한국 기준금리 결정",minutes,undefined,"금융통화위원회 통화정책방향 결정회의");
  for(const [yr,title,clock,codes] of bankReleases)if(year===yr)series(codes,title,bok,clock);
  if(!next){
    series("0203 0306 0402 0506 0602 0702 0804 0902 1002 1103 1202 1231","한국 소비자물가 CPI",
      ["국가데이터처","https://www.kostat.go.kr/boardDownload.es?bid=5146&list_no=443886&seq=3"],"08:00");
    series("0211 0318 0415 0513 0611 0715 0812 0909 1016 1111 1216","한국 고용동향",
      ["국가데이터처","https://mods.go.kr/boardDownload.es?bid=5167&list_no=444079&seq=1"],"08:00");
  }
  series(next?"0122 0318 0428 0611 0722 0922 1029 1217":"0123 0319 0428 0616 0731 0918 1030 1218",
    "일본 BOJ 금리 결정",["일본은행","https://www.boj.or.jp/en/mopo/mpmsche_minu/"],undefined,"금융정책결정회의 마지막 날");

  const bls:Source=["미 노동통계국","https://www.bls.gov/schedule/"+year+"/home.htm"];
  const bea:Source=["미 경제분석국","https://www.bea.gov/news/schedule/"+(next?"next-year":"full")];
  const ecb:Source=["유럽중앙은행",next?"https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html":"https://www.ecb.europa.eu/press/tvservices/webcast/html/index.en.html"];
  function overseas(codes:string,title:string,src:Source,clock="08:30",region:keyof typeof regions="US",note=""){
    for(const code of codes.split(" ")){
      const localDate=iso(year,code);
      const {date,time}=toSeoul(localDate,clock,region);
      const info=(region==="US"?"미 동부 ":"중부유럽 ")+localDate.slice(5).replace("-","/")+" "+clock;
      add(date,title,"economy",src,time,note?note+" · "+info:info);
    }
  }
  overseas(next?"0127 0317 0428 0609 0728 0915 1117":"0128 0318 0429 0617 0729 0916 1028 1209",
    "미국 FOMC 금리 결정",next?fedRevision:fed,"14:00","US",next?"연준 예정 일정":"");
  if(next)add("2027-10-26","미국 FOMC 전략회의","economy",fedRevision,undefined,"미 동부 10/26~27 · 금리 결정 발표 없음");
  overseas(next?"0204 0318 0429 0610 0722 0909 1028 1216":"0205 0319 0430 0611 0723 0910 1029 1217",
    "유로존 ECB 금리 결정",ecb,"14:15","EU");
  overseas(next?"0105 0202 0309 0330 0504 0602 0629 0803 0831 1005 1102 1201":"0107 0205 0313 0331 0505 0602 0630 0804 0901 0929 1103 1201",
    "미국 구인·이직 JOLTS",bls,"10:00");
  overseas(next?"0108 0205 0305 0402 0507 0604 0702 0806 0903 1008 1105 1203":"0109 0211 0306 0403 0508 0605 0702 0807 0904 1002 1106 1204",
    "미국 고용보고서 · 비농업 고용",bls);
  overseas(next?"0113 0211 0310 0413 0512 0610 0714 0811 0914 1014 1110 1210":"0113 0213 0311 0410 0512 0610 0714 0812 0911 1014 1110 1210",
    "미국 소비자물가 CPI",bls);
  overseas(next?"0114 0212 0312 0414 0513 0611 0715 0810 0910 1015 1112 1215":"0114 0130 0227 0318 0414 0513 0611 0715 0813 0910 1015 1113 1215",
    "미국 생산자물가 PPI",bls);
  if(!next)overseas("0122","미국 개인소비지출 PCE",bea,"10:00");
  overseas(next?"0128 0225 0331 0429 0527 0625 0729 0825 0930 1028 1124 1222":"0220 0313 0409 0430 0528 0625 0730 0826 0930 1029 1125 1223",
    "미국 개인소비지출 PCE",bea);
  overseas(next?"0128 0429 0729 1028":"0220 0430 0730 1029","미국 GDP 속보치",bea);
  overseas(next?"0225 0527 0825 1124":"0313 0528 0826 1125","미국 GDP 2차 추정치",bea);
  overseas(next?"0331 0625 0930 1222":"0409 0625 0930 1223","미국 GDP 3차 추정치",bea);

  const nyseDates=next?"0101 0118 0215 0326 0531 0618 0705 0906 1125 1224":"0101 0119 0216 0403 0525 0619 0703 0907 1126 1225";
  const reasons=["신정","마틴 루터 킹 데이","대통령의 날","성금요일","메모리얼 데이","준틴스","독립기념일","노동절","추수감사절","성탄절"];
  nyseDates.split(" ").forEach((code,i)=>add(iso(year,code),"미국 증시 휴장","market",nyse,undefined,"뉴욕 거래일 기준 · "+reasons[i]));
  for(const code of next?["1126"]:["1127","1224"])add(iso(year,code),"미국 증시 조기 종료","market",nyse,undefined,"뉴욕 거래일 기준 · 현지 13:00 마감");
  if(next){
    add("2027-01-04","KRX 파생상품 정규장 개장","market",krxNotice,"09:45","연초 개장일 · 주요 지수 파생상품");
    add("2027-01-04","KRX 주식 정규장 개장","market",krxNotice,"10:00","연초 개장일 · 15:30 마감");
  }else add("2026-12-30","KRX 연말 폐장일","market",krxNotice);
  return output;
}

// Include source holidays when moving the second Thursday to an earlier trading day.
export function expiryDate(month:string,extra:Record<string,string>={}){
  const first=new Date(month+"-01T00:00:00Z").getUTCDay();
  let day=8+(4-first+7)%7;
  for(;day>0;day--){
    const date=month+"-"+pad(day);
    if(!marketClosedReason(date)&&!extra[date])return date;
  }
  return null;
}

const cache=new Map<number,CalendarEvent[]>();
export function calendarEvents(month:string, extra:Record<string,string>={}):CalendarEvent[]{
  if(!/^202[67]-(0[1-9]|1[0-2])$/.test(month))return [];
  const year=month.startsWith("2026")?2026:2027;
  if(!cache.has(year))cache.set(year,buildYear(year));
  const events=cache.get(year)!.filter(e=>e.date.startsWith(month));
  const expiry=expiryDate(month,extra);
  if(expiry)events.push({date:expiry,kind:"market",title:Number(month.slice(5))%3===0?"코스피200 선물·옵션 동시만기":"코스피200 월물 옵션 만기",
    detail:"두 번째 목요일 · 휴장 시 앞당김",source:"한국거래소",url:"https://www.krx.co.kr/contents/OPN/01/01040202/OPN01040202.jsp"});
  for(const [date,title] of Object.entries(extra)){
    if(date.startsWith(month+"-")&&title&&!marketClosedReason(date)){
      events.push({date,title,kind:"market",source:"발타툴",detail:"추가 지정 휴장일"});
    }
  }
  const priority=(e:CalendarEvent)=>e.kind==="holiday"?0:e.kind==="market"?1:e.kind==="economy"?2:e.kind==="memorial"?3:4;
  return events.sort((a,b)=>a.date.localeCompare(b.date)||priority(a)-priority(b)||(a.time??"").localeCompare(b.time??""));
}
