// Director overview (drawing 12-director): audit card reads the audit service; the director jobs hold read-only audit and the gov:* registers.
// Run: node --test apps/web/components/analytics/director/director-overview.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL(f,import.meta.url),"utf8");
const ws=read("./DirectorWorkspace.tsx");
const catalog=read("../../../../../deploy/synthetic/init/pilot-roles.catalog");
const audit=read("../../../lib/audit/proxy-policy.ts");

test("the audit card reads the latest events only on the quality page",()=>{
 assert.match(ws,/useAuditLatest\(view==="quality"\)/);
 assert.match(ws,/\/api\/audit\/proxy\/events\?limit=10/);
 assert.match(audit,/getters=\["events"/);
});

test("the director jobs get read-only audit and the governance registers, never audit review or export",()=>{
 for(const j of ["hospitaldirector","actingdirector","deputydirector"]){
  const lines=catalog.split("\n").filter(l=>l.startsWith(j+"|"));
  assert.ok(lines.some(l=>/^[a-z]+\|audit\|\|m34:read,m34:search$/.test(l)),j);
  assert.ok(lines.some(l=>l.includes("gov:read")),j);
  assert.ok(!lines.some(l=>/m34:(export_review|retention_review|hold_rescind|export_request)/.test(l)),j);
 }
 assert.ok(!catalog.split("\n").some(l=>l.startsWith("deputydirector|")&&l.includes("gov:actions_manage")));
});

test("money, supplies and staff cards read their own service only on their page",()=>{
 assert.match(ws,/billing-and-cashier\/proxy\/shifts\?status=CLOSED",view==="money"/);
 assert.match(ws,/M22\/stores\/office\/par-levels\?limit=100",view==="supplies"/);
 assert.match(ws,/hr\/proxy\/leave-requests\?status=APPROVED&size=100",view==="staff"/);
 for(const j of ["hospitaldirector","actingdirector"]){
  assert.ok(catalog.includes(j+"|operations||m19:closings_read,m22:read,m21:read"),j);
  assert.ok(catalog.includes(j+"|hr||m24:leave_read"),j);
 }
});
