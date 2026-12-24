// 23 December 2026: a day or a time on a staff screen comes from the hospital's clock, whatever clock the computer has.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const ts=createRequire(import.meta.url)("typescript");
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
/** The time functions of the kit, run with a given hospital zone: the file itself draws React controls. */
function kit(zone){
 const s=read("components/dashboards/kit/SafetyControls.tsx"),from=s.indexOf("export const DEFAULT_FACILITY_TIMEZONE"),to=s.indexOf("export function formatFacilityDateTime");
 assert.ok(from>0&&to>from);
 const js=ts.transpileModule(s.slice(from,to),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};new Function("exports","facilityZone",js)(exports,()=>zone);return exports;
}
test("a time typed on a screen is read in the hospital's zone on every computer clock",t=>{
 const before=process.env.TZ;t.after(()=>{if(before===undefined)delete process.env.TZ;else process.env.TZ=before;});
 for(const tz of ["UTC","Africa/Douala","America/New_York","Asia/Tokyo"]){
  process.env.TZ=tz;
  const k=kit("Africa/Douala");
  assert.equal(k.facilityInputToIso("2026-12-24T00:30"),"2026-12-23T23:30:00Z",tz);
  assert.equal(k.facilityInputToIso("2026-12-24T00:30:05.120"),"2026-12-23T23:30:05.120Z",tz+": parts of a second are kept");
  assert.equal(k.facilityInputToIso("2026-12-23T23:30:00Z"),"2026-12-23T23:30:00Z",tz+": an instant stays as it is");
  assert.equal(k.isoToFacilityInput("2026-12-23T23:30:00Z"),"2026-12-24T00:30",tz);
  assert.equal(k.getFacilityZoneLabel(),"UTC+01:00",tz);
 }
});
test("no office screen starts from the UTC day or reads a typed time on the computer's clock",()=>{
 const DAY=["hr/Attendance.tsx","hr/Directory.tsx","hr/Employment.tsx","hr/HrPrint.tsx","hr/pay/Runs.tsx","hr/pay/Deductions.tsx","hr/pay/data.ts","hr/people/DepartmentRole.tsx","hr/people/Frame.tsx","hr/people/HireDates.tsx",
  "hr/people/forms.ts","hr/people/Home.tsx","nutrition/Production.tsx","profile/profile-ui.tsx","analytics/Analytics.tsx","analytics/Reports.tsx","scheduling/SchedulingWorkbench.tsx"];
 for(const f of DAY){const s=read("components/"+f);assert.ok(!/new Date\(\)\.to(ISOString|LocaleDateString)\(/.test(s)&&s.includes("facilityToday"),f);}
 // The pay registers take the present month from hr/pay/data.ts.
 const pay=read("components/hr/pay/RegisterLive.tsx");assert.ok(!/new Date\(\)\.to(ISOString|LocaleDateString)\(/.test(pay)&&pay.includes("monthFromToday"));
 const TIME=["audit/AuditWorkbench.tsx","content/Packages.tsx","content/Terminology.tsx","hr/Attendance.tsx","hr/pay/Payments.tsx","identity-and-access/GrantAdminWorkbench.tsx","identity-and-access/ScreensWorkbench.tsx","nutrition/Orders.tsx",
  "nutrition/Production.tsx","privacy/GovernancePanels.tsx","privacy/PrivacyWorkbench.tsx","programmes/CareWorkspace.tsx","programmes/SurveillanceWorkspace.tsx","programmes/ExchangeWorkspace.tsx","reliability/Recovery.tsx","reliability/Telemetry.tsx",
  "scheduling/SchedulingWorkbench.tsx","transport/TransportActionsPanel.tsx","devices-and-gateways/M36Workbench.tsx","maintenance/AssetDetailScreens.tsx","notifications/NotificationWorkbench.tsx","referrals/ReferralWorkbench.tsx","signing/PractitionerRegistry.tsx"];
 for(const f of TIME)assert.ok(read("components/"+f).includes("new Date(facilityInputToIso("),f);
});
test("a shift that starts after midnight belongs to the hospital's day",()=>{
 assert.ok(read("lib/hr/people/source.ts").includes("date:dayAt(x.startsAt)"));
 assert.ok(read("components/hr/people/StaffFile.tsx").includes("fmtDate(dayOf(x.startsAt),lang)"));
});
test("the day on a home page is written with the zone of the hospital profile, so the server and the browser write the same day",()=>{
 for(const f of ["drawn-support/AreaHome.tsx","identity-and-access/admin-it/Pages.tsx","programmes/drawn/Pages.tsx"]){
  const today=read("components/"+f).match(/showDate\(new Date\(\)[^\n]*?\)\}/g)??[];
  assert.ok(today.length>0&&today.every(x=>/(timeZone\?\?null|zone)\)\}$/.test(x)),f+": "+today);
 }
});
