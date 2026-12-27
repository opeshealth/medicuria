// 27 December 2026 (walk of the demo at 00:30 in Douala): the server wrote "Saturday 26 Dec" and the browser "Sunday 27 Dec" on the same page (React
// error 418), because the server keeps no profile and a date written there followed its own clock. Both sides now get the hospital's clock first.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
process.env.TZ="UTC"; // the clock of the web server
const profile=await import("../apps/web/lib/facility-profile.ts"),{NEUTRAL_PROFILE}=await import("../apps/web/lib/facility-configuration/facility-settings.ts");
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
const AT=Date.parse("2026-12-26T23:30:00Z"); // 00:30 on 27 December in Douala

test("a page made between midnight and one o'clock in Douala carries the new day",t=>{
 t.mock.timers.enable({apis:["Date"],now:AT});
 assert.equal(profile.facilityToday(),"2026-12-26","without the seed: the server's own day");
 profile.seedFacilityClock({...NEUTRAL_PROFILE,timeZone:"Africa/Douala"});
 assert.equal(profile.facilityToday(),"2026-12-27");assert.equal(profile.facilityZone(),"Africa/Douala");
 assert.equal(profile.facilityClock(AT),"00:30");assert.match(profile.showTime(AT),/^27\/12\/2026 00:30$/);assert.match(profile.showDate(AT,"en"),/^27 December 2026/);
 // A page whose profile could not be read keeps the hospital's clock already known.
 profile.seedFacilityClock(null);assert.equal(profile.facilityToday(),"2026-12-27");
 // The profile read in the browser wins.
 profile.adoptFacilityProfile({...NEUTRAL_PROFILE,timeZone:"Asia/Tokyo"});assert.equal(profile.facilityZone(),"Asia/Tokyo");
});
test("the clock is given while the page is drawn, before the screens inside it",()=>{
 const seed=read("components/app-shell/FacilitySeedProvider.tsx");
 assert.match(seed,/\n seedFacilityClock\(profile\);/);assert.ok(seed.indexOf("seedFacilityClock(profile);")<seed.indexOf("return <FacilitySeed.Provider"));
});
test("stock movements, stock requests and the staff card carry the hospital's day, not the UTC day",()=>{
 // A moment cut at ten characters is the UTC day; it may only stand behind the hospital's own day, until its time zone is read.
 for(const f of ["components/stock-office/Stock360.tsx","components/stores/StockRequestQueue.tsx","components/profile/StaffIdCard.tsx","app/verify/staff-card/page.tsx"])
  for(const line of read(f).split("\n").filter(l=>/\.slice\(0,\s?10\)/.test(l)))assert.match(line,/facilityDayOf\([^)]*\)\?\?/,f+": "+line.trim().slice(0,120));
 assert.match(read("app/verify/staff-card/page.tsx"),/<IssuedDay at=\{a\.issuedAt\}\/>/);
 for(const f of ["components/stock-office/Stock360.tsx","components/stores/StockRequestQueue.tsx","components/profile/StaffIdCard.tsx","app/verify/staff-card/IssuedDay.tsx"])assert.match(read(f),/useFacilityProfile\(\)/,f+" is drawn again when the time zone arrives");
});
test("no screen takes the day or the hour from the device or from UTC",()=>{
 for(const f of ["components/dashboards/doctor/drawn/PatientActions.tsx","components/registry/RegistrationForm.tsx","components/analytics/sheets.ts","components/record-detail/MedicineDetail.tsx","components/dashboards/doctor/drawn/DoctorWorkday.tsx","components/dashboards/doctor/drawn/DoctorTeam.tsx"])
  assert.doesNotMatch(read(f),/new Date\(\)\.toLocaleDateString|new Date\(\)\.toISOString\(\)\.slice\(0,10\)|now\.getFullYear/,f);
 assert.match(read("components/app-shell/RoleDashboard.tsx"),/toLocaleDateString\([^)]*\{timeZone,/);
});
