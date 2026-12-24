/**
 * The patient pages show times in the hospital's time zone from the settings, never in the browser's.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const t=await import(pathToFileURL(path.join(root,"apps/web/lib/patient-portal/portal-time.mjs")).href);

test("M18 shows times in the facility zone from settings, never the browser's or a fixed zone",()=>{
 assert.equal(t.portalZone({configured:true,timeZone:"Africa/Douala"}),"Africa/Douala");
 assert.equal(t.portalZone({configured:false,timeZone:null}),null);
 assert.equal(t.portalZone({configured:true,timeZone:"Not/AZone"}),null);
 assert.equal(t.portalZone(null),null);
 const at="2026-12-04T23:30:00Z";
 const douala=t.portalTime(at,"en","Africa/Douala");
 assert.match(douala,/5 Dec 2026/);assert.match(douala,/00:30/);assert.match(douala,/Africa\/Douala$/);
 const fr=t.portalTime(at,"fr","Africa/Douala");assert.match(fr,/5 déc\.? 2026/);assert.match(fr,/00:30/);
 const utc=t.portalTime(at,"en",null);assert.match(utc,/4 Dec 2026/);assert.match(utc,/23:30 UTC$/,"no zone set: UTC, said out loud");
 assert.equal(t.portalTime(null,"en","UTC"),"—");assert.equal(t.portalTime("nonsense","en","UTC"),"—");
 assert.equal(t.wallToInstant("2026-12-05T08:00","Africa/Douala").toISOString(),"2026-12-05T07:00:00.000Z");
 assert.equal(t.wallToInstant("2026-03-08T12:00","America/New_York").toISOString(),"2026-03-08T16:00:00.000Z","after the DST change");
 assert.equal(t.wallToInstant("2026-12-05T08:00",null).toISOString(),"2026-12-05T08:00:00.000Z");
 assert.equal(t.wallToInstant("05/12/2026 08:00","UTC"),null);
});
test("the portal screens and BFF use the facility zone route, not toLocaleString or a hard-coded zone",()=>{
 const ui=readFileSync(path.join(root,"apps/web/components/patient-portal/PatientPortal.tsx"),"utf8");
 assert.ok(!/toLocaleString\(/.test(ui),"no browser-zone formatting");
 assert.ok(!/timeZone:"UTC"/.test(ui),"no fixed zone");
 assert.match(ui,/useLoad<unknown>\("time-zone"/);
 assert.match(readFileSync(path.join(root,"apps/web/lib/patient-portal/patient-policy.ts"),"utf8"),/\^time-zone\$/);
 const api=readFileSync(path.join(root,"services/portal-core/src/main/java/org/medicuria/portal/PortalTimeZoneApi.java"),"utf8");
 assert.match(api,/@GetMapping\("\/me\/time-zone"\)/);
});
