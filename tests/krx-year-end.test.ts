import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getKrxMarketStatus, getKrxSession, isRegularObservation, marketClosedReason} from '../lib/market-calendar';
import {sessionAt} from '../lib/futures-session';
import {nextMarketOpen} from '../lib/live-interface';
import {barsOf} from '../lib/intraday';
const instant=(d:string,t:string)=>new Date(d+'T'+t+':00+09:00');
const first='2027-01-04';
test('KST year-end closures and delayed opening',()=>{
  for(const d of ['2026-12-31','2027-01-01','2027-01-02','2027-01-03','2027-02-09']){
    assert.ok(marketClosedReason(d));
    assert.equal(getKrxSession(d,'10:01'),'CLOSED');
    assert.equal(sessionAt(instant(d,'10:01')).session,'CLOSED');
  }
  assert.equal(nextMarketOpen(+instant('2026-12-30','16:00')),+instant(first,'10:00'));
  for(const t of ['09:00','09:45','09:59']){
    assert.equal(getKrxMarketStatus(instant(first,t)).session,'CLOSED');
    assert.equal(isRegularObservation(first,t),false);
  }
  assert.equal(getKrxSession(first,'10:00'),'REGULAR');
  assert.equal(isRegularObservation(first,'10:00'),true);
  assert.equal(isRegularObservation(first,'15:30'),true);
  assert.equal(isRegularObservation(first,'15:31'),false);
  assert.equal(getKrxSession(first,'10:00',[first]),'CLOSED');
  assert.equal(getKrxSession('2027-01-05','09:00'),'REGULAR');
  assert.equal(getKrxSession('2026-12-30','09:00'),'REGULAR');
});
test('futures calendar rows keep special opening and overnight trading',()=>{
  const cal={[first]:{open:true}};
  assert.equal(sessionAt(instant(first,'09:44'),cal).session,'CLOSED');
  assert.equal(sessionAt(instant(first,'09:45'),cal).session,'DAY');
  assert.equal(sessionAt(instant('2027-01-05','08:45')).session,'DAY');
  assert.equal(sessionAt(instant('2026-12-30','18:00')).session,'NIGHT');
});
test('discard pre-open AI bars',()=>{
  const rows=['095900','100000'].map(stck_cntg_hour=>({stck_cntg_hour,stck_bsop_date:'20270104',stck_oprc:10,stck_prpr:10,stck_hgpr:10,stck_lwpr:10,cntg_vol:10}));
  assert.deepEqual(barsOf(rows,first,601).map(b=>b.minute),[600]);
});
