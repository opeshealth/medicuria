/**
 * The registration and bed routes of the web server: exactly the documented ones, signed in, protected against other sites and limited in
 * size.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as registry from "../apps/web/lib/registry/proxy-policy.ts";
import * as beds from "../apps/web/lib/beds/proxy-policy.ts";
const read=p=>readFileSync(p,"utf8");
const root="apps/web/";
const ID="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

test("M01 registry BFF allows exactly the documented routes", () => {
 for (const r of ["page", "read/" + ID]) assert.ok(registry.policy("GET", r), r);
 for (const r of ["register", "merge-request", "demographics/" + ID, "verify/" + ID, "merge-decision/" + ID]) assert.ok(registry.policy("POST", r), r);
 assert.ok(registry.policy("GET", "candidates/" + ID));
 assert.ok(!registry.policy("POST", "candidates/" + ID));
 assert.ok(registry.policy("GET", "change-history/" + ID) && !registry.policy("POST", "change-history/" + ID) && !registry.policy("GET", "change-history/x"));
 assert.equal(registry.upstreamRoute("change-history/" + ID), "/api/v1/clinical/patients/" + ID + "/change-history");
 assert.ok(!registry.policy("GET", "candidates/x")&& !registry.policy("GET", "candidates"));
 assert.equal(registry.upstreamRoute("candidates/" + ID), "/api/v1/clinical/patients/" + ID + "/duplicate-candidates");
 assert.ok(registry.scopedQuery("GET", new URLSearchParams(), true) && !registry.scopedQuery("GET", new URLSearchParams("limit=5"), true));
 for (const r of ["register", "demographics/" + ID, "anything", "read/not-a-uuid", "../x"]) assert.ok(!registry.policy("GET", r), "GET " + r);
 for (const r of ["page", "read/" + ID, "demographics/x", "merge-decision/", "delete/" + ID, "admin"]) assert.ok(!registry.policy("POST", r), "POST " + r);
 assert.equal(registry.upstreamRoute("page"), "/api/v1/clinical/patients");
 assert.equal(registry.upstreamRoute("register"), "/api/v1/clinical/patients");
 assert.equal(registry.upstreamRoute("merge-request"), "/api/v1/clinical/patients/merge-requests");
 assert.equal(registry.upstreamRoute("read/" + ID), "/api/v1/clinical/patients/" + ID);
 assert.equal(registry.upstreamRoute("demographics/" + ID), "/api/v1/clinical/patients/" + ID + "/demographics");
 assert.equal(registry.upstreamRoute("verify/" + ID), "/api/v1/clinical/patients/" + ID + "/identity-verification");
 assert.equal(registry.upstreamRoute("merge-decision/" + ID), "/api/v1/clinical/patients/merge-requests/" + ID + "/decision");
 assert.equal(registry.upstreamRoute("evil"), null);
 assert.ok(registry.validSegments(["read", ID]) && !registry.validSegments([]) && !registry.validSegments(["a", "b", "c"]) && !registry.validSegments(["..", "x"]) && !registry.validSegments(["a b"]));
});

test("M01 registry BFF bounds queries and refuses anything else", () => {
 assert.equal(registry.scopedQuery("GET", new URLSearchParams("limit=25&after=abc_DEF-123")).toString(), "limit=25&after=abc_DEF-123");
 assert.equal(registry.scopedQuery("GET", new URLSearchParams("limit=0")), null);
 assert.equal(registry.scopedQuery("GET", new URLSearchParams("limit=101")), null);
 assert.equal(registry.scopedQuery("GET", new URLSearchParams("tenantId=" + ID)), null);
 assert.equal(registry.scopedQuery("GET", new URLSearchParams("after=a%20b")), null);
 assert.equal(registry.scopedQuery("GET", new URLSearchParams("limit=1&limit=2")), null);
 assert.equal(registry.scopedQuery("POST", new URLSearchParams("x=1")), null);
 assert.equal(registry.scopedQuery("POST", new URLSearchParams()).size, 0);
});

test("M04 bed BFF allows exactly the documented routes and no query", () => {
 for (const r of ["occupancy", "placement/" + ID, "board/" + ID]) assert.ok(beds.policy("GET", r), r);
 for (const r of ["ward", "bed/" + ID, "assign/" + ID, "service/" + ID, "release/" + ID, "transfer/" + ID]) assert.ok(beds.policy("POST", r), r);
 for (const r of ["ward", "assign/" + ID, "x"]) assert.ok(!beds.policy("GET", r), "GET " + r);
 for (const r of ["occupancy", "placement/" + ID, "delete/" + ID, "assign/x"]) assert.ok(!beds.policy("POST", r), "POST " + r);
 assert.equal(beds.upstreamRoute("occupancy"), "/api/v1/clinical/wards/occupancy");
 assert.equal(beds.upstreamRoute("ward"), "/api/v1/clinical/wards");
 assert.equal(beds.upstreamRoute("board/" + ID), "/api/v1/clinical/wards/" + ID + "/beds");
 assert.equal(beds.upstreamRoute("bed/" + ID), "/api/v1/clinical/wards/" + ID + "/beds");
 assert.equal(beds.upstreamRoute("assign/" + ID), "/api/v1/clinical/beds/" + ID + "/assignments");
 assert.equal(beds.upstreamRoute("service/" + ID), "/api/v1/clinical/beds/" + ID + "/service");
 assert.equal(beds.upstreamRoute("release/" + ID), "/api/v1/clinical/bed-assignments/" + ID + "/release");
 assert.equal(beds.upstreamRoute("transfer/" + ID), "/api/v1/clinical/encounters/" + ID + "/bed-transfer");
 assert.equal(beds.upstreamRoute("placement/" + ID), "/api/v1/clinical/encounters/" + ID + "/bed");
 assert.equal(beds.upstreamRoute("nope"), null);
 assert.equal(beds.scopedQuery("GET", new URLSearchParams("limit=1")), null);
 assert.equal(beds.scopedQuery("GET", new URLSearchParams()).size, 0);
});

test("both proxies are authenticated, CSRF protected, origin pinned and bounded", () => {
 for (const name of ["registry", "beds"]) {
  const proxy = read(root + "app/api/" + name + "/proxy/[...segments]/route.ts");
  for (const required of ["opsConfig", "opsCheckCsrf", "opsCheckOrigin", "Idempotency-Key", "Cache-Control", 'redirect:"error"', "MEDICURIA_CLINICAL_API_ORIGIN", "8192", 'parsed.protocol!=="https:"']) {
   assert.ok(proxy.includes(required), name + " " + required);
  }
  assert.ok(proxy.includes("lib/" + name + "/proxy-policy"));
  assert.ok(!proxy.includes("localStorage") && !proxy.includes("PASSWORD"));
 }
});

test("canonical screens are routed to the live workstations, bilingual and accessible", () => {
 const page = read(root + "app/workforce/clinical/[screenId]/page.tsx");
 const canon = JSON.parse(read("registers/canonical-screens.json")).screen_register;
 const ids = new Set(canon.map(s => s.id));
 for (const id of ["M01-S02", "M01-S04", "M01-S05", "M01-S06", "M04-S04", "M04-S05"]) { assert.ok(ids.has(id), id); assert.ok(page.includes('"' + id + '"'), id); }
 assert.ok(page.includes("<RegistryWorkbench") && page.includes("<BedBoard"));
 for (const file of ["components/registry/RegistryWorkbench.tsx", "components/beds/BedBoard.tsx"]) {
  const ui = read(root + file);
  for (const marker of ["Français", "aria-current", 'aria-live="polite"', 'role="status"', 'role="alert"', "htmlFor=", "aria-pressed", "lang={lang}"]) assert.ok(ui.includes(marker), file + " " + marker);
  assert.ok(!ui.includes("localStorage") && !ui.includes("sessionStorage"));
  assert.ok(!/tenantId|facilityId|actorId/.test(ui.replace(/targetPatientId|sourcePatientId/g, "")), file + " must not send scope");
  assert.ok(ui.includes("uuidV4()"), file + " uses a fresh command id per action");
 }
});

test("browser clients cannot reach other routes or fabricate records", () => {
 const client = read(root + "lib/clinical-bff.ts");
 assert.ok(client.includes('credentials:"same-origin"') && client.includes('cache:"no-store"') && client.includes("x-synq-ops-csrf"));
 assert.ok(client.includes("/api/\"+base+\"/proxy/"));
 const registryUi = read(root + "components/registry/RegistryWorkbench.tsx") + read(root + "components/registry/MergeGovernance.tsx"); // merge decisions moved to the M01-S06 governance panel
 assert.ok(registryUi.includes('bff<Page>("registry","GET","page"') && registryUi.includes('"verify/"') && registryUi.includes('"merge-decision/"') && registryUi.includes('"POST","register"'));
 const unknownNeverInvented = registryUi.includes('legalName:f.name.trim()||null') && registryUi.includes('dateOfBirth:f.birth==="KNOWN"?f.dob:null');
 assert.ok(unknownNeverInvented, 'unknown demographics are sent as null, never invented');
 const registrationForm = read(root + "components/registry/RegistrationForm.tsx"); // M01-S02 form on the shared form kit
 assert.ok(registrationForm.includes('disabled={!v.cleared}') && registrationForm.includes('duplicateReviewCleared:v.cleared'), 'registration needs the duplicate-review confirmation');
 assert.ok(registrationForm.includes('legalName:v.name.trim()||null') && registrationForm.includes('dateOfBirth:v.birth==="KNOWN"?v.dob:null'), 'registration sends unknown demographics as null');
 const bedUi = read(root + "components/beds/BedBoard.tsx");
 assert.ok(bedUi.includes('"occupancy"') && bedUi.includes('"board/"') && bedUi.includes('"transfer/"'));
});

test("M04 ADT BFF routes: bounded day windows, canonical ids, outcome/consent only, no query", () => {
 for (const r of ["census", "throughput/1", "throughput/7", "throughput/90", "length-of-stay/30", "outcome/" + ID, "consent/" + ID]) assert.ok(beds.policy("GET", r), "GET " + r);
 for (const r of ["outcome/" + ID, "outcome-confirm/" + ID, "outcome-withdraw/" + ID, "consent/" + ID]) assert.ok(beds.policy("POST", r), "POST " + r);
 for (const r of ["throughput/0", "throughput/91", "throughput/100", "throughput/07", "length-of-stay/x", "outcome-confirm/" + ID, "census/1", "outcome/x"]) assert.ok(!beds.policy("GET", r), "GET " + r);
 for (const r of ["census", "throughput/7", "outcome/x", "grant/" + ID, "staff-grants/" + ID]) assert.ok(!beds.policy("POST", r), "POST " + r);
 assert.equal(beds.upstreamRoute("census"), "/api/v1/clinical/adt/census");
 assert.equal(beds.upstreamRoute("throughput/7"), "/api/v1/clinical/adt/throughput/7");
 assert.equal(beds.upstreamRoute("length-of-stay/90"), "/api/v1/clinical/adt/length-of-stay/90");
 assert.equal(beds.upstreamRoute("throughput/0"), null);
 assert.equal(beds.upstreamRoute("outcome/" + ID), "/api/v1/clinical/adt/encounters/" + ID + "/outcome");
 assert.equal(beds.upstreamRoute("consent/" + ID), "/api/v1/clinical/adt/encounters/" + ID + "/consent");
 assert.equal(beds.upstreamRoute("outcome-confirm/" + ID), "/api/v1/clinical/adt/outcomes/" + ID + "/confirm");
 assert.equal(beds.upstreamRoute("outcome-withdraw/" + ID), "/api/v1/clinical/adt/outcomes/" + ID + "/withdraw");
 const ui = read(root + "components/beds/AdtPanel.tsx");
 assert.ok(ui.includes('"census"') && ui.includes('"throughput/"') && ui.includes('"length-of-stay/"') && ui.includes('"outcome-confirm"'));
 assert.ok(ui.includes("en:{") && ui.includes("fr:{") && ui.includes('aria-live="polite"') && ui.includes('role="note"'));
 assert.ok(!/tenantId|facilityId|actorId/.test(ui), "no scope is sent from the browser");
 const board = read(root + "components/beds/BedBoard.tsx");
 assert.ok(board.includes("<CensusPanel") && board.includes("<DispositionPanel"));
});

test("the ward report and the hospital statistics count the same admissions: a bed given in error is none", () => {
 const java = f => read("services/clinical-core/src/main/java/org/medicuria/" + f), rule = "x.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR'";
 assert.ok(java("statistics/InpatientArea.java").includes(rule));
 assert.ok(java("facility/AdtWorkflowJdbc.java").split("public Map<String,Object> throughput(")[1].split("public Map<String,Object>")[0].includes(rule));
});
