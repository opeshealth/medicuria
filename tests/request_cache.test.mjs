/**
 * The browser's short memory of reads: equal reads are joined, failures are not kept, and it is emptied when the person changes.
 * Needs no database, browser or running service.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {createRequestCache} from "../apps/web/lib/request-cache.mjs";

const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
function harness(reply=()=>json(200,{n:1})){
 let clock=1000,calls=[],gates=[];
 const cache=createRequestCache({now:()=>clock,online:()=>true,fetcher:async(url,signal)=>{calls.push({url,signal});return reply(url,calls.length,signal);}});
 return {cache,calls:()=>calls,advance:ms=>{clock+=ms;},gates};
}

test("identical concurrent GETs share one request",async()=>{
 let release;const gate=new Promise(r=>{release=r;});
 const h=harness(async()=>{await gate;return json(200,{name:"A"});});
 const all=Promise.all(Array.from({length:5},()=>h.cache.getJson("/api/registry/proxy/read/1")));
 release();
 const results=await all;
 assert.equal(h.calls().length,1);
 assert.ok(results.every(r=>r.status===200&&r.body.name==="A"));
});
test("a success is reused inside the TTL and read again after it",async()=>{
 const h=harness();
 await h.cache.getJson("/u",{ttlMs:30_000});
 h.advance(29_999);await h.cache.getJson("/u",{ttlMs:30_000});
 assert.equal(h.calls().length,1);
 h.advance(1);await h.cache.getJson("/u",{ttlMs:30_000});
 assert.equal(h.calls().length,2);
});
test("errors, refusals and network failures are never cached",async()=>{
 for(const reply of [()=>json(404,{}),()=>json(403,{}),()=>json(503,{}),()=>{throw new Error("down");},()=>new Response("not json",{status:200})]){
  const h=harness(reply);
  const first=await h.cache.getJson("/u");
  assert.notEqual(first.status,200);
  await h.cache.getJson("/u");
  assert.equal(h.calls().length,2);
 }
});
test("ttl 0 shares the in-flight read but keeps nothing",async()=>{
 const h=harness();
 await Promise.all([h.cache.getJson("/a",{ttlMs:0}),h.cache.getJson("/a",{ttlMs:0})]);
 assert.equal(h.calls().length,1);
 await h.cache.getJson("/a",{ttlMs:0});
 assert.equal(h.calls().length,2);
 assert.equal(h.cache.size(),0);
});
test("sameMoment shares one instant only: a read asked for later never joins one already on the way",async()=>{
 const gates=[];
 const h=harness((url,n)=>new Promise(r=>gates.push(()=>r(json(200,{n})))));
 const ask=signal=>h.cache.getJson("/orders",{ttlMs:0,sameMoment:true,signal});
 const left=new AbortController();
 const a=ask(left.signal),b=ask();
 assert.equal(h.calls().length,1,"two panels of one page");
 await Promise.resolve();
 // For example the refresh after a save: the answer on the way may be from before the save.
 const c=ask();
 assert.equal(h.calls().length,2);
 gates.forEach(open=>open());
 assert.deepEqual([(await a).body.n,(await b).body.n,(await c).body.n],[1,1,2]);
 assert.equal(h.cache.size(),0,"nothing is kept");
});
test("sameMoment: a replaced read nobody waits for is stopped, and a shared failure is a failure for both",async()=>{
 const h=harness((url,n,signal)=>n===1?new Promise((_,no)=>signal.addEventListener("abort",()=>no(new Error("aborted")))):json(503,{}));
 const gone=new AbortController();
 const a=h.cache.getJson("/u",{ttlMs:0,sameMoment:true,signal:gone.signal});
 await Promise.resolve();
 const two=[h.cache.getJson("/u",{ttlMs:0,sameMoment:true}),h.cache.getJson("/u",{ttlMs:0,sameMoment:true})];
 gone.abort();await a;
 assert.equal(h.calls()[0].signal.aborted,true);
 assert.deepEqual((await Promise.all(two)).map(r=>[r.status,r.body]),[[503,null],[503,null]]);
 assert.equal(h.calls().length,2);
});
test("fresh skips the memory",async()=>{
 const h=harness();
 await h.cache.getJson("/u");await h.cache.getJson("/u",{fresh:true});
 assert.equal(h.calls().length,2);
});
test("a new scope empties the cache, so one user never sees another's answers",async()=>{
 const h=harness((url,n)=>json(200,{n}));
 h.cache.setScope("user-a");
 assert.equal((await h.cache.getJson("/u")).body.n,1);
 h.cache.setScope("user-a");
 assert.equal((await h.cache.getJson("/u")).body.n,1);
 h.cache.setScope("user-b");
 assert.equal((await h.cache.getJson("/u")).body.n,2);
});
test("an answer that arrives after a scope change or invalidation is not stored",async()=>{
 let release;const gate=new Promise(r=>{release=r;});
 const h=harness(async()=>{await gate;return json(200,{});});
 const pending=h.cache.getJson("/api/beds/proxy/placement/1");
 h.cache.invalidate("/api/beds/");
 release();await pending;
 assert.equal(h.cache.size(),0);
});
test("invalidate forgets only matching prefixes",async()=>{
 const h=harness();
 await h.cache.getJson("/api/registry/proxy/read/1");await h.cache.getJson("/api/beds/proxy/placement/1");
 h.cache.invalidate("/api/registry/");
 await h.cache.getJson("/api/registry/proxy/read/1");await h.cache.getJson("/api/beds/proxy/placement/1");
 assert.equal(h.calls().length,3);
});
test("one caller aborting does not cancel the request another caller waits on; the last one aborts it",async()=>{
 let release;const gate=new Promise(r=>{release=r;});
 const h=harness(async()=>{await gate;return json(200,{ok:1});});
 const a=new AbortController(),b=new AbortController();
 const pa=h.cache.getJson("/u",{signal:a.signal}),pb=h.cache.getJson("/u",{signal:b.signal});
 a.abort();
 assert.deepEqual(await pa,{status:0,body:null});
 assert.equal(h.calls()[0].signal.aborted,false);
 release();
 assert.equal((await pb).status,200);
 const h2=harness(async(url,n,signal)=>new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(new Error("aborted")))));
 const c=new AbortController();
 const pc=h2.cache.getJson("/v",{signal:c.signal});
 c.abort();await pc;
 assert.equal(h2.calls()[0].signal.aborted,true);
});
test("offline answers status 0 without a request",async()=>{
 let calls=0;
 const cache=createRequestCache({online:()=>false,fetcher:async()=>{calls++;return json(200,{});}});
 assert.deepEqual(await cache.getJson("/u"),{status:0,body:null});
 assert.equal(calls,0);
});
