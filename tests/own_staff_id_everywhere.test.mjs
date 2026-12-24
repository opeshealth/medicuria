import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

// Owner decision, 22 December 2026: people sign in with staff ID and PIN, and everybody finds their staff ID in their profile.
const read=p=>readFileSync(p,"utf8");
test("a profile whose staff file is not linked still shows the person's own staff ID, for doctors too",()=>{
 assert.match(read("apps/web/components/profile/MyProfile.tsx"),/!data\.linked&&<><OwnStaffId lang=\{lang\}\/><LinkRequest/);
 assert.match(read("apps/web/components/dashboards/doctor/drawn/DoctorProfile.tsx"),/if\(!emp\)return [^\n]*<OwnStaffId lang=\{L\}\/>/);
 const own=read("apps/web/components/profile/OwnStaffId.tsx");
 assert.match(own,/fetch\("\/api\/operations\/auth\/sign-ins"/,"asked without naming a person");
 assert.match(read("apps/web/app/api/operations/auth/sign-ins/route.ts"),/json\(\{staffId:parseOwnStaffId\(answer\),items\},200\)/);
});
test("a doctor whose staff file is not linked can ask for the link, with the form everybody has",()=>{
 const my=read("apps/web/components/profile/MyProfile.tsx"),doctor=read("apps/web/components/dashboards/doctor/drawn/DoctorProfile.tsx");
 assert.match(my,/export function LinkRequest\(/);
 assert.match(doctor,/import \{ContactsForm,LinkRequest,type LinkState\} from "[./]*profile\/MyProfile"/);
 assert.match(doctor,/if\(!emp\)return [^\n]*<LinkRequest lang=\{L\} request=\{data\?\.linkRequest\?\?null\} onDone=\{reload\}\/>/);
});
test("HR and the director read the sign-in staff ID in the list, its print and export, and the staff file",()=>{
 const list=read("apps/web/components/hr/people/StaffRegister.tsx"),file=read("apps/web/components/hr/people/StaffFile.tsx");
 assert.match(list,/sub=\{idOf\(r\)\}/);assert.equal((list.match(/idOf\(x\)/g)||[]).length,2);
 assert.match(file,/<h1>\{name\}<\/h1><p><b>\{t\("Staff ID","Matricule"\)\} \{idOf\(s\)\}<\/b>/);assert.match(file,/t\("Staff ID","Matricule"\),idOf\(s\)/);
 assert.match(read("apps/web/lib/hr/people/source.ts"),/idOf=[^\n]*x\.staffId\?\?x\.staffNumber/);
});
test("the HR service links approved accounts by staff ID, and the set-up script keeps nothing without --apply",()=>{
 const sh=read("deploy/live/link-staff-accounts.sh");
 assert.match(sh,/^END=ROLLBACK$/m);assert.match(sh,/--apply\) END=COMMIT/);
 assert.match(sh,/f\.staff_id=a\.staff_id/);assert.doesNotMatch(sh,/given_name|family_name/,"never by name");
 assert.match(sh,/s\.user_ref IS NULL AND s\.status<>'TERMINATED'/);
});
