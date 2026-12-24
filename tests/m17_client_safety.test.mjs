/**
 * Specialty care in the browser: late answers for another record are dropped, and a repeated save sends the same bytes and key, never
 * under another session.
 * Needs no database, browser or running service.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {api,commandAttempt} from '../apps/web/lib/specialty/client.ts';
import {RequestFence} from '../apps/web/lib/specialty/request-fence.ts';
import {workspaceScopeKey} from '../apps/web/lib/app-shell/scope-key.mjs';

test('same display names cannot reuse UI scope across sessions, assignments, or facilities',()=>{
 const claims={name:'Same name',facility:'a',assignment:'shift-a',permissions:['read']};
 const key=workspaceScopeKey('session-a',claims);
 assert.match(key,/^[a-f0-9]{64}$/);assert.equal(key.includes('session-a'),false);
 for(const [session,scope] of [['session-b',claims],['session-a',{...claims,facility:'b'}],['session-a',{...claims,assignment:'shift-b'}],['session-a',{...claims,permissions:[]} ]])assert.notEqual(key,workspaceScopeKey(session,scope));
 assert.equal(workspaceScopeKey(null,claims),null);
});
test('late read completion is fenced after selection, reload, or unmount',()=>{
 const fence=new RequestFence(),a=fence.begin(),b=fence.begin();
 assert.equal(a.signal.aborted,true);assert.equal(a.current(),false);assert.equal(b.current(),true);
 fence.cancel();assert.equal(b.current(),false);
});
test('unknown save replays identical bytes and key; changed payload and session never travel',async()=>{
 const originalFetch=globalThis.fetch,originalDocument=globalThis.document;
 globalThis.document={cookie:'__Host-synq_ops_csrf=synthetic-session-a'};
 const calls=[];let lose=true;
 globalThis.fetch=async(url,init)=>{calls.push({url,...init});if(lose){lose=false;throw Error('response lost');}return Response.json({id:'synthetic-receipt'},{status:201});};
 try{
  const body={content:{text:'SYNTHETIC ONLY'}},attempt=commandAttempt('enrol',body);
  assert.equal((await api('POST','enrol',{body,attempt})).status,0);
  assert.equal((await api('POST','enrol',{body,attempt})).ok,true);
  assert.equal(calls.length,2);assert.equal(calls[0].body,calls[1].body);assert.equal(calls[0].headers['Idempotency-Key'],calls[1].headers['Idempotency-Key']);
  assert.equal((await api('POST','enrol',{body:{changed:true},attempt})).error,'command_attempt_mismatch');
  globalThis.document.cookie='__Host-synq_ops_csrf=synthetic-session-b';
  assert.equal((await api('POST','enrol',{body,attempt})).error,'session_changed');assert.equal(calls.length,2);
  globalThis.document.cookie='medicuria_ops_csrf=current-session; __Host-synq_ops_csrf=previous-session';
  const current=commandAttempt('enrol',body);
  assert.equal((await api('POST','enrol',{body,attempt:current})).status,201);
  assert.equal(calls.at(-1).headers['x-csrf-token'],'current-session');
  let finish;globalThis.fetch=()=>new Promise(resolve=>{finish=resolve;});
  const read=api('GET','config');globalThis.document.cookie='__Host-synq_ops_csrf=synthetic-session-c';finish(Response.json({sensitive:'must not render'}));
  assert.equal((await read).error,'session_changed');
 }finally{globalThis.fetch=originalFetch;if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;}
});
