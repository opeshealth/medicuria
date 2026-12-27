/**
 * The job list under the sign-in page (owner 2026-12-27): every job stands under its department and is found by an everyday word, in English and
 * French. Where the list is not offered it stays shut, and a reviewers-only installation keeps exactly the list it had.
 * Needs the installed web packages (TypeScript); no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {createRequire} from "node:module";
import * as demoLogin from "../apps/web/lib/demo-login.mjs";
import {matchesJob,searchWords} from "../apps/web/lib/demo-job-search.mjs";
import * as bounded from "../apps/web/lib/bounded-bytes.mjs";

const {JOB_ROLES,PICKER_ROLES,SIGN_IN_ROLES,SYNTHETIC_ISSUER,demoRole,signInDepartments}=demoLogin;
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
const list=JSON.parse(read("apps/web/lib/demo-signin-departments.json"));
const open=signInDepartments(),jobs=open.flatMap(d=>d.roles),ids=jobs.map(j=>j.id);
const find=query=>jobs.filter(j=>matchesJob(query,j.words)).map(j=>j.id);

test("every job stands in one department, and every line of the list is a real sign-in",()=>{
 const listed=list.departments.flatMap(d=>d.roles);
 assert.equal(new Set(listed).size,listed.length,"each job is listed once");
 for(const id of listed)assert.ok(SIGN_IN_ROLES.some(r=>r.id===id),id+" is a real sign-in");
 assert.deepEqual(ids,listed);
 for(const card of JOB_ROLES.filter(c=>!c.second))assert.ok(ids.includes(card.id),card.id+" has a department");
 // The accounts made for single job titles; each needs a department here too.
 const titles="apps/web/lib/demo-title-cards.json";
 if(existsSync(new URL("../"+titles,import.meta.url)))for(const card of JSON.parse(read(titles)))assert.ok(ids.includes(card.id),card.id+" has a department");
 for(const id of ids)assert.ok(demoRole(id),id+" is opened by the server");
 for(const id of Object.keys(list.words))assert.ok(listed.includes(id),id+" has second names but no line");
});
test("each department has its names in both languages and an icon of its own",()=>{
 const picker=read("apps/web/app/login/LoginRolePicker.tsx"),icons=new Map([...picker.matchAll(/(?:"([a-z-]+)"|\b([a-z]+)): ([A-Z][A-Za-z0-9]+)(?=,)/g)].map(m=>[m[1]??m[2],m[3]]));
 for(const d of list.departments){assert.ok(d.en&&d.fr&&d.words,d.id);assert.ok(icons.has(d.id),d.id+" has an icon");}
 const used=list.departments.map(d=>icons.get(d.id));assert.equal(new Set(used).size,used.length,"no two departments share an icon");
 for(const id of ["maternity","children","emergency","laboratory","pharmacy","mortuary","patient-portal"])assert.ok(open.some(d=>d.id===id),id);
});
test("everyday words find the job, in English and French, with or without accents and capitals",()=>{
 for(const [query,...wanted] of [
  ["midwife","midwife","antenatal-midwife"],["sage-femme","midwife","antenatal-midwife"],["SAGE FEMME","midwife"],["assistant midwife","midwife"],
  ["maternity","midwife","gynaecologist"],["maternite","midwife","gynaecologist"],["ANC","antenatal-midwife"],["CPN","antenatal-midwife"],["antenatal","antenatal-midwife"],["prénatale","antenatal-midwife"],
  ["pediatre","paediatrician"],["pédiatre","paediatrician"],["pediatrician","paediatrician"],["children","paediatrician"],["gynecologue","gynaecologist"],["gynecologist","gynaecologist"],
  ["security guard","job-gateattendant"],["gardien","job-gateattendant"],["surface technician","surface-technician"],["ménage","surface-technician"],
  ["auxiliary nurse","job-nurse"],["aide-soignante","job-nurse"],["scrub nurse","job-theatrenurse"],["ultrasound technician","job-radiographer"],["echographie","job-radiographer"],["radiology technologist","job-radiographer"],
  ["assistant laboratory technician","job-laboratoryscientist"],["assistant technician","job-laboratoryscientist","job-biomedicalandfacilitiestechnician"],["laborantin","job-laboratoryscientist"],["pharmacy and cash desk","job-pharmacist","job-cashier"],
  ["cook","job-kitchenstaff"],["canteen","job-kitchenstaff"],["cuisiniere","job-kitchenstaff"],["driver","job-driverambulancecrew"],["billing","job-billingandinsuranceofficer"],["finances","job-financemanager"],["comptable","job-financemanager"],
  ["human resources","job-hrofficer"],["IT support staff","job-itadministrator"],["informaticien","job-itadministrator"],["administrator","job-itadministrator"],["deputy director","deputy-director"],["statistician","job-statistician"],["store keeper","job-storekeeper"],
  ["medical doctor","job-doctor"],["general practitioner","general-practitioner"],["student doctor","student-doctor"],["dentiste","dentist"],["cardiologue","cardiologist"],["dermatologue","dermatologist"],["rhumatologue","rheumatologist"],["customer service","customer-service"],["patient","patient"],
 ])for(const id of wanted)assert.ok(find(query).includes(id),`"${query}" finds ${id}, not only ${find(query)}`);
 assert.deepEqual(find("  "),ids,"an empty box shows every job");
 assert.deepEqual(find("zzz"),[]);
 assert.deepEqual(searchWords("Cœur, Sage-femme d’été"),["coeur","sage","femme","d","ete"]);
 assert.equal(matchesJob("(.*[","anything"),true,"signs alone are no word, so nothing is hidden");
});
test("reviewers only: the list and the start address hold what they held, and none of the jobs added for the open list",()=>{
 const drawn=JSON.parse(read("apps/web/lib/demo-signin-drawn-roles.json")).drawings.flatMap(d=>d.roles);
 const kept=signInDepartments({reviewersOnly:true}).flatMap(d=>d.roles.map(r=>r.id));
 assert.deepEqual([...kept].sort(),[...drawn].sort());assert.deepEqual([...kept].sort(),PICKER_ROLES.map(r=>r.id).sort());
 for(const id of kept)assert.ok(demoRole(id,true),id);
 const added=ids.filter(id=>!kept.includes(id)&&id!=="job-medicaldirector");assert.ok(added.includes("deputy-director"));
 for(const id of added)assert.equal(demoRole(id,true),null,id+" is not opened for reviewers");
 assert.ok(demoRole("job-medicaldirector",true),"never listed there, always opened: unchanged");
 // "Switch account" offers each job's second person after it.
 const pairs=signInDepartments({reviewersOnly:true,secondPerson:true}).flatMap(d=>d.roles.map(r=>r.id));
 assert.equal(pairs[pairs.indexOf("job-nurse")+1],"job-nurse-2");assert.ok(!ids.some(id=>id.endsWith("-2")));
});
/** The real start address with its own gate, under the settings given. Nothing below the gate may be reached. */
async function start(env,role="job-nurse"){
 const require=createRequire(new URL("../apps/web/package.json",import.meta.url)),ts=require("typescript"),mod={exports:{}};let began=0;
 const js=ts.transpileModule(read("apps/web/app/api/operations/auth/demo-start/route.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const answer=(status,body)=>({status,body,cookies:{set(){}}});
 new Function("require","module","exports","process",js)(name=>{
  if(name==="next/server")return {NextResponse:{json:(body,init)=>answer(init?.status??200,body)}};
  if(name.endsWith("demo-login.mjs"))return demoLogin;
  if(name.endsWith("bounded-bytes.mjs"))return bounded;
  if(name.endsWith("operations-auth"))return {OPS_COOKIE:{},opsConfig:()=>({}),opsCheckOrigin:()=>true,opsCookieOptions:o=>o,opsBeginLogin:async()=>{began++;return answer(303);}};
  if(name.endsWith("auth-navigation-error.mjs"))return {operationsSignInError:(_,status,error)=>answer(status,{error})};
  if(name.endsWith("synthetic-preview/oidc.mjs"))return {syntheticInProcessEnabled:()=>false};
  if(name.endsWith("/reviewer.mjs"))return {isReviewerToken:()=>false};
  return {};
 },mod,mod.exports,{env});
 const reply=await mod.exports.POST({cookies:{get:()=>undefined},headers:new Headers({"content-type":"application/x-www-form-urlencoded"}),body:new Response("role="+role).body});
 return {status:reply.status,error:reply.body?.error,began};
}
test("on a production issuer the start address gives nothing, for every job of the list",async()=>{
 const on={MEDICURIA_DEMO_LOGIN:"true",MEDICURIA_OPS_OIDC_ISSUER:SYNTHETIC_ISSUER};
 assert.deepEqual(await start(on),{status:303,error:undefined,began:1},"the same call opens a job where the list is offered");
 for(const env of [{...on,MEDICURIA_OPS_OIDC_ISSUER:"https://idp.hospital.example"},{...on,MEDICURIA_OIDC_ISSUER:"https://idp.hospital.example"},{MEDICURIA_OPS_OIDC_ISSUER:SYNTHETIC_ISSUER},{}])
  for(const id of ids)assert.deepEqual(await start(env,id),{status:404,error:"demo_login_disabled",began:0},id);
 const reviewers={...on,MEDICURIA_DEMO_LOGIN_FOR:"reviewers"};
 assert.deepEqual(await start(reviewers,"deputy-director"),{status:400,error:"unknown_demo_role",began:0});
 assert.deepEqual(await start(reviewers),{status:403,error:"reviewer_sign_in_required",began:0});
});
test("the script the browser loads holds no job: the search reads only what the page already shows",()=>{
 const search=read("apps/web/app/login/JobSearch.tsx"),picker=read("apps/web/app/login/LoginRolePicker.tsx");
 assert.match(search,/^"use client"/);assert.doesNotMatch(picker,/"use client"/);
 assert.doesNotMatch(search+read("apps/web/lib/demo-job-search.mjs"),/demo-login|demo-signin|\.json/);
 assert.match(search,/<label htmlFor="job-search"/);assert.match(search,/role="status"/);
 assert.ok(search.indexOf("<input")<search.indexOf("{children}"),"the box stands before the list and outside its form");
});
