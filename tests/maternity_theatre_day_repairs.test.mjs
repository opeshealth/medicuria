/**
 * Maternity and theatre as staff meet them on a full day: long lists, failed reads, corrected births, withdrawn calls and rights by job.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {theatreCases} from "../apps/web/lib/surgery-and-theatre/theatre-workflow.ts";
import {motherNeedsLook,newbornDetails} from "../apps/web/lib/maternity/birth-reading.ts";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const web="apps/web/components/",ops="services/operations-core/src/main/java/org/medicuria/operations/",nursing="services/clinical-core/src/main/java/org/medicuria/nursing/";
const wb=read(web+"surgery-and-theatre/M14Workbench.tsx"),mat=read(web+"wards-maternity/MaternityDrawn.tsx");
const row=(n,state)=>({caseId:String(n),state});
/** The service: pages of the list it holds. */
const service=all=>async path=>{const q=new URLSearchParams(path.split("?")[1]);const o=Number(q.get("offset"));return all.slice(o,o+Number(q.get("limit")));};

test("the theatre list holds every open case, however many are finished",async()=>{
 const open=Array.from({length:130},(_,i)=>row("o"+i,"BOOKED")),done=Array.from({length:400},(_,i)=>row("d"+i,"COMPLETED"));
 const newOrder=await theatreCases(service([...open,...done]));
 assert.equal(newOrder.filter(c=>c.state==="BOOKED").length,130);
 assert.ok(newOrder.length<530,"finished cases are not all read");
});
test("a case that moved between two pages is shown once",async()=>{
 const first=Array.from({length:100},(_,i)=>row(i,"BOOKED"));
 const got=await theatreCases(async p=>p.includes("offset=0")?first:[first[99],row(100,"BOOKED")]);
 assert.equal(got.length,101);
});
test("a list that cannot be read is not an empty list",async()=>{await assert.rejects(theatreCases(async()=>{throw new Error("m14_unavailable");}));});
test("open cases come first in the service, and every theatre page reads the same list",()=>{
 assert.match(read(ops+"M14Service.java"),/ORDER BY \(c\.state IN\('COMPLETED','CANCELLED'\)\)/);
 for(const p of ["M14Workbench.tsx","TheatreDrawn.tsx","theatre-data.ts"]){const s=read(web+"surgery-and-theatre/"+p);assert.match(s,/theatreCases\(|readCases\(/,p);assert.doesNotMatch(s,/"cases\?limit=100"/,p);}
});

test("a corrected birth is what the record number confirms",()=>{
 const nb={bornAt:"2026-12-24T01:00:00Z",sex:"F",weightGrams:3000};
 assert.deepEqual(newbornDetails(nb),nb);
 assert.deepEqual(newbornDetails({...nb,confirmedBornAt:"2026-12-24T02:00:00Z",confirmedSex:"M",confirmedWeightGrams:3100}),{bornAt:"2026-12-24T02:00:00Z",sex:"M",weightGrams:3100});
 assert.match(mat,/newbornDetails\(/);
 assert.match(read(nursing+"MaternityJdbc.java"),/MaternityRules\.staleNewborn\(/);
});
test("the last check decides whether the mother still needs a look",()=>{
 const now=Date.parse("2026-12-24T12:00:00Z"),b={bornAt:"2026-12-23T23:30:00Z",motherAlert:true};
 assert.equal(motherNeedsLook(b,now),true);
 assert.equal(motherNeedsLook({...b,lastCheckAt:"2026-12-24T02:00:00Z",lastCheckAlert:false},now),false);
 assert.equal(motherNeedsLook({...b,motherAlert:false,lastCheckAt:"2026-12-24T02:00:00Z",lastCheckAlert:true},now),true);
 assert.equal(motherNeedsLook({...b,bornAt:"2026-10-01T00:00:00Z"},now),false,"42 days after the birth");
 assert.match(read(web+"wards-maternity/WardsHome.tsx"),/motherNeedsLook\(/);
});

test("a read that failed says so, and offers to try again",()=>{
 for(const k of ["checks","care","readings","visits","after"])assert.match(mat,new RegExp('readNote\\("'+k+'"'),k);
 assert.match(mat,/could not be read\. This does not mean there are none/);
});
test("a surgeon writes and signs the operation record and ends the operation",()=>{
 const p=read(ops+"M14PeriopService.java");
 for(const m of ["recordOperativeNote","signOperativeNote"])assert.match(p,new RegExp("public Map<String,Object> "+m+"\\([^\\n]*\\n\\s*M14Service\\.mayBeOperating\\(a,\"m14:intraop\",\"m14:perform\"\\)"),m);
 assert.equal(p.split("theatre.operationRight(a,c)").length,3,"and again on the case itself");
 assert.match(read(ops+"M14Service.java"),/recordOutcome\([^\n]*\n\s*mayBeOperating\(a,"m14:intraop","m14:perform"\)/);
});
test("each step of a case leads to the page that does it",()=>{
 assert.match(wb,/key="enter"[^\n]*go\("M14-S03"\)/);
 assert.match(wb,/key="leave"[^\n]*go\("M14-S05"\)/);
 assert.match(wb,/\["PROPOSED","BOOKED","PRE_OP_VERIFIED"\]\.includes\(String\(c\.state\)\)&&is\("surgeon"\)/);
 assert.match(read(ops+"M14Service.java"),/m\.put\("may",/);
});
test("cancelled, scheduled and withdrawn operations are told to the team",()=>{
 const s=read(ops+"M14Service.java");
 assert.match(s,/Theatre case cancelled \/ Intervention annulée/);assert.match(s,/Theatre case scheduled \/ Intervention programmée/);
 assert.match(read(ops+"M14WardLinkApi.java"),/@PostMapping\("\/theatre-requests\/withdraw"\)/);
 assert.ok(JSON.parse(read("contracts/openapi/medicuria-m14-ward-links-v1.json")).paths["/api/v1/operations/M14/theatre-requests/withdraw"].post);
});
test("lists left open keep themselves fresh",()=>{
 assert.match(mat,/useAutoRefresh\(/);assert.match(read(web+"wards-maternity/WardsHome.tsx"),/useAutoRefresh\(/);
 assert.equal((read(web+"surgery-and-theatre/theatre-data.ts").match(/useAutoRefresh\(/g)??[]).length,2);
});
test("an emergency without a room is the next case",()=>assert.match(read(web+"surgery-and-theatre/TheatreHome.tsx"),/c\.state==="PROPOSED"&&c\.priority==="EMERGENCY"/));
test("times are typed and shown in the hospital's time zone",()=>{
 assert.doesNotMatch(mat,/new Date\(v\.date\+"T"\+v\.time\)/);assert.match(mat,/facilityInstant\(/);
});
test("a job that only reads maternity is not offered the forms",()=>{
 assert.match(mat,/if\(!mayWrite\)return null/);assert.match(read(nursing+"MaternityJdbc.java"),/"mayWrite"/);
});
