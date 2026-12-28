// "Request an admission" for a patient whose admission is already requested: said before saving, and the responsible doctor stays.
// Needs no database, browser or running service.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resultsDoctor} from "../apps/web/lib/beds/stay-reason.ts";
import {admissionAgain,admissionNow} from "../apps/web/lib/beds/admission-again.ts";

const E="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",W1="11111111-1111-4111-8111-111111111111",W2="22222222-2222-4222-8222-222222222222",D1="33333333-3333-4333-8333-333333333333",D2="44444444-4444-4444-8444-444444444444";
/** The bed service: a route without an answer here is 404. */
const service=(answers,status={})=>async route=>status[route]?{ok:false,status:status[route]}:route in answers?{ok:true,data:answers[route]}:{ok:false,status:404};
const waiting={"admission-requests":{items:[{encounterId:E.toUpperCase(),wardAskedId:W1,wardAsked:"Medicine",reason:"Malaria"}]},
 ["stay-details/"+E]:{revision:2,details:{admissionReason:"Malaria",responsibleDoctorId:D1},requestedReason:"Malaria"}};

test("what is written now is read: ward, reason, doctor, bed",async()=>{
 assert.deepEqual(await admissionNow(service(waiting),E),{wardId:W1,ward:"Medicine",reason:"Malaria",doctorId:D1,bed:null});
 const placed={...waiting,"admission-requests":{items:[]},["placement/"+E]:{ward:"MED",bed:"B4"}};
 assert.equal((await admissionNow(service(placed),E)).bed,"MED · B4");
});
test("a part that cannot be read is never taken for nothing",async()=>{
 for(const route of ["admission-requests","stay-details/"+E,"placement/"+E])assert.equal(await admissionNow(service(waiting,{[route]:503}),E),"unread",route);
});
test("the words name each change, and say that the doctor stays when none is chosen",async()=>{
 const was=await admissionNow(service(waiting),E);
 const en=admissionAgain(was,{wardId:W2,ward:"Surgery",reason:"Appendicitis",doctorId:""},"en");
 assert.match(en,/Nothing is sent yet/);assert.match(en,/from “Medicine” to “Surgery”/);assert.match(en,/from “Malaria” to “Appendicitis”/);assert.match(en,/doctor stays the same/);
 assert.match(admissionAgain(was,{wardId:W1,ward:"Medicine",reason:"Malaria",doctorId:D2},"en"),/replaced by the one you chose/);
 const same=admissionAgain(was,{wardId:W1,ward:"Medicine",reason:"Malaria",doctorId:D1},"fr");
 assert.match(same,/Rien n’est encore envoyé/);assert.doesNotMatch(same,/passe de/);assert.match(same,/reste le même/);
});
test("the ward says who gets the results when it named another doctor than the visit",async()=>{
 assert.equal(resultsDoctor({responsibleDoctorId:D1,visitDoctorId:D2}),D2);
 for(const d of [null,{responsibleDoctorId:D1},{responsibleDoctorId:D1,visitDoctorId:D1.toUpperCase()}])assert.equal(resultsDoctor(d),null);
 const beside={...waiting,["stay-details/"+E]:{revision:2,details:{admissionReason:"Malaria",responsibleDoctorId:D1,visitDoctorId:D2},requestedReason:null}};
 const was=await admissionNow(service(beside),E),now={wardId:W1,ward:"Medicine",reason:"Malaria"};
 assert.equal(was.resultsDoctorId,D2);
 assert.match(admissionAgain(was,{...now,doctorId:D1},"en"),/Results go to another doctor now/);assert.match(admissionAgain(was,{...now,doctorId:D1},"fr"),/Les résultats vont actuellement/);
 assert.doesNotMatch(admissionAgain(was,{...now,doctorId:""},"en"),/Results go/);
 const web=f=>readFileSync(new URL("../apps/web/components/wards-maternity/"+f,import.meta.url),"utf8");
 for(const f of ["InpatientRecord.tsx","WardsHome.tsx"]){assert.match(web(f),/resultsDoctor\(/,f);assert.match(web(f),/RESULTS_GO_TO/,f);}
 assert.match(web("WardDialogs.tsx"),/responsibleDoctorSeenId:\(v\.doctor\?d\?\.visitDoctorId:null\)\?\?d\?\.responsibleDoctorId\?\?null/);
});
test("the form asks before its first write and keeps the doctor",()=>{
 const s=readFileSync(new URL("../apps/web/components/wards-maternity/WardDialogs.tsx",import.meta.url),"utf8").replace(/\r\n/g,"\n");
 const save=s.slice(s.indexOf(" admission:{"),s.indexOf(" rule:{"));
 assert.ok(save.indexOf("admissionNow(")>0&&save.indexOf("admissionNow(")<save.indexOf('"encounter.request_admission",{reason}'));
 assert.match(save,/responsibleDoctorId:v\.doctor\|\|d\?\.responsibleDoctorId\|\|null/);
});
