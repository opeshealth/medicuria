// The activity log (/workforce/activity-log): the answer of the audit service, words, kinds, the web proxy, who is offered the page, and the printed list.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as A from "../apps/web/lib/audit/activity.ts";
import {speak} from "../apps/web/lib/audit/activity-words.ts";
import {allowed,limitsOf,query} from "../apps/web/lib/audit/proxy-policy.ts";
import {activitySheet} from "../apps/web/lib/print-lists/activity.ts";
import {readPeople,withLineNames} from "../apps/web/lib/audit/people.ts";
import {lineNames} from "../apps/web/lib/audit/line-names.mjs";
import {featureStatuses,moduleStatus} from "../apps/web/lib/app-shell/module-status.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ID="0f8fad5b-d9cb-469f-a165-70867728950e",STAFF="1f8fad5b-d9cb-469f-a165-70867728950e";
const row=o=>({eventId:ID,occurredAt:"2026-12-23T08:00:00Z",actorRef:STAFF,departmentCode:"PHARM",action:"STOCK_REQUEST_APPROVED",outcome:"SUCCESS",subjectRef:null,source:"m13.pharmacy",sourceEventId:"7",...o});
const page=o=>({items:[row()],departments:null,departmentsCurrent:true,nextCursor:null,...o});

test("an answer that is not a page of the log is refused, never shown as an empty log",()=>{
 assert.equal(A.parseActivity(page()).items.length,1);
 for(const bad of [null,{},{items:[]},page({departments:"PHARM"}),page({items:[row({action:""})]}),page({items:[row({occurredAt:"yesterday"})]})])assert.equal(A.parseActivity(bad),null);
 assert.equal(A.parseActivity(page({departments:[],departmentsCurrent:false})).departmentsCurrent,false);
 assert.equal(A.parseHealth([{source:"m24.hr",waiting:3,blocked:false}])[0].lastEventAt,null);
 assert.equal(A.parseHealth([{source:"m24.hr"}]),null);
});
test("every action the services write today has words in both languages, and none is shown as a code",()=>{
 for(const code of JSON.parse(read("tests/fixtures/activity-log-actions.json")))for(const lang of ["en","fr"]){
  const s=speak(code,lang);
  assert.ok(s.text.trim(),code);assert.doesNotMatch(s.text,/_|undefined/,code);
  if(lang==="fr")assert.deepEqual(s.unknown,[],code);
 }
});
test("an action nobody named yet stays readable",()=>{
 assert.equal(speak("ZEBRA_APPROVED","en").text,"Zebra: approved");assert.equal(speak("zebra.approved","fr").text,"Zebra : approbation");
 assert.equal(speak("SIGNIN_DENIED","fr").text,"Connexion refusée");
});
test("every source the relay reads has a name in both languages",()=>{
 const conf=JSON.parse(read("services/audit-relay/config/sources.json")),words=read("apps/web/lib/audit/activity.ts");
 for(const {key} of conf.sources??conf){assert.ok(words.includes(key+"|"),key);assert.ok(A.sourceWords(key,"en")&&A.sourceWords(key,"fr"),key);}
});
test("rows are grouped into the kinds people ask for",()=>{
 const k=(source,action)=>A.kindOf({source,action});
 assert.equal(k("m33.signin","SIGNIN_DENIED"),"signin");assert.equal(k("m33.emergency-access","OPENED"),"emergency");assert.equal(k("clinical.read","PATIENT_READ"),"record");
 assert.equal(k("m11.lab-command","LAB_ORDER_REQUESTED"),"order");assert.equal(k("m11.lab-command","LAB_RESULT_VERIFIED"),"result");assert.equal(k("m13.pharmacy","HANDED_OVER"),"medicine");
 assert.equal(k("m19.billing","PAYMENT_RECORDED"),"money");assert.equal(k("ops.audit","STOCK_COUNT_APPROVED"),"stock");assert.equal(k("m24.hr","LEAVE_APPROVED"),"staff");assert.equal(k("m37.settings","SAVED"),"setting");assert.equal(k("ops.audit","TRIP_STARTED"),"other");
});
test("what the service can narrow is asked of it, the rest is sorted here",()=>{
 const f={from:"2026-12-20",to:"2026-12-23",staff:STAFF,patient:"",department:"PHARM",kind:"signin",result:"refused"};
 const q=A.serviceQuery(f,{from:"2026-12-19T23:00:00.000Z",to:"2026-12-23T23:00:00.000Z"});
 assert.deepEqual(q,{from:"2026-12-19T23:00:00.000Z",to:"2026-12-23T23:00:00.000Z",staff:STAFF,department:"PHARM",outcome:"DENIED",source:"m33.signin"});
 assert.ok(query("activity",new URLSearchParams({...q,limit:"25"})),"the web proxy lets it through");
 assert.equal(A.sortedHere("signin"),false);assert.equal(A.sortedHere("money"),true);
 assert.equal(A.matches(row(),"stock","Réfusé noel","Noël · refusé"),true);assert.equal(A.matches(row(),"money","",""),false);
 assert.equal(A.dayAfter("2026-12-31"),"2027-01-01");assert.equal(A.daysBefore("2026-03-01",1),"2026-02-28");
});
test("the web proxy passes the three reads with strict questions, and never a write or the relay",()=>{
 for(const r of ["activity","activity/export","health/sources"]){assert.equal(allowed("GET",r),true,r);assert.equal(allowed("POST",r),false,r);}
 for(const r of ["relay/events","relay/departments","relay/health"])for(const m of ["GET","POST"])assert.equal(allowed(m,r),false,r);
 const q=(r,s)=>query(r,new URLSearchParams(s));
 assert.equal(q("activity","staff="+ID.toUpperCase()+"&limit=100&cursor=abc_-").get("staff"),ID);
 for(const bad of ["limit=0","limit=101","staff=me","outcome=MAYBE","source=A B","from=today","cursor=a.b","offset=1","department=ph","staff="+ID+"&staff="+ID])assert.equal(q("activity",bad),null,bad);
 assert.ok(allowed("GET","settings")&&allowed("POST","settings"));assert.equal(q("settings","limit=10"),null);
 assert.equal(q("activity/export","limit=10"),null);assert.equal(q("health/sources","staff="+ID),null);
 assert.equal(q("events","staff="+ID),null,"the older reads are as strict as before");
 assert.ok(limitsOf("activity/export").bytes>limitsOf("activity").bytes);
});
test("the right to the log opens that page only, not the audit module",()=>{
 const as=(...permissions)=>({audit:{ok:true,permissions}}),audit={id:"M34",service:"audit",originEnv:"X",permissionPrefixes:["m34:"]};
 const f=(...p)=>featureStatuses(as(...p)),m=(...p)=>moduleStatus(audit,{X:"1"},{signedIn:true,identityReady:true},as(...p));
 assert.equal(f("m34:activity_department")["M34.activity"],"available");assert.equal(f("m34:activity_department")["M34.activityAll"],"role");
 assert.equal(f("m34:activity_all")["M34.activityAll"],"available");assert.equal(f("m34:read")["M34.activity"],"role");
 assert.equal(m("m34:activity_all"),"role");assert.equal(m("m34:read"),"available");assert.equal(featureStatuses({audit:{ok:false,status:403}})["M34.activity"],"role");
});
test("the printed log names people, says what it left out, and gives a record number where a name may not be shown",()=>{
 const people={byRef:new Map([[STAFF,{ref:STAFF,name:"Ama Test",number:"PH-01",department:"Pharmacy"}]]),departments:new Map([["PHARM","Pharmacy"]])};
 const c={zone:"Africa/Douala",dateFormat:"DD/MM/YYYY",timeFormat:"24H",now:"2026-12-23T09:00:00Z"};
 const log=A.parseActivity(page({departments:["PHARM"],truncated:true,items:[row({subjectRef:ID}),row({source:"m19.billing",action:"PAYMENT_RECORDED"})]}));
 for(const lang of ["en","fr"]){
  const s=activitySheet(log,people,new Map(),c,lang,{from:"2026-12-22",to:"2026-12-23",kind:"stock"});
  assert.equal(s.sections[0].rows.length,1,"only that kind");
  const all=activitySheet(log,people,new Map(),c,lang,{from:"2026-12-22",to:"2026-12-23",kind:""}),line=all.sections[0].rows[0];
  assert.equal(all.sections[0].rows.length,2);
  assert.deepEqual([line[1],line[2],line[3]],["Ama Test","PH-01","Pharmacy"]);assert.match(line[5],/not available|non disponible/);assert.equal(all.alerts.length,1);
  assert.equal(all.facts[1][1],"Pharmacy");assert.equal(line.length,all.cols.length);
 }
});
test("each line has the name and the sign-in staff ID; without a name the staff ID stands there, from the sign-in accounts when HR has no file",async()=>{
 const ref=n=>"2f8fad5b-d9cb-469f-a165-7086772895"+n,asked=[],before=globalThis.fetch;
 const answers={"/api/hr/proxy/staff-directory":{items:[{id:"s1",userRef:ref("01"),displayName:"Ama Test",department:"Pharmacy"},{id:"s2",userRef:ref("02"),displayName:null}]},
  "/api/hr/proxy/staff?size=100&page=0":{items:[{id:"s1",staffId:"PH-01",staffNumber:"0007"},{id:"s2",staffId:"NU-02"}]},
  "/api/identity-and-access/workforce/staff-accounts":{accounts:[{user_ref:ref("01"),staff_id:"OTHER",given_name:"Not",family_name:"Used"},{user_ref:ref("03"),staff_id:"IT-03",given_name:"Bih",family_name:"Test"},{user_ref:ref("04"),staff_id:"IT-04"}]}};
 globalThis.fetch=async u=>{asked.push(String(u));const body=answers[String(u)];return new Response(JSON.stringify(body??{}),{status:body?200:403,headers:{"Content-Type":"application/json"}});};
 let people;try{people=await readPeople();}finally{globalThis.fetch=before;}
 const seen=n=>{const p=people.byRef.get(ref(n));return [p?.name,p?.number,p?.department];};
 assert.deepEqual(seen("01"),["Ama Test","PH-01","Pharmacy"],"HR comes first, and the ID is the one the person signs in with");
 assert.deepEqual(seen("02"),[null,"NU-02",null]);assert.deepEqual(seen("03"),["Bih Test","IT-03",null]);assert.deepEqual(seen("04"),[null,"IT-04",null]);
 const log=A.parseActivity(page({items:["01","02","03","04","05"].map(n=>row({actorRef:ref(n)}))}));
 const s=activitySheet(log,people,new Map(),{zone:"Africa/Douala",dateFormat:"DD/MM/YYYY",timeFormat:"24H",now:"2026-12-23T09:00:00Z"},"en",{from:"2026-12-22",to:"2026-12-23",kind:""});
 assert.deepEqual(s.sections[0].rows.map(r=>r[1]),["Ama Test","Staff member","Bih Test","Staff member","Name not available"]);
 assert.doesNotMatch(JSON.stringify(s),/2f8fad5b/,"never the long number");
});
test("a person without a staff file is named through the log itself, asked once, and never as a number",async()=>{
 const ref=n=>"3f8fad5b-d9cb-469f-a165-7086772895"+n,before=globalThis.fetch,sent=[];
 const known={byRef:new Map([[ref("01"),{ref:ref("01"),name:"Ama Test",number:"PH-01",department:"Pharmacy"}]]),departments:new Map()};
 let people,again,failed;
 try{
  globalThis.fetch=async(u,o)=>{sent.push([String(u),JSON.parse(o.body).refs]);return Response.json({people:[{ref:ref("02"),name:"Hospital director",staffId:"DIR-02"},{ref:ref("03"),name:null,staffId:"OPS-03"}]});};
  people=await withLineNames(known,[ref("01"),ref("02"),ref("02"),ref("03"),ref("04")]);again=await withLineNames(people,[ref("02"),ref("03"),ref("04")]);
  globalThis.fetch=async()=>Response.json({error:"names_unavailable"},{status:503});failed=await withLineNames(known,[ref("02")]);
 }finally{globalThis.fetch=before;}
 assert.deepEqual(sent,[["/api/audit/proxy/activity/people",[ref("02"),ref("03"),ref("04")]]]);assert.equal(again,people);assert.equal(failed,null);
 const log=A.parseActivity(page({items:["01","02","03","04"].map(n=>row({actorRef:ref(n),source:"m33.identity",subjectRef:ref("03")}))}));
 for(const [lang,member,nobody] of [["en","Staff member","Account without a name"],["fr","Membre du personnel","Compte sans nom"]]){
  const s=activitySheet(log,people,new Map(),{zone:"Africa/Douala",dateFormat:"DD/MM/YYYY",timeFormat:"24H",now:"2026-12-23T09:00:00Z"},lang,{from:"2026-12-22",to:"2026-12-23",kind:""});
  assert.deepEqual(s.sections[0].rows.map(r=>[r[1],r[2]]),[["Ama Test","PH-01"],["Hospital director","DIR-02"],[member,"OPS-03"],[nobody,""]]);
  assert.equal(s.sections[0].rows[0][5],member+" · OPS-03");assert.doesNotMatch(JSON.stringify(s),/3f8fad5b/);
 }
});
test("the web server asks names only for the people and the facility the audit service answered",async()=>{
 const env={MEDICURIA_STAFF_SIGNIN_INTERNAL_URL:"http://signin:8080",MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET:"x".repeat(32)},asked=[];
 const answer=async(u,o)=>{asked.push([u,new URLSearchParams(o.body)]);return Response.json({people:[{user_ref:STAFF,name:"Ama Test",staff_id:"PH-01",phone:"1"},{user_ref:ID,name:"Not asked",staff_id:"X-1"}]});};
 assert.deepEqual(await lineNames({facilityId:ID,refs:[STAFF]},env,answer),{status:200,body:{people:[{ref:STAFF,name:"Ama Test",staffId:"PH-01"}]}});
 assert.equal(asked[0][0],"http://signin:8080/internal/workforce/staff-names");assert.deepEqual([asked[0][1].get("facility_id"),asked[0][1].getAll("user_ref")],[ID,[STAFF]]);
 assert.deepEqual(await lineNames({facilityId:ID,refs:[]},env,answer),{status:200,body:{people:[]}});assert.equal(asked.length,1);
 for(const [visible,e,f] of [[{refs:[STAFF]},env,answer],[{facilityId:ID,refs:["all"]},env,answer],[{facilityId:ID,refs:[STAFF]},{},answer],[{facilityId:ID,refs:[STAFF]},env,async()=>Response.json({error:"unauthorized"},{status:401})]])
  assert.equal((await lineNames(visible,e,f)).status,503);
 assert.equal(allowed("POST","activity/people"),true);assert.equal(allowed("GET","activity/people"),false);
 const route=read("apps/web/app/api/audit/proxy/[...segments]/route.ts");assert.match(route,/route==="activity\/people"&&res\.status===200/);
});
test("the page is reached from the name menu, My department and the director's page, only with the right",()=>{
 assert.match(read("apps/web/components/app-shell/AppShell.tsx"),/state\.statuses\["M34\.activity"\]==="available"&&<li><Link[^>]*href="\/workforce\/activity-log"/);
 assert.match(read("apps/web/components/hr/people/MyDepartment.tsx"),/seesLog&&[\s\S]{0,500}href="\/workforce\/activity-log"/);
 // The director has one way in, the card on Quality and safety: the same line under "More" repeated it (24 December 2026).
 assert.match(read("apps/web/components/analytics/director/Quality.tsx"),/allowedModule\("M34\.activity"\)&&<Card[\s\S]{0,900}href="\/workforce\/activity-log"/);
 const src=read("apps/web/components/audit/ActivityLog.tsx");assert.match(src,/className="list-rows"/);
 assert.match(src,/Human resources can link it/);assert.match(src,/Les ressources humaines peuvent le lier/);
});
