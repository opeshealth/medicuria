/**
 * My profile: staff ID, PIN change, schedule, leave and pay of the person alone. Requests about them go to someone else.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

test("my profile shows the staff ID the person signs in with, and the old number only when it differs",()=>{
 const ui=read("apps/web/components/profile/profile-ui.tsx"),mine=read("apps/web/components/profile/MyProfile.tsx");
 assert.match(ui,/export type Employment=\{staffId\?:string\|null;/);
 assert.match(ui,/oldNumber:"Previous staff number"/);assert.match(ui,/oldNumber:"Ancien matricule"/);
 assert.match(mine,/\[t\.staffNumber,employment\.staffId\?\?employment\.staffNumber\]/);
 assert.match(mine,/employment\.staffId&&employment\.staffNumber!==employment\.staffId/);
});
test("my profile offers changing the PIN on the staff sign-in pages, with an icon, in both languages",()=>{
 const ui=read("apps/web/components/profile/profile-ui.tsx"),mine=read("apps/web/components/profile/MyProfile.tsx");
 assert.match(mine,/href="\/staff-signin\/change-pin"/);
 assert.match(mine,/<KeyRound aria-hidden="true"\/>/);
 assert.match(ui,/changePin:"Change my PIN"/);assert.match(ui,/changePin:"Changer mon PIN"/);
});
test("my profile has the drawing's eleven parts, job-neutral, and no part that only says it is missing",()=>{
 const mine=read("apps/web/components/profile/MyProfile.tsx"),ui=read("apps/web/components/profile/profile-ui.tsx");
 for(const key of ["overview","card","schedule","leave","pay","licence","privileges","signature","activity","preferences","security"])
  assert.match(mine,new RegExp(`panel\\("${key}",`),key);
 assert.match(mine,/<TabList tabs=\{tabs\}/);
 const parts=read("apps/web/components/profile/MyAccountParts.tsx"),week=read("apps/web/components/profile/MySchedule.tsx"),pay=read("apps/web/components/profile/MyPay.tsx");
 assert.doesNotMatch(mine+ui+parts+week+pay,/not available yet|encore disponible/i);
 // A part with nothing behind it for this job has no tab.
 assert.match(mine,/TAB_ORDER\.filter\(key=>!hidden\(key\)\)/);
 for(const own of ['"/api/clinical/my-capabilities"','OWN_ACTIVITY_URL','"/api/operations/auth/sign-ins"'])assert.ok(parts.includes(own),own);
 assert.match(parts,/filter\(c=>CAP_WORDS\[c\]\)/,"no permission code is shown");
 // Preferences reuse the existing screen instead of a second form.
 assert.match(mine,/import\("\.\.\/\.\.\/app\/workforce\/clinical\/StaffPreferences"\)/);
 // No job-specific words: the page is shared by every job.
 assert.doesNotMatch(mine,/Doctor|Médecin|DOCTOR/);
});
test("own leave and pay are read-only here: requests go to someone else",()=>{
 const leave=read("apps/web/components/profile/MyLeaveRecord.tsx"),pay=read("apps/web/components/profile/MyPay.tsx");
 assert.match(leave,/call<Own>\("GET","me\/leave"/);
 assert.match(leave,/import \{MyLeave\} from "\.\.\/hr\/MyLeave"/);
 assert.doesNotMatch(leave+pay,/decision"|\/decision/);
 assert.match(pay,/shownAmount\(c\.baseAmount,lang,visible\)/);
 assert.match(pay,/useState\(false\)/);
});
test("the schedule and staff card read only the person's own record",()=>{
 const week=read("apps/web/components/profile/MySchedule.tsx"),card=read("apps/web/components/profile/StaffIdCard.tsx");
 assert.match(week,/call<Workday>\("GET","me\/workday",\{query:\{date\}/);
 assert.doesNotMatch(week+card,/"staff\/"/);
 assert.match(card,/useHospitalName\(lang\)/);assert.match(card,/hospitalName\?\?t\.noHospital/);
 assert.doesNotMatch(card,/Padre Pio/);
});
