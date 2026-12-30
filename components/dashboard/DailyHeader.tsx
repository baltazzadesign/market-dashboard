'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { moveDate } from '@/lib/balta-model';
import { Icon, type IconName } from './Icon';

const sections = [
  ['intraday','장중 흐름','장중','activity'],
  ['investors','세부 수급','수급','layers'],
  ['compare','비교 차트','비교','compare'],
  ['report','일일 리포트','리포트','book'],
  ['records','기록·신호','기록·신호','table'],
  ['all','전체','전체','grid'],
] as const;

export type DailyView = typeof sections[number][0];
export const dailyPanels:Record<Exclude<DailyView,'all'>,{main:string[];side:string[]}>={
  intraday:{main:['main-chart'],side:['brief','flows','signals']},
  investors:{main:['investor-flow'],side:['flows','signals']},
  compare:{main:['chart-breadth','chart-ratio','chart-kospi','chart-kosdaq','chart-score','chart-accel'],side:[]},
  report:{main:['summary','report'],side:['brief','signals']},
  records:{main:['records','diagnostics'],side:['signals','flows']},
};

export function DailySwitch({view,select}:{view:DailyView;select:(view:DailyView)=>void}){
  return <nav aria-label="일별 분석 보기" className="daily-switch">
    {sections.map(([key,title,compact,icon])=>
      <button type="button" key={key} aria-label={title} aria-pressed={key===view} onClick={()=>select(key)}>
        <Icon name={icon} size={15}/><span>{title}</span><span>{compact}</span>
      </button>
    )}
  </nav>;
}

type HeaderProps={
  date:string;today:string;time?:string;count:number;loading:boolean;refreshing:boolean;
  changeDate:(date:string)=>void;refresh:()=>void;exportDay:()=>void;
  open:(tool:'command'|'settings'|'board'|'guide')=>void;
  image:ReactNode;
};

export default function DailyHeader({date,today,time,count,loading,refreshing,changeDate,refresh,exportDay,open,image}:HeaderProps){
  const [expanded,setExpanded]=useState(false);
  const note=loading?'기록 조회 중':refreshing?'갱신 중':time?time+' 기준 · '+count.toLocaleString('ko-KR')+'개 기록':'기록 없음';
  const tools:[IconName,string,'command'|'settings'|'guide'][]=[
    ['grid','Command Center','command'],['settings','화면 설정','settings'],['help','지표 가이드','guide']
  ];
  return <header className="daily-head">
    <div className="daily-title"><h1>일별 분석</h1><span role="status">{note}</span></div>
    <div className="daily-date" role="group" aria-label="날짜 선택">
      <button type="button" aria-label="이전 날짜" disabled={!date} onClick={()=>changeDate(moveDate(date,-1))}><Icon name="left" size={17}/></button>
      <label><Icon name="calendar" size={16}/><input aria-label="조회 날짜" type="date" value={date} max={today||undefined} onChange={e=>changeDate(e.target.value)}/></label>
      <button type="button" aria-label="다음 날짜" disabled={!date||date>=today} onClick={()=>changeDate(moveDate(date,1))}><Icon name="right" size={17}/></button>
      <button type="button" disabled={!today||date===today} onClick={()=>changeDate(today)}>오늘</button>
      <button type="button" aria-label="데이터 새로고침" title="데이터 새로고침" disabled={refreshing||!date} onClick={refresh}><Icon name="refresh" size={16} className={refreshing?'spin':''}/></button>
    </div>
    <button type="button" className="daily-more" aria-expanded={expanded} aria-controls="daily-tools" onClick={()=>setExpanded(v=>!v)}>
      <Icon name="settings" size={15}/>{expanded?'닫기':'도구'}
    </button>
    <div className="daily-tools" id="daily-tools" data-open={expanded}>
      <button type="button" onClick={()=>open('board')}><Icon name="grid" size={15}/>차트 전체보기</button>
      {image}
      <button type="button" disabled={!count} onClick={exportDay} title="선택일 전체 기록 CSV 저장"><Icon name="download" size={15}/>CSV 저장</button>
      {expanded&&<div className="daily-extras">
        <Link href={'/research?date='+date} title="섹터 · 날짜 비교 · 기간 성과 · 메모 검색"><Icon name="northeast" size={15}/>섹터·날짜 비교</Link>
        {tools.map(([icon,title,tool])=><button type="button" key={tool} onClick={()=>open(tool)}><Icon name={icon} size={15}/>{title}</button>)}
      </div>}
    </div>
  </header>;
}
