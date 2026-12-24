/**
 * Waiting list, recurring appointments and blocked slots: the web server forwards only these routes with checked questions, and the page
 * has them in both languages.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const policy=await import("../apps/web/lib/scheduling/proxy-policy.ts");
const read=p=>readFileSync(p,"utf8");
const ui=read("apps/web/components/scheduling/SchedulingWorkbench.tsx");
const id="0f6b2c3e-1a2b-4c3d-8e4f-5a6b7c8d9e0f";
const q=s=>new URLSearchParams(s);

test("M02 BFF allowlist covers availability, links, paging, facility zone and recurrence only",()=>{
 for(const r of ["slots","slots/page","appointments/page","appointments/"+id,"resources/"+id+"/availability","appointments/"+id+"/links","facility/settings","roster/shifts","appointments/day"])
  assert.ok(policy.allowed("GET",r),"GET "+r);
 for(const r of ["appointments/"+id+"/links","facility/settings","recurrence-rules","appointments/"+id+"/confirm","waitlist/"+id+"/accept"])
  assert.ok(policy.allowed("POST",r),"POST "+r);
 // machine-to-machine and fail-closed governance routes are never reachable from a browser
 for(const r of ["roster/shifts","roster/shifts/"+id+"/revoke","appointments/"+id+"/override","patient_proofs","outbox","audit_events"])
  assert.ok(!policy.allowed("POST",r),"POST "+r);
 for(const r of ["slots/"+id,"waitlist/"+id,"resources/"+id])assert.ok(policy.allowed("GET",r),"GET by id "+r);
 for(const r of ["patient_proofs/"+id,"patient_proofs/page","audit_events","outbox/page","resources/"+id+"/links","appointments/"+id+"/availability","recurrence-rules"])
  assert.ok(!policy.allowed("GET",r),"GET "+r);
});

test("M02 BFF query allowlist rejects unknown, repeated and malformed parameters",()=>{
 assert.equal(policy.scopedQuery("slots",q("limit=50")).toString(),"limit=50");
 assert.equal(policy.scopedQuery("slots",q("limit=0")),null);
 assert.equal(policy.scopedQuery("slots",q("limit=101")),null);
 assert.equal(policy.scopedQuery("slots",q("facility=x")),null);
 assert.equal(policy.scopedQuery("slots",q("limit=5&limit=6")),null);
 const cursor="A".repeat(40);
 assert.equal(policy.scopedQuery("slots/page",q("limit=25&after="+cursor)).get("after"),cursor);
 assert.equal(policy.scopedQuery("slots/page",q("after=%25%25")),null);
 const window="from=2026-12-01T09:00:00.000Z&to=2026-12-08T09:00:00.000Z&limit=50";
 const route="resources/"+id+"/availability";
 assert.ok(policy.scopedQuery(route,q(window)));
 assert.equal(policy.scopedQuery(route,q("from=2026-12-01T09:00:00.000Z")),null,"to is required");
 assert.equal(policy.scopedQuery(route,q("from=yesterday&to=tomorrow")),null);
 assert.equal(policy.scopedQuery(route,q(window+"&cell=forged")),null,"scope is never client-supplied");
 assert.equal(policy.scopedQuery("appointments/"+id+"/links",q("")).toString(),"");
 assert.equal(policy.scopedQuery("appointments/"+id+"/links",q("x=1")),null);
 assert.equal(policy.scopedQuery("facility/settings",q("")).toString(),"");
 assert.equal(policy.scopedQuery("recurrence-rules",q("")),null);
 assert.equal(policy.scopedQuery("roster/shifts",q("resourceId="+id+"&from=2026-12-01T09:00:00Z&to=2026-12-02T09:00:00Z")).get("resourceId"),id);
 assert.equal(policy.scopedQuery("roster/shifts",q("resourceId=nope&from=2026-12-01T09:00:00Z&to=2026-12-02T09:00:00Z")),null);
 assert.equal(policy.scopedQuery("appointments/day",q("from=2026-12-04T00:00:00Z&to=2026-12-05T00:00:00Z&limit=50")).get("limit"),"50");
 assert.equal(policy.scopedQuery("appointments/day",q("from=2026-12-04T00:00:00Z")),null,"the day read needs a bounded window");
 assert.ok(!policy.allowed("POST","appointments/day"),"the day read is read-only");
 assert.ok(!policy.validSegments(["resources",id,"availability","x"]));
 assert.ok(!policy.validSegments(["..","x"]));
});

test("M02 workbench is wired to the new endpoints, paging and bilingual labels without mock data",()=>{
 for(const needle of ["/page","facility/settings","recurrence-rules","/availability","/links","additionalSlotIds","nextCursor","loadMore",
   "rosterRequired","requiredQualification","aria-live","role=\"status\"","Français"])
  assert.ok(ui.includes(needle),needle);
 assert.ok(ui.includes('api<Row[]>("GET"'),"existing live-list assertion of m02_scheduling_web.test.mjs stays valid");
 // every English label has a French counterpart
 const dictSrc=ui.slice(ui.indexOf("const dict="),ui.indexOf("} as const"));
 const split=dictSrc.indexOf(" fr:{");
 const block=n=>n==="en"?dictSrc.slice(0,split):dictSrc.slice(split);
 const keys=b=>[...b.matchAll(/(?:^|[,{\s])([a-zA-Z]+):"/g)].map(m=>m[1]).sort();
 const en=keys(block("en")),fr=keys(block("fr"));
 assert.ok(en.length>60);
 assert.deepEqual(en,fr);
 assert.ok(!ui.includes("mockData"));assert.ok(!ui.includes("fakePatient"));
 assert.ok(!ui.includes("override\"")&&!ui.includes("/reminders"),"fail-closed governance routes have no browser entry point");
});

test("M02 round-2 BFF: expire, slot block/unblock and history are allow-listed, nothing wider",()=>{
 assert.ok(!policy.allowed("GET","resources/"+id+"/names"));assert.ok(!policy.allowed("POST","slots/"+id+"/names"));
 for(const r of ["waitlist/"+id+"/expire","slots/"+id+"/block","slots/"+id+"/unblock","resources/"+id+"/names"])
  assert.ok(policy.allowed("POST",r),"POST "+r);
 assert.ok(policy.allowed("GET","appointments/"+id+"/history"));
 for(const r of ["waitlist/"+id+"/delete","slots/"+id+"/purge","slots/"+id+"/block/x","appointments/"+id+"/history"])
  assert.ok(!policy.allowed("POST",r),"POST denied "+r);
 for(const r of ["slots/"+id+"/block","slots/"+id+"/unblock","waitlist/"+id+"/expire","appointments/nope/history"])
  assert.ok(!policy.allowed("GET",r),"GET denied "+r);
 const route="appointments/"+id+"/history";
 assert.equal(policy.scopedQuery(route,q("limit=50")).toString(),"limit=50");
 assert.equal(policy.scopedQuery(route,q("")).toString(),"");
 assert.equal(policy.scopedQuery(route,q("limit=101")),null);
 assert.equal(policy.scopedQuery(route,q("cell=forged")),null,"scope is never client-supplied");
 assert.equal(policy.scopedQuery(route,q("actor=x")),null);
});

test("M02 round-2 workbench exposes waitlist fields, expire, block/unblock with coded reason and history, EN/FR",()=>{
 for(const needle of ["priority","preferredFrom","preferredUntil","expiresAt","action(\"expire\")","slots/\"+selected.id+\"/\"+name",
   "reasonCode","BLOCK_REASONS.some(r=>r.code===form.blockReason)","/history","historyTitle","offer_expires_at","block_reason"])
  assert.ok(ui.includes(needle),needle);
 assert.ok(!ui.includes("scope")||!/cell[_A-Za-z]*:|facility[_A-Za-z]*:/.test(ui.slice(ui.indexOf("const run="))),"no scope fields sent by browser");
});

test("M02 Issue 338: workbench offers the IMAGING resource kind and an optional coded cancel/no-show reason, EN/FR",()=>{
 assert.ok(ui.includes('"EQUIPMENT","IMAGING"'));
 // I18N-02/W2-08: the reasons are governed pick lists (lib/scheduling/reason-codes.ts), no longer typed codes.
 assert.match(ui,/closureReason:"Cancellation or no-show reason/);
 assert.ok(ui.includes("CLOSURE_REASONS.map("));
 assert.match(ui,/closureReason:"Motif d.annulation ou d.absence/);
 assert.ok(ui.includes("reasonCode:form.closureReason"));
});
