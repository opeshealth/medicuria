/**
 * Clocking in from the phone: only the hospital's codes are read, a lost answer repeats the same command, and a foreign receipt is not
 * accepted.
 * Needs no database, browser or running service.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { recordCrossing, scanKind } from '../src/attendance.ts';
import { readConfig } from '../src/controller.ts';

const id='d665283f-1d66-4a12-8860-bdfb46bfa8b7', key='f185d7ed-d2c5-49ed-8fe6-e4bb4a085093';
const gate='Medicuria:GATE:1:'+id, badge='Medicuria:BADGE:1:'+id;
const challenge='a'.repeat(64), proof='NORTH.1795940701.'+'A'.repeat(86), origin='https://gate.test';
const receipt={visitId:id,commandId:key,staffNumber:'SYNTH01',direction:'IN',at:'2026-11-29T13:00:00Z',gate:'NORTH'};
const reply=(status,j)=>({ok:status<300,status,json:async()=>j});
function setup({answers=[reply(200,{origin,challenge}),reply(200,receipt)],token=()=> 'scoped-hr'}={}){
 const calls=[],witnessed=[],writes=[];
 const api={base:'https://hr.test/api/v1/hr',uuid:()=>{throw new Error('key must be reused')},token,http:async(url,init)=>{
  calls.push({url,init});const next=answers.shift();if(!next)throw Error('disconnected');return next;
 }};
 const attest=async(...args)=>{witnessed.push(args);return proof};
 const save=async p=>{writes.push(JSON.parse(JSON.stringify(p)))};
 return {api,attest,save,calls,witnessed,writes};
}
test('camera input is restricted to the two issued QR formats',()=>{
 assert.equal(scanKind(gate),'GATE');assert.equal(scanKind(badge),'BADGE');
 for(const raw of [gate.toLowerCase(),badge+':',gate+'\n',gate.replace(id,id.toUpperCase()),'https://gate.test/'+id,'123456',badge.replace(':1:',':2:')])assert.equal(scanKind(raw),null);
});
for(const [kind,scan] of [['GATE',gate],['BADGE',badge]]){
 test(kind+' sends fresh opaque proof through the selected transport and confirms the recorded receipt',async()=>{
  const h=setup(), action={scan,direction:'IN',key};
  const r=await recordCrossing(h.api,action,h.attest,h.save,()=>true);
  assert.deepEqual(r,{ok:true,receipt});
  assert.deepEqual(h.witnessed,[[origin,kind==='GATE'?challenge+'.'+gate:challenge,kind==='BADGE']]);
  for(const {init} of h.calls){assert.equal(init.headers['Idempotency-Key'],key);assert.equal(init.headers.Authorization,'Bearer scoped-hr');}
  assert.deepEqual(JSON.parse(h.calls[1].init.body),{scan,direction:'IN',proof});
  assert.equal(h.writes.length,1);assert.equal(h.writes[0].proof,proof);
 });
}
test('a lost response retries the exact stored command without repeating the camera or witness',async()=>{
 const h=setup({answers:[reply(200,{origin,challenge})]}),action={scan:badge,direction:'IN',key};
 assert.equal((await recordCrossing(h.api,action,h.attest,h.save,()=>true)).retry,true);
 const retry=setup({answers:[reply(200,receipt)]});
 assert.equal((await recordCrossing(retry.api,h.writes[0],retry.attest,retry.save,()=>true)).ok,true);
 assert.deepEqual(retry.calls,[h.calls[1]]);assert.equal(retry.witnessed.length,0);
});
test('a refused badge or repeated direction cannot silently switch to self-service or invert the movement',async()=>{
 for(const [status,reason] of [[403,'denied'],[409,'conflict']]){
  const h=setup({answers:[reply(status,{error:'rejected'})]});
  assert.deepEqual(await recordCrossing(h.api,{scan:badge,direction:'IN',key},h.attest,h.save,()=>true),{ok:false,reason,retry:false});
  assert.equal(h.calls.length,1);assert.equal(h.witnessed.length,0);
 }
});
test('a stale proof can be renewed with the original key; missing client identity and a bad receipt never confirm',async()=>{
 const action={scan:badge,direction:'OUT',key,proof};
 const h=setup({answers:[reply(403,{error:'gate_proof_denied'})]});
 assert.deepEqual(await recordCrossing(h.api,action,h.attest,h.save,()=>true),{ok:false,reason:'witness',retry:true});
 assert.deepEqual(h.writes,[{scan:badge,direction:'OUT',key}]);
 const missing=setup();
 assert.equal((await recordCrossing(missing.api,action,async()=>{throw Error('unenrolled')},missing.save,()=>true)).reason,'witness');
 assert.equal(missing.calls.length,1);
 const bad=setup({answers:[reply(200,{...receipt,direction:'IN'})]});
 assert.equal((await recordCrossing(bad.api,{...action,proof},bad.attest,bad.save,()=>true)).reason,'retry');
});
test('discard witness URLs containing userinfo, paths, or insecure transport; suppress punch on background',async()=>{
 for(const url of ['http://gate.test',origin+'/extra','https://staff@gate.test']){
  const h=setup({answers:[reply(200,{origin:url,challenge})]});
  assert.equal((await recordCrossing(h.api,{scan:gate,direction:'IN',key},h.attest,h.save,()=>true)).reason,'witness');
  assert.equal(h.calls.length,1);assert.equal(h.witnessed.length,0);
 }
 const h=setup();let live=true;
 await recordCrossing(h.api,{scan:gate,direction:'IN',key},async()=>{live=false;return proof},h.save,()=>live);
 assert.equal(h.calls.length,1);
});
test('a receipt for another command or without the recorded staff ID cannot acknowledge this scan',async()=>{
 for(const r of [{...receipt,commandId:id},{...receipt,staffNumber:null}]){
  const h=setup({answers:[reply(200,r)]});
  assert.deepEqual(await recordCrossing(h.api,{scan:badge,direction:'IN',key,proof},h.attest,h.save,()=>true),{ok:false,reason:'retry',retry:true});
 }
});
test('HR audience exchange is restricted to the staff app and an HTTPS HR endpoint',()=>{
 const config={EXPO_PUBLIC_MEDICURIA_OIDC_ISSUER:'https://issuer.test',EXPO_PUBLIC_MEDICURIA_STAFF_CLIENT_ID:'staff',
  EXPO_PUBLIC_MEDICURIA_PATIENT_CLIENT_ID:'patient',EXPO_PUBLIC_MEDICURIA_OFFLINE_API:'https://offline.test',EXPO_PUBLIC_MEDICURIA_OFFLINE_AUDIENCE:'offline',
  EXPO_PUBLIC_MEDICURIA_HR_API:'https://hr.test/api/v1/hr',EXPO_PUBLIC_MEDICURIA_HR_AUDIENCE:'hr'};
 assert.equal(readConfig(config,'staff').hrAudience,'hr');assert.equal(readConfig(config,'patient').hrApi,null);
 assert.equal(readConfig({...config,EXPO_PUBLIC_MEDICURIA_HR_API:'http://hr.test/api/v1/hr'},'staff').hrApi,null);
});
