"use client";

import { useMemo, useState, type ReactNode, type Ref } from "react";
import { calendarEvents, categories, hasAgenda, kinds, matchesKind, type CalendarEvent, type EventKind } from "@/lib/calendar-agenda";
import { marketClosedReason } from "@/lib/market-calendar";
import { shiftMonth } from "@/lib/market-history-model";
import { Icon } from "./Icon";
import styles from "./CalendarAgenda.module.css";

const week=["일","월","화","수","목","금","토"];
const dayOfWeek=(date:string)=>new Date(date+"T00:00:00Z").getUTCDay();
const dayLabel=(date:string)=>Number(date.slice(5,7))+"월 "+Number(date.slice(8))+"일 ("+week[dayOfWeek(date)]+")";

function shortName(title:string){
  if(title.includes("FOMC"))return title.includes("전략")?"FOMC 전략":"FOMC";
  if(title.includes("금융통화")||title==="한국 기준금리 결정")return "금통위";
  if(title.includes("미국 증시"))return title.includes("휴장")?"美 휴장":"美 단축";
  if(title.includes("코스피200"))return title.includes("동시")?"동시만기":"옵션만기";
  if(title.startsWith("KRX"))return title.includes("개장")?"연초개장":"연말휴장";
  if(title.includes("고용보고서"))return "美 고용";
  if(title.includes("대체공휴일"))return "대체휴일";
  const abbr=title.match(/\b(CPI|PPI|PCE|GDP|ESI|CSI|BOJ|ECB|JOLTS)\b/);
  if(abbr)return (title.startsWith("미국")?"美":title.startsWith("한국")?"韓":"")+abbr[1];
  return title.replace(/^한국 /,"");
}

export function DayEvents({events}:{events:CalendarEvent[]}){
  if(!events.length)return null;
  return <ul className={styles.items}>{events.map(e=>
    <li key={e.title+e.date} data-kind={e.kind}>
      <div className={styles.line}><span>{categories[e.kind]}{e.alsoMemorial?" · 기념일":""}</span>
        {e.time&&<time dateTime={e.date+"T"+e.time+":00+09:00"}>{e.time}</time>}
        {e.url?<a href={e.url} target="_blank" rel="noopener noreferrer" title={e.source+" 원문 열기"}>{e.source} ↗</a>:<small>{e.source}</small>}
      </div>
      <strong>{e.title}</strong>{e.detail&&<p>{e.detail}</p>}
    </li>)}</ul>;
}

export function EventLabel({events,small=false}:{events:CalendarEvent[];small?:boolean}){
  const e=events[0];
  if(!e)return null;
  return <span className={small?styles.dot:styles.badge} title={events.map(e=>e.title).join(" · ")} data-kind={e.kind}>
    {!small&&<><span>{e.title}</span>{events.length>1&&<b>+{events.length-1}</b>}</>}
  </span>;
}

type SwitchProps={
  children?:ReactNode;
  month:string;today:string;agenda:boolean;events:CalendarEvent[];
  open:(date?:string)=>void;market:()=>void;current:()=>void;
};
export function AgendaSwitch({month,today,agenda,events,open,market,current,children}:SwitchProps){
  const currentMonth=today.slice(0,7);
  const upcoming=useMemo(()=>{
    if(agenda || !hasAgenda(month))return [];
    if(month!==currentMonth)return events.slice(0,2);
    return [...events.filter(e=>e.date>=today),...calendarEvents(shiftMonth(month,1))].slice(0,2);
  },[events,month,currentMonth,today,agenda]);
  return <div className={styles.switchBar}>
    <div className={styles.switch} role="group" aria-label="달력 보기">
      <button type="button" aria-pressed={!agenda} onClick={market}><Icon name="chart" size={15}/>시세 달력</button>
      <button type="button" aria-pressed={agenda} onClick={()=>open()} aria-label="일정 달력"><Icon name="calendar" size={15}/>일정 달력{events.length>0&&<b>{events.length}</b>}</button>
    </div>
    {!agenda&&upcoming.length>0&&<div className={styles.preview}>{upcoming.map(e=>
      <button type="button" data-kind={e.kind} key={e.title+e.date} onClick={()=>open(e.date)}>
        <time>{e.date.slice(5).replace("-","/")}</time><span>{e.title}</span>
      </button>)}</div>}
    {agenda&&<span className={styles.clock}>발표 시각은 한국 시간 · 해외 휴장은 현지 거래일</span>}
    <div className={styles.actions}>
      <button type="button" className={styles.current} onClick={current}>이번 달</button>
      {children}
    </div>
  </div>;
}

type Props={
  panelRef?:Ref<HTMLElement>;
  events:CalendarEvent[]; month:string; today:string; initialDay?:string;
  closedDates:Record<string,string>; detail:(date:string)=>void;
};
export default function CalendarAgenda({panelRef,month,today,events,initialDay,closedDates,detail}:Props){
  const [filter,setFilter]=useState<EventKind|"all">("all");
  const [list,setList]=useState(false);
  const [chosen,setChosen]=useState(initialDay||"");
  const filtered=events.filter(e=>matchesKind(e,filter));
  const groups=new Map<string,CalendarEvent[]>();
  for(const event of filtered){
    const group=groups.get(event.date)??[];
    group.push(event);
    groups.set(event.date,group);
  }
  const dates=[...groups.keys()];
  const selected=chosen||dates.find(d=>d>=today)||dates[0]||month+"-01";
  const first=dayOfWeek(month+"-01");
  const length=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(-2)),0)).getUTCDate();
  const slots=Array.from({length:Math.ceil((first+length)/7)*7},(_,i)=>
    i<first||i>=first+length?"":month+"-"+String(i-first+1).padStart(2,"0"));
  const holidayDates=new Set(events.filter(e=>e.kind==="holiday").map(e=>e.date));
  const closed=closedDates[selected]||marketClosedReason(selected);
  const heading=month.slice(0,4)+"년 "+Number(month.slice(-2))+"월 일정";
  const dayEntries=groups.get(selected)??[];
  return <section ref={panelRef} className={styles.agenda} aria-label="월간 일정">
    <div className={styles.header}>
      <div className={styles.heading}><h2>{heading}</h2><span aria-live="polite">{filtered.length}건</span></div>
      <div className={styles.views}>
        <button type="button" aria-pressed={!list} onClick={()=>setList(false)}>달력</button>
        <button type="button" aria-pressed={list} onClick={()=>setList(true)}>목록</button>
      </div>
      <div className={styles.filters} role="group" aria-label="일정 분류">
        {(["all","holiday","memorial","economy","market","seasonal"] as const).map(k=>
          <button type="button" key={k} data-kind={k} onClick={()=>{setFilter(k);setChosen("")}} aria-pressed={filter===k}>
            {k==="all"?"전체":categories[k]}
          </button>)}
      </div>
    </div>
    {list?<div className={styles.list}>
      {dates.map(date=><section key={date}><h3><button type="button" onClick={()=>{setChosen(date);setList(false)}}>{dayLabel(date)} <span>↗</span></button></h3>
        <DayEvents events={groups.get(date)!}/></section>)}
      {!dates.length&&<p className={styles.empty}>이 달에 해당 분류의 일정이 없습니다.</p>}
    </div>:<div className={styles.body}>
      <div className={styles.grid}>
        {week.map(d=><div key={d} className={styles.week}>{d}</div>)}
        {slots.map((date,i)=>{
          if(!date)return <div className={styles.blank} key={i}/>;
          const day=groups.get(date)??[];
          const active=date===selected;
          return <button type="button" key={date} className={styles.day} aria-pressed={active}
            data-holiday={holidayDates.has(date)} aria-current={date===today?"date":undefined}
            onClick={()=>setChosen(date)} aria-label={date+" "+(day.length?day.map(e=>(e.time?e.time+" ":"")+e.title).join(" · "):"일정 없음")}>
            <span className={styles.number}>{Number(date.slice(-2))}{day.length>2&&<small>+{day.length-2}</small>}</span>
            {day.slice(0,2).map(e=><span key={e.title} className={styles.entry} data-kind={e.kind} title={e.title}><span>{e.title}</span><small>{shortName(e.title)}</small></span>)}
            <span className={styles.markers}>{day.slice(0,4).map(e=><i key={e.title} data-kind={e.kind}/>)}</span>
          </button>;
        })}
      </div>
      <aside className={styles.focus} aria-label="선택 날짜 일정">
        <div className={styles.caption}><h3>{dayLabel(selected)}</h3><span>{closed?"국내 휴장":selected===today?"오늘":""}</span></div>
        <div aria-live="polite">{dayEntries.length?<DayEvents events={dayEntries}/>:<p className={styles.empty}>이 날짜에 표시할 일정이 없습니다.</p>}</div>
        {!closed&&selected<=today&&<button type="button" className={styles.action} onClick={()=>detail(selected)}>장중 차트 보기 <Icon name="right" size={14}/></button>}
      </aside>
    </div>}
    <footer className={styles.note}>
      <span>공휴일·기념일은 월력요항과 정부 고시 기준입니다. 기념일만으로는 휴장하지 않습니다.</span>
      <details><summary>자료 기준과 출처</summary>
        <p>2026~2027년 일정 · 2026년 12월 31일 확인. 한국천문연구원 달력자료와 「각종 기념일 등에 관한 규정」을 반영했습니다. 공휴일과 겹치는 기념일은 한 번만 셉니다.</p>
        <p>경제 일정은 한국은행, 연준, 미국 노동통계국 등 각 기관의 공표 계획 기준입니다. 발표 시각이 정해지지 않은 일정은 날짜만 표시합니다. 2027년 한국 소비자물가·고용동향은 공식 연간 일정 확인 전입니다. 일정 변경 및 임시 휴장 여부는 항목별 원문에서 확인하세요.</p>
        <a href={"https://astro.kasi.re.kr/kor/life/post/calendarData?year="+month.slice(0,4)} target="_blank" rel="noopener noreferrer">한국천문연구원 ↗</a>
        <a href="https://www.law.go.kr/LSW/lsInfoP.do?lsId=002065" target="_blank" rel="noopener noreferrer">국가법령정보센터 ↗</a>
        <a href="https://help.naver.com/service/5620/contents/12149?lang=ko&osType=PC" target="_blank" rel="noopener noreferrer">네이버 캘린더 휴일 기준 ↗</a>
      </details>
    </footer>
  </section>;
}
