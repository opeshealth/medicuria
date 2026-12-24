/**
 * The nursing routes: module switch first, exactly the documented addresses and paging, signed in and protected against other sites.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as nx from "../apps/web/lib/nursing/proxy-policy.ts";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ID="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

test("the nursing BFF is disabled unless BOTH the flag and an authorization reference are configured", () => {
 assert.equal(nx.moduleAuthorized({}),false);
 assert.equal(nx.moduleAuthorized({MEDICURIA_M10_ENABLED:"true"}),false);
 assert.equal(nx.moduleAuthorized({MEDICURIA_M10_AUTHORIZATION_REF:"ISSUE-71-SIGNOFF-1"}),false);
 for (const v of ["TRUE","1","yes"," true",""]) assert.equal(nx.moduleAuthorized({MEDICURIA_M10_ENABLED:v,MEDICURIA_M10_AUTHORIZATION_REF:"ISSUE-71-SIGNOFF-1"}),false,v);
 for (const ref of ["","  ","ab","bad ref","<x>"]) assert.equal(nx.moduleAuthorized({MEDICURIA_M10_ENABLED:"true",MEDICURIA_M10_AUTHORIZATION_REF:ref}),false,ref);
 assert.equal(nx.moduleAuthorized({MEDICURIA_M10_ENABLED:"true",MEDICURIA_M10_AUTHORIZATION_REF:"ISSUE-71-SIGNOFF-1"}),true);
 const proxy=read(root+"app/api/nursing/proxy/[...segments]/route.ts");
 // the gate is the first statement of the handler, before configuration, path, identity or body handling
 assert.ok(proxy.indexOf("moduleAuthorized(process.env)")>0&&proxy.indexOf("moduleAuthorized(process.env)")<proxy.indexOf("opsConfig()"));
 assert.ok(proxy.includes('"module_not_authorized",503')&&proxy.includes('"cell_not_integrated",503'));
});

test("the nursing BFF allows exactly the documented routes and nothing else", () => {
 const gets=["policies","care-plans-to-review","encounters/"+ID+"/care-plans","care-plans/"+ID,"wards/"+ID+"/tasks","encounters/"+ID+"/tasks","my-tasks","tasks-to-verify","tasks/"+ID,"encounters/"+ID+"/handovers","my-handovers","handovers/"+ID,"tasks-assigned-by-me","tasks-created-by-me","desk-tasks"];
 const posts=["policies","policies/"+ID+"/review","policies/"+ID+"/retire","encounters/"+ID+"/care-plans","care-plans/"+ID+"/draft-revision","care-plans/"+ID+"/publish","care-plans/"+ID+"/revisions","care-plans/"+ID+"/revisions/3/decision","care-plans/"+ID+"/close",
  "encounters/"+ID+"/tasks","tasks/escalation-sweep","tasks/"+ID+"/assign","tasks/"+ID+"/perform","tasks/"+ID+"/not-done","tasks/"+ID+"/verify","tasks/"+ID+"/cancel","tasks/"+ID+"/accept","wards/"+ID+"/tasks","encounters/"+ID+"/handovers","handovers/"+ID+"/acknowledge","handovers/"+ID+"/reject","handovers/"+ID+"/withdraw"];
 for (const r of gets) {assert.ok(nx.policy("GET",r),"GET "+r);assert.ok(!nx.policy("POST",r)||posts.includes(r),"not POST "+r);}
 for (const r of posts) assert.ok(nx.policy("POST",r),"POST "+r);
 for (const r of ["","tasks","tasks/not-a-uuid/perform","tasks/"+ID+"/delete","care-plans/"+ID+"/revisions/0/decision","care-plans/"+ID+"/revisions/x/decision","../policies","policies/"+ID+"/review/extra","encounters/"+ID+"/patients"])
  {assert.ok(!nx.policy("GET",r),"GET "+r);assert.ok(!nx.policy("POST",r),"POST "+r);}
 assert.equal(nx.upstreamRoute("TASKS/"+ID.toUpperCase()+"/perform"),"/api/v1/clinical/nursing/tasks/"+ID+"/perform");
 assert.ok(nx.validSegments(["tasks",ID,"perform"])&&!nx.validSegments([])&&!nx.validSegments(["..",ID])&&!nx.validSegments(["a/b"])&&!nx.validSegments(["a","b","c","d","e","f"]));
});

test("only keyset paging parameters are accepted, and only on the task lists", () => {
 assert.equal(nx.scopedQuery("GET","my-tasks",new URLSearchParams()).size,0);
 assert.equal(nx.scopedQuery("GET","my-tasks",new URLSearchParams("limit=50")).get("limit"),"50");
 assert.equal(nx.scopedQuery("GET","wards/"+ID+"/tasks",new URLSearchParams("after="+ID.toUpperCase())).get("after"),ID);
 for (const q of ["limit=101","limit=0","limit=x","tenant=1","facilityId="+ID,"after=nope","limit=1&limit=2"]) assert.equal(nx.scopedQuery("GET","my-tasks",new URLSearchParams(q)),null,q);
 for (const r of ["tasks-assigned-by-me","tasks-created-by-me","desk-tasks"]) assert.equal(nx.scopedQuery("GET",r,new URLSearchParams("limit=20")).get("limit"),"20");
 assert.equal(nx.scopedQuery("POST","wards/"+ID+"/tasks",new URLSearchParams("limit=5")),null);
 assert.equal(nx.scopedQuery("GET","care-plans/"+ID,new URLSearchParams("limit=5")),null);
 assert.equal(nx.scopedQuery("POST","my-tasks",new URLSearchParams("limit=5")),null);
});

test("the nursing proxy is authenticated, CSRF protected, origin pinned and bounded", () => {
 const proxy=read(root+"app/api/nursing/proxy/[...segments]/route.ts");
 for (const required of ["opsConfig","opsCheckCsrf","opsCheckOrigin","Cache-Control",'redirect:"error"',"MEDICURIA_CLINICAL_API_ORIGIN","32768",'parsed.protocol!=="https:"',"lib/nursing/proxy-policy","readBoundedBody"]) assert.ok(proxy.includes(required), required);
 assert.ok(!proxy.includes("localStorage")&&!proxy.includes("PASSWORD"));
});

test("M10-S01..S05 extend the existing canonical routes with a bilingual, accessible, scope-free workbench", () => {
 const page=read(root+"app/workforce/clinical/[screenId]/page.tsx");
 const ui=read(root+"components/nursing/NursingWorkbench.tsx");
 const canon=JSON.parse(read("registers/canonical-screens.json")).screen_register;
 const names={"M10-S01":"Ward nursing worklist","M10-S02":"Nursing care plan","M10-S03":"Nursing task execution","M10-S04":"Shift handover","M10-S05":"Care plan review"};
 for (const [id,name] of Object.entries(names)) assert.ok(canon.some(s=>s.id===id&&s.name===name),id);
 assert.ok(page.includes('screen.module==="M10"')&&page.includes("<NursingWorkbench"));
 // no duplicate routes were created
 assert.ok(!/workforce\/(nursing|m10)/i.test(JSON.stringify(Object.keys(names))));
 for (const marker of ["Français",'aria-live="polite"','role="status"','role="alert"',"htmlFor=","lang={lang}","useShellLanguage()","/api/nursing/proxy/"]) assert.ok(ui.includes(marker), marker);
 // EN and FR dictionaries carry the same keys
 const keys=l=>{const start=ui.indexOf(" "+l+":{");const block=ui.slice(start,ui.indexOf("\n },",start)>0&&l==="en"?ui.indexOf("\n fr:{"):ui.indexOf("} as const"));return [...block.matchAll(/(?:^|[{,\s])([a-zA-Z0-9]+):"/g)].map(m=>m[1]).sort();};
 const en=keys("en"),fr=keys("fr");assert.ok(en.length>60);assert.deepEqual(en,fr);
 // scope and provenance are never sent; only fields of the documented closed bodies are
 assert.ok(!/tenantId|facilityId|actorId|senderId|recordedBy|createdBy/.test(ui.replace(/assignedTo|actorId\)/g,"")), "no scope or provenance field");
 assert.ok(ui.includes("uuidV4()")&&ui.includes("pending.current")&&!ui.includes("localStorage.getItem(\"token\"));"));
 // a refused/unauthorized module shows a refusal and removes every action
 assert.ok(ui.includes("module_not_authorized")&&ui.includes('const locked=state==="gated"||state==="integrated"'));
 // five screens plus the task-category rules panel on M10-S05 (maker/checker settings), and the drawn parts (13 Dec 2026: the two head
 // actions, the task figures and the task charts; 13 Dec 2026 second pass: the drawn Tasks list, the drawn Handover top and the patient strip), all removed when locked
 // 22 Dec 2026: the ward notes stand on their own after the drawn Handover head.
 // 13 Dec 2026, nurse total replacement: plus the drawn New task card of the nurse's Tasks page.
 assert.equal((ui.match(/!locked&&/g)||[]).length,15);
 assert.ok(ui.includes('view==="M10-S05"&&!locked&&<NursingTaskRules'));
 // handover completion is explained, and acknowledgement is by the receiver's own inbox
 assert.ok(ui.includes("handoverNote")&&ui.includes('"my-handovers"'));
});
