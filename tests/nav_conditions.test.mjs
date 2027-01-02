/**
 * Menu lines for whoever the hospital picked (apps/web/lib/app-shell/nav-conditions.mjs, "when" in role-nav.json): a named condition the server
 * answers for the signed-in person, read once and kept until sign-out; hidden until answered yes. First use: "Emergency access review"
 * (m33.emergencyAccess.reviewJobs). The line hides or shows only; the identity database stays the gate.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {NAV_CONDITIONS,conditionsOf,hiddenByCondition,readNavConditions,forgetNavConditions} from "../apps/web/lib/app-shell/nav-conditions.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r","");
const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json")),jobs=JSON.parse(read("apps/web/lib/app-shell/job-nav.json"));
const itemsOf=menu=>[...menu.sections.flatMap(s=>s.items),...(menu.after??[])];
const drawn=Object.entries(nav.drawn).filter(([,m])=>m&&typeof m==="object");
const store=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,v);},removeItem:k=>{m.delete(k);},key:i=>[...m.keys()][i]??null,get length(){return m.size;}};};
const answer=body=>{const calls=[];return {calls,fetcher:async(url,init)=>{calls.push([url,init]);return body instanceof Error?Promise.reject(body):{ok:body!==null,json:async()=>body};}};};
const PERSON="20000000-0000-4000-8000-0000000000a1",OTHER="20000000-0000-4000-8000-0000000000a2",REVIEW="reviewsEmergencyAccess";

test("every condition a menu names is known, reads a same-origin address of the person's own, and each menu line says it in English and French",()=>{
 const used=new Set();
 for(const [key,menu] of drawn)for(const item of itemsOf(menu))if("when" in item){
  assert.ok(Object.hasOwn(NAV_CONDITIONS,item.when),key+": "+item.when+" is not a known condition");used.add(item.when);
  assert.ok(item.en&&item.fr&&item.icon,key+": words and icon");
 }
 assert.ok(used.has(REVIEW));
 for(const [name,c] of Object.entries(NAV_CONDITIONS)){assert.match(c.read,/^\/api\/[a-z-]+\//,name);assert.equal(typeof c.holds,"function",name);}
 assert.deepEqual(conditionsOf(nav.drawn.R38),["approvesOpeningStock",REVIEW]);assert.deepEqual(conditionsOf(null),[]);
});
test("a line with a condition is hidden until the answer is yes; a line without one is never hidden by it",()=>{
 const line={en:"x",when:REVIEW};
 for(const answers of [null,undefined,{},{[REVIEW]:false},{other:true}])assert.equal(hiddenByCondition(line,answers),true);
 assert.equal(hiddenByCondition(line,{[REVIEW]:true}),false);assert.equal(hiddenByCondition({en:"x"},null),false);
 assert.equal(hiddenByCondition({en:"x",when:"notKnownHere"},{}),true,"an unknown name stays hidden");
});
test("the reviewer's condition holds only for REVIEW in the person's own authorities",()=>{
 const {holds,read:address}=NAV_CONDITIONS[REVIEW];
 assert.equal(address,"/api/identity-and-access/screens/my-authorities");
 assert.equal(holds({emergencyAccess:["REQUEST","REVIEW"]}),true);
 for(const body of [{emergencyAccess:["REQUEST","VIEW"]},{emergencyAccess:[]},{emergencyAccess:"REVIEW"},{},null])assert.equal(holds(body),false);
});
test("asked once per person and kept: a second ask makes no second read, another person is asked anew, sign-out forgets",async()=>{
 forgetNavConditions(null);
 const kept=store(),yes=answer({emergencyAccess:["REVIEW"]});
 assert.deepEqual(await readNavConditions([REVIEW,REVIEW],PERSON,{fetcher:yes.fetcher,storage:kept}),{[REVIEW]:true});
 assert.deepEqual(await readNavConditions([REVIEW],PERSON,{fetcher:yes.fetcher,storage:kept}),{[REVIEW]:true});
 assert.equal(yes.calls.length,1);assert.equal(yes.calls[0][0],"/api/identity-and-access/screens/my-authorities");assert.equal(yes.calls[0][1].credentials,"same-origin");
 // After a reload (nothing in memory) the kept answer is used; nothing of it is an authority, only a line shown or not.
 forgetNavConditions(null);
 assert.deepEqual(await readNavConditions([REVIEW],PERSON,{fetcher:yes.fetcher,storage:kept}),{[REVIEW]:true});assert.equal(yes.calls.length,1);
 const no=answer({emergencyAccess:["REQUEST"]});
 assert.deepEqual(await readNavConditions([REVIEW],OTHER,{fetcher:no.fetcher,storage:kept}),{[REVIEW]:false});assert.equal(no.calls.length,1);
 forgetNavConditions(kept);assert.equal(kept.length,0);
 assert.deepEqual(await readNavConditions([REVIEW],PERSON,{fetcher:no.fetcher,storage:kept}),{[REVIEW]:false});assert.equal(no.calls.length,2);
});
test("a failed read, a refusal, nobody signed in or an unknown name answer nothing, so the line stays hidden, and a failure is asked again",async()=>{
 forgetNavConditions(null);
 for(const body of [null,new Error("offline")]){
  const kept=store(),bad=answer(body);
  assert.deepEqual(await readNavConditions([REVIEW],PERSON,{fetcher:bad.fetcher,storage:kept}),{});assert.equal(kept.length,0);
  const yes=answer({emergencyAccess:["REVIEW"]});
  assert.deepEqual(await readNavConditions([REVIEW],PERSON,{fetcher:yes.fetcher,storage:kept}),{[REVIEW]:true});
  forgetNavConditions(null);
 }
 const none=answer({emergencyAccess:["REVIEW"]});
 assert.deepEqual(await readNavConditions([REVIEW],null,{fetcher:none.fetcher,storage:store()}),{});
 assert.deepEqual(await readNavConditions(["notKnownHere"],PERSON,{fetcher:none.fetcher,storage:store()}),{});assert.equal(none.calls.length,0);
});
test("Emergency access review is in the menus of the five leader jobs, each only for whoever was picked",()=>{
 const menus={"JOB-HOSPITALDIRECTOR":"R38","JOB-MEDICALDIRECTOR":"R40","JOB-PRIVACYANDAUDITOFFICER":"R41","JOB-WARDMANAGER":"R07","JOB-ITADMINISTRATOR":"JOB-ITADMINISTRATOR"};
 for(const [job,key] of Object.entries(menus)){
  // The shell draws a job with its own drawing, or with the drawing of the designed menu it behaves as (AppShell drawnMenu).
  assert.equal(Object.hasOwn(nav.drawn,job)?job:jobs.like[job],key,job);
  const lines=itemsOf(nav.drawn[key]).filter(i=>(i.ids??[]).includes("M33-S07"));
  assert.equal(lines.length,1,job);assert.equal(lines[0].when,REVIEW,job);
  assert.equal(lines[0].en,"Emergency access review");assert.equal(lines[0].fr,"Revue des accès d’urgence");
 }
 // A job without the access module in its rights still gets the line when picked: it opens the address, and the page asks the identity service.
 for(const key of ["R38","R40","R07"]){const line=itemsOf(nav.drawn[key]).find(i=>i.when===REVIEW);assert.equal(line.href,"/workforce/access/emergency-access-review");assert.equal(line.area,undefined);}
});
test("the shell asks after the first paint, holds the answer for the person it was asked for, and forgets at sign-out and lock",()=>{
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.match(shell,/window\.requestIdleCallback\(ask,\{timeout:2000\}\)/);
 assert.match(shell,/readNavConditions\(whenNames\.split\("\\n"\),whenPerson\)/);
 assert.match(shell,/const navWhen=whenAnswers&&whenAnswers\.person===whenPerson\?whenAnswers\.answers:null;/);
 assert.match(shell,/const hiddenBySetting=\(item:DrawnItem\)=>hiddenByCondition\(item,navWhen\)\|\|/);
 assert.match(shell,/const forgetSession=\(\)=>\{forgetSearchWords\(\);forgetNavConditions\(\);/);
});
test("the director's card: hidden for somebody who may not read the list, and a way to the review page for a picked job",()=>{
 const card=read("apps/web/components/analytics/director/Quality.tsx");
 assert.match(card,/if\(emergency==="denied"\)return reviewer\?<Card[^\n]*\n[^\n]*data-emergency-reviewer-only[^\n]*\n\s*<Btn icon=\{Eye\} label=\{tr\("Review","Revoir"\)\} href=\{screenPath\("M33-S07"\)\}\/>\n\s*<\/Card>:null;/);
 assert.ok(card.includes("L’hôpital a choisi votre poste pour revoir les accès d’urgence."));
});
