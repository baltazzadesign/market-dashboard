import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarEvents,expiryDate,matchesKind,toSeoul} from '../lib/calendar-agenda';
import {governmentDays,almanacDays,bankReleases} from '../lib/calendar-dates';
import {marketClosedReason} from '../lib/market-calendar';

function events(year:number){
  return Array.from({length:12},(_,m)=>calendarEvents(year+"-"+String(m+1).padStart(2,"0"))).flat();
}
test("official dates, including weekends, and economic series are unique",()=>{
  assert.equal(governmentDays.length,59);
  for(const year of [2026,2027]){
    const all=events(year);
    assert.equal(all.length,new Set(all.map(e=>e.date+e.title)).size);
    for(const e of all){
      assert.equal(new Date(e.date).toISOString().slice(0,10),e.date);
      if(e.time)assert.match(e.time,/^(?:[01]\d|2[0-3]):[0-5]\d$/);
    }
    for(const [name,d26,d27] of [...governmentDays,...almanacDays]){
      const code=year===2026?d26:d27;
      if(!code)continue;
      const entry=all.find(e=>e.title===name&&e.date===year+"-"+code.slice(0,2)+"-"+code.slice(2));
      assert.ok(entry&&matchesKind(entry,'memorial'),name);
    }
    assert.equal(all.filter(e=>e.kind==="seasonal"&&e.time).length,24);
    assert.equal(all.filter(e=>e.title.includes("미국 소비자물가")).length,12);
    assert.equal(all.filter(e=>e.title.includes("고용보고서")).length,12);
    assert.equal(all.filter(e=>e.title==="한국 기준금리 결정").length,8);
    assert.equal(all.filter(e=>e.title.includes("미국 FOMC 금리")).length,year===2027?7:8);
    assert.equal(all.filter(e=>e.title.includes("한국 GDP")).length,4);
    assert.equal(bankReleases.filter(([y])=>year===y).flatMap(r=>r[3].split(" ")).length,year===2027?125:122);
  }
});
test("closures do not include ordinary observances or foreign releases",()=>{
  const all=events(2027);
  assert.equal(all.filter(e=>e.kind==="holiday").length,24);
  assert.ok(all.some(e=>e.date==="2027-02-07"&&e.title==="설날"));
  for(const date of ["2027-02-09","2027-05-03","2027-07-19","2027-12-27"])assert.ok(all.some(e=>e.date===date&&e.kind==="holiday"));
  assert.equal(marketClosedReason("2027-04-05"),null);
  assert.equal(marketClosedReason("2027-01-18"),null);
  assert.equal(all.find(e=>e.date==="2027-12-31")?.kind,"market");
  assert.equal(expiryDate("2027-05"),"2027-05-12");
  assert.equal(expiryDate("2027-05",{"2027-05-12":"휴장"}),"2027-05-11");
  assert.equal(calendarEvents("2028-01").length,0);
});
test("US time conversion, including date rollover and the special October FOMC",()=>{
  assert.deepEqual(toSeoul("2027-01-27","14:00","US"),{date:"2027-01-28",time:"04:00"});
  assert.deepEqual(toSeoul("2027-03-17","14:00","US"),{date:"2027-03-18",time:"03:00"});
  assert.deepEqual(toSeoul("2027-07-14","08:30","US"),{date:"2027-07-14",time:"21:30"});
  assert.deepEqual(toSeoul("2027-01-05","10:00","US"),{date:"2027-01-06",time:"00:00"});
  assert.deepEqual(calendarEvents("2027-10").filter(e=>e.title.includes("FOMC")).map(e=>e.title),["미국 FOMC 전략회의"]);
});
