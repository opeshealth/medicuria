/**
 * Reading observations page by page: the next page starts after the last row received, and no other mark is accepted.
 * Reads the package from src (from-source.cjs); no build, browser or database.
 */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {longitudinalClient,clinicalObservationView}=require('./from-source.cjs');
const U=n=>`10000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const row=(n,t)=>({id:U(n),code:'local:pulse',value:'80',unit:'/min',measuredAt:t,status:'VERIFIED'});
const response=(value,status=200)=>({status,headers:{get:k=>k==='Cache-Control'?'no-store, private':k==='Content-Type'?'application/json; charset=utf-8':null},json:async()=>value});
test('M06 cursor: nextCursor is optional, null, or the id of the last returned row',()=>{
 const a=row(1,'2026-11-08T10:00:00Z'),b=row(2,'2026-11-08T10:01:00Z');
 assert.equal(clinicalObservationView({observations:[a]}).observations.length,1,'older backends without a cursor still decode');
 assert.equal(clinicalObservationView({observations:[a,b],nextCursor:null}).nextCursor,null);
 assert.equal(clinicalObservationView({observations:[a,b],nextCursor:U(2)}).nextCursor,U(2));
 assert.throws(()=>clinicalObservationView({observations:[a,b],nextCursor:U(1)}),'cursor must be the last row');
 assert.throws(()=>clinicalObservationView({observations:[],nextCursor:U(1)}));
 assert.throws(()=>clinicalObservationView({observations:[a],nextCursor:'not-a-uuid'}));
 assert.throws(()=>clinicalObservationView({observations:[a],nextCursor:null,extra:1}));
});
test('M06 cursor: the client forwards a validated afterId and never a free-form cursor',async()=>{
 const seen=[];
 const client=longitudinalClient('https://medicuria.example/',{online:()=>true,token:async()=> 'VERIFIED_SYNTHETIC_SESSION_TOKEN_1234',
  fetch:async(url)=>{seen.push(String(url));return response({observations:[row(3,'2026-11-08T10:02:00Z')],nextCursor:null});}});
 const scope={patientId:U(100),encounterId:U(101),revision:1};
 await client.observations(scope,'local:pulse',50,undefined,undefined,U(2));
 assert.ok(seen[0].includes('/observations?code=local%3Apulse&limit=50&afterId='+U(2)));
 await assert.rejects(()=>client.observations(scope,'local:pulse',50,undefined,undefined,'../x'));
});
