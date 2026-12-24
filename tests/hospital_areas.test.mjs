/**
 * Hospital areas: kinds and labels, readable addresses, the checks before saving, which area is mine and who is on duty now. A malformed
 * answer is a failed read, never an empty list.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {KINDS,codeFromName,codeFromSlug,firstProblem,isMine,kindLabel,onDutyNow,readDisplay,readSettings,rostersCovering,slugOf,sortAreas} from "../apps/web/lib/hospital-areas/areas.mjs";

const W="0b8f0c1e-58f4-4b8c-9d2e-6a1f3c5d7e90",P="1c9a1d2f-69a5-4c9d-8e3f-7b2a4d6e8fa1";
const area=(o={})=>({code:"OPD_MAIN",kind:"OPD",nameEn:"Outpatients",nameFr:"Consultations externes",active:true,wardIds:[],pointIds:[],departmentIds:[],...o});

test("the kinds match the service vocabulary and every kind has an English and a French label",()=>{
 const java=readFileSync(new URL("../services/operations-core/src/main/java/org/medicuria/operations/HospitalAreas.java",import.meta.url),"utf8");
 const list=/KINDS=List\.of\(([^)]*)\)/s.exec(java)[1].match(/"([A-Z_]+)"/g).map(s=>s.slice(1,-1));
 assert.deepEqual(KINDS.map(k=>k.kind),list);
 for(const k of KINDS){assert.ok(k.en&&k.fr);assert.equal(kindLabel(k.kind,"fr"),k.fr);}
});
test("addresses are the lower-case code with hyphens and read back to the code",()=>{
 assert.equal(slugOf("DUTY_ROOM_A"),"duty-room-a");
 assert.equal(codeFromSlug("duty-room-a"),"DUTY_ROOM_A");
 for(const bad of ["","1abc","a","../x","opd%20",null])assert.equal(codeFromSlug(bad),null,String(bad));
});
test("a code is proposed from a name without accents",()=>{
 assert.equal(codeFromName("Salle de garde – Médecine"),"SALLE_DE_GARDE_MEDECINE");
 assert.equal(codeFromName("123"),"");
});
test("a malformed answer is a failed read, never an empty list",()=>{
 assert.deepEqual(readDisplay({configured:false,areas:[]}),{configured:false,areas:[]});
 assert.equal(readDisplay({configured:true,areas:[{...area(),kind:"CAFETERIA"}]}),null);
 assert.equal(readDisplay({areas:[]}),null);
 assert.equal(readDisplay([]),null);
 assert.equal(readSettings({version:2,canEdit:true,areas:[area({wardIds:["not-a-uuid"]})]}),null);
 assert.equal(readSettings({version:2,canEdit:false,areas:[area({wardIds:[W]})]}).areas[0].wardIds[0],W);
});
test("the first problem before saving uses the service limits",()=>{
 assert.equal(firstProblem([area()]),null);
 assert.deepEqual(firstProblem([area(),area()]),{index:1,field:"code"});
 assert.deepEqual(firstProblem([area({code:"opd"})]),{index:0,field:"code"});
 assert.deepEqual(firstProblem([area({nameFr:" "})]),{index:0,field:"nameFr"});
 assert.deepEqual(firstProblem([area({nameEn:"<b>"})]),{index:0,field:"nameEn"});
 assert.deepEqual(firstProblem([area({wardIds:[W,W]})]),{index:0,field:"links"});
 assert.deepEqual(firstProblem(Array.from({length:31},(_,i)=>area({code:"A"+i}))),{index:30,field:"count"});
});
test("areas are listed by kind, then by name",()=>{
 const list=sortAreas([area({code:"B",kind:"IPD",nameEn:"Ward B"}),area({code:"D",kind:"DUTY_ROOM",nameEn:"Duty"}),area({code:"A",kind:"IPD",nameEn:"Ward A"})],"en");
 assert.deepEqual(list.map(a=>a.code),["D","A","B"]);
});
test("an area is mine when it names my consultation point or the ward of my shift",()=>{
 assert.equal(isMine(area({pointIds:[P]}),{pointIds:[P],wardIds:[]}),true);
 assert.equal(isMine(area({wardIds:[W]}),{pointIds:[],wardIds:[W]}),true);
 assert.equal(isMine(area({wardIds:[W]}),{pointIds:[P],wardIds:[]}),false);
});
test("on duty now: published rosters only, staffed shifts running now, vacancies and drafts left out",()=>{
 const now=Date.parse("2026-12-09T10:00:00Z");
 const shifts=[
  {staffId:"s1",familyName:"Ndi",startsAt:"2026-12-09T07:00:00Z",endsAt:"2026-12-09T19:00:00Z",templateCode:"DAY"},
  {staffId:null,startsAt:"2026-12-09T07:00:00Z",endsAt:"2026-12-09T19:00:00Z"},
  {staffId:"s2",startsAt:"2026-12-09T19:00:00Z",endsAt:"2026-12-10T07:00:00Z"},
  {staffId:"s3",startsAt:"2026-12-08T19:00:00Z",endsAt:"2026-12-09T10:00:00Z"},
  {staffId:"s4",startsAt:"2026-12-09T09:00:00Z",endsAt:"2026-12-09T13:00:00Z"}];
 assert.deepEqual(onDutyNow([{status:"PUBLISHED",shifts}],now).map(s=>s.staffId),["s4","s1"]);
 assert.deepEqual(onDutyNow([{status:"DRAFT",shifts}],now),[]);
 assert.deepEqual(onDutyNow([{status:"PUBLISHED",shifts:[shifts[0]]},{status:"PUBLISHED",shifts:[shifts[0]]}],now).length,1);
});
test("rosters covering now include the day before and after, published only",()=>{
 const now=Date.parse("2026-12-09T10:00:00Z");
 const ids=rostersCovering([
  {id:"a",status:"PUBLISHED",periodStart:"2026-12-01",periodEnd:"2026-12-07"},
  {id:"b",status:"PUBLISHED",periodStart:"2026-12-08",periodEnd:"2026-12-14"},
  {id:"c",status:"DRAFT",periodStart:"2026-12-08",periodEnd:"2026-12-14"},
  {id:"d",status:"PUBLISHED",periodStart:"2026-12-10",periodEnd:"2026-12-16"},
  {id:"e",status:"PUBLISHED",periodStart:"2026-12-12",periodEnd:"2026-12-16"}],now);
 assert.deepEqual(ids,["b","d"]);
});
test("the role menus link to the hospital areas from My work, in English and French",()=>{
 const nav=JSON.parse(readFileSync(new URL("../apps/web/lib/app-shell/role-nav.json",import.meta.url),"utf8"));
 for(const role of ["R01","R05","R06","R07","R20"]){
  const link=nav.roles[role].groups[0].links?.find(l=>l.href==="/workforce/hospital-areas");
  assert.ok(link&&link.en==="Hospital areas"&&link.fr,role);
 }
});
test("the operations proxy opens the hospital areas list, its settings view and one write",()=>{
 const proxy=readFileSync(new URL("../apps/web/app/api/operations/proxy/[...segments]/route.ts",import.meta.url),"utf8");
 const slot=proxy.split("proxy slot M29 begin")[1].split("proxy slot M29 end")[0];
 assert.ok(slot.includes(String.raw`extraGet.push(m29Areas,/^M29\/hospital-areas\/settings$/)`));
 assert.ok(slot.includes("extraPost.push(m29Areas)"));
});
