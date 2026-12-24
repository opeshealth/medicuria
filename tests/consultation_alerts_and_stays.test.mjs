/** The doctor's stays are read to the last page, and new critical alerts are noticed while the person works. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readWorklistPages} from "../apps/web/lib/beds/worklist-pages.mjs";
import {criticalWatch} from "../apps/web/lib/app-shell/new-critical.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const URL_STAYS="/api/beds/proxy/encounter-worklist-my-stays";

test("every page of the stays is read, in order",async()=>{
 const pages={[URL_STAYS]:{items:[1,2],nextAfter:"b"},[URL_STAYS+"/b"]:{items:[3],nextAfter:"c"},[URL_STAYS+"/c"]:{items:[4],nextAfter:null}};
 const r=await readWorklistPages(URL_STAYS,async u=>({status:200,body:pages[u]}));
 assert.deepEqual(r.body.items,[1,2,3,4]);
 assert.equal(r.body.nextAfter,null);
});
test("a page that cannot be read fails the list instead of shortening it",async()=>{
 const r=await readWorklistPages(URL_STAYS,async u=>u===URL_STAYS?{status:200,body:{items:[1],nextAfter:"b"}}:{status:503,body:null});
 assert.equal(r.status,503);
 const loop=await readWorklistPages(URL_STAYS,async()=>({status:200,body:{items:[1],nextAfter:"same"}}));
 assert.notEqual(loop.status,200,"a repeating page never runs for good");
});
test("other lists are read once, untouched",async()=>{
 let n=0;const r=await readWorklistPages("/api/beds/proxy/occupancy",async()=>{n++;return {status:200,body:{items:[],nextAfter:"x"}};});
 assert.equal(n,1);assert.equal(r.body.nextAfter,"x");
});
test("the inpatient pages ask for the open stays only",()=>{
 for(const f of ["DoctorHandover","DoctorInpatients"])assert.match(read("apps/web/components/dashboards/doctor/drawn/"+f+".tsx"),/encounter-worklist-my-stays/);
 assert.match(read("apps/web/lib/beds/proxy-policy.ts"),/worklist\?assigned=me&inpatient=true&limit=200/);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/longitudinal/EncounterWorklistHttpHandler.java"),/StayReads\.inBed\("encounter_worklist_index"\)/);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/facility/api/StayReads.java"),/released_at IS NULL/);
});
test("only a critical alert that arrives after the first read is new, and only once",()=>{
 const kept=new Map(),store={getItem:k=>kept.get(k)??null,setItem:(k,v)=>{kept.set(k,v);}};
 const a={id:"a",severity:"CRITICAL",acked:false,read:false},b={...a,id:"b"},low={...a,id:"c",severity:"MEDIUM"},done={...a,id:"d",acked:true};
 const w=criticalWatch("me",store);
 assert.deepEqual(w.take([a]),[],"already counted on the bell");
 assert.deepEqual(w.take([a,b,low,done]),["b"]);
 assert.deepEqual(w.take([a,b]),[]);
 assert.deepEqual(criticalWatch("me",store).take([a,b,{...a,id:"e"}]),["e"],"a new page of the same session continues");
 assert.deepEqual(criticalWatch("other",store).take([a]),[],"another person starts again");
});
test("the bell, the notifications and the messages refresh by themselves",()=>{
 assert.match(read("apps/web/components/app-shell/NotificationBell.tsx"),/useAutoRefresh\(load, canRead\)/);
 for(const f of ["DoctorNotifications","DoctorMessages"])assert.match(read("apps/web/components/dashboards/doctor/drawn/"+f+".tsx"),/useAutoRefresh\(/);
});
