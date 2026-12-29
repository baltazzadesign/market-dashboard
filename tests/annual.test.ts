import test from 'node:test';
import assert from 'node:assert/strict';
import {annual,performance,type Day,type Archive} from '../lib/annual';
const day=(d:string,k:number):Day=>({d,k,q:k,kp:null,qp:null,f:null,i:null,breadth:50,sectors:null});
const sample=(days:Day[]):Archive=>({days,rankDays:0,leaders:null,lab:null});
test('Skip holidays and gaps, preserve prior-year close and missing flows',()=>{
 const result=annual(sample([day('2026-12-30',100),day('2026-12-31',400),day('2027-01-04',110),day('2027-01-06',120)]),2027,'2027-01-06',[]);
 assert.deepEqual(result.missing,['2027-01-05']);
 assert.equal(result.summary.n,2);
 assert.equal(Math.round(result.summary.k!),20);
 assert.equal(result.summary.f,null);
 assert.equal(result.months[0].days[1].kp,null);
 assert.equal(result.months[1].k,null);
});
test('Skip missing marks and out of session windows; charge round trip once',()=>{
 const a=performance([{trade_date:'2026-12-29',minute:910,price:100,p5:101,p15:null,p30:110,p60:null}],.2);
 assert.equal(a[0].win,100);assert.ok(Math.abs(a[0].avg!-.8)<1e-6);
 assert.equal(a[1].win,null);assert.equal(a[2].due,0);
});
test('Sector changes require ten observations; no similarity across a missing day',()=>{
 const days=[1,2,3,4,7,8,9,10,11,14].map((n,j)=>({...day('2026-12-'+String(n).padStart(2,'0'),100+j),sectors:{A:j<5?1:3,B:1},kp:1,qp:1}));
 const r=annual(sample(days),2026,'2026-12-14',[]);
 assert.equal(r.rotation[0].delta,25);assert.equal(r.matches.length,4);
 assert.equal(annual(sample(days.filter((_,j)=>j!==4)),2026,'2026-12-14',[]).matches.length,0);
});
