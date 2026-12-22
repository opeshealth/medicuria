// T52: the HR officer's home sent one request for each of about 110 lists, twice, and showed nothing until the slowest had answered.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {ALONE,MAX_VALUE,batchKinds,readKinds,shareReads} from "../apps/web/lib/hr/people/batches.ts";
import {safeQuery} from "../apps/web/lib/hr/proxy-policy.ts";
const read=f=>fs.readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8");
const source=read("lib/hr/people/source.ts");
const KINDS=[...source.match(/export const RECORD_KINDS=\[([\s\S]*?)\] as const/)[1].replace(/\/\/.*$/gm,"").matchAll(/"([a-z0-9-]+)"/g)].map(m=>m[1]);
const store=(rows,refuse=[])=>{const asked=[];return {asked,ask:async({kind,page,size})=>{asked.push(kind+"#"+page);const ks=kind.split(",");
 if(ks.some(k=>refuse.includes(k)))return {ok:false,status:403,kind:"forbidden",code:"permission_denied",details:[]};
 const all=rows.filter(r=>ks.includes(r.kind));return {ok:true,status:200,data:{items:all.slice(page*size,page*size+size),page,size,total:all.length}};}};};

test("every drawn staff-record list is read once, in few requests the proxy lets through",()=>{
 assert.ok(KINDS.length>60);
 const parts=batchKinds(KINDS);
 assert.deepEqual(parts.flat().sort(),[...KINDS].sort());
 assert.ok(parts.length<=KINDS.length/4,parts.length+" requests");
 for(const p of parts){const q=p.join(",");assert.ok(q.length<=MAX_VALUE);assert.ok(safeQuery(new URLSearchParams({kind:q,page:"0",size:"100"}),"staff-records"));if(p.some(k=>ALONE.has(k)))assert.equal(p.length,1);}
});
test("each list gets the answer its own read would give, also beyond one page",async()=>{
 const rows=Array.from({length:130},(_,i)=>({id:"r"+i,kind:i%2?"documents":"permits"})),s=store(rows);
 const r=await readKinds(["documents","permits","privileges"],s.ask);
 assert.deepEqual([...r].map(([k,a])=>[k,a.data.items.length]),[["documents",65],["permits",65],["privileges",0]]);
 assert.equal(s.asked.length,2);
});
test("one refused list does not hide the others; a silent service is not asked again; a very long batch is read list by list",async()=>{
 const s=store([{id:"a",kind:"documents"}],["permits"]),r=await readKinds(["documents","permits"],s.ask);
 assert.equal(r.get("documents").data.items.length,1);assert.equal(r.get("permits").status,403);
 let n=0;const down=await readKinds(["documents","permits"],async()=>{n++;return {ok:false,status:503,kind:"unavailable",code:"x",details:[]};});
 assert.equal(n,1);assert.ok([...down.values()].every(a=>!a.ok));
 const many=store(Array.from({length:700},(_,i)=>({id:"m"+i,kind:i%2?"documents":"permits"})));
 assert.equal((await readKinds(["documents","permits"],many.ask)).get("permits").data.items.length,100);
});
test("identical reads share one request",async()=>{
 let n=0;const one=shareReads(async k=>{n++;return k;});assert.deepEqual(await Promise.all([one("a"),one("a"),one("b")]),["a","a","b"]);assert.equal(n,2);
});
test("the home waits for the person's rights before it reads, and reads the two expiry counts together",()=>{
 assert.match(read("components/hr/people/lists.tsx"),/if\(!ready\)return;/);
 for(const f of ["Home","Hub"])for(const m of read("components/hr/people/"+f+".tsx").matchAll(/useWaiting\(([^;]*)\);/g))assert.match(m[1],/^role,caps\.phase!=="loading"$/);
 assert.match(source,/const \[c,k\]=await Promise\.all\(\[call<any>\("GET","contracts"/);
});
