// 28 December 2026, owner: Human Resources, the hospital director and the administrator edit the details of a staff file and delete a staff
// record made by mistake. A person with recorded work is never deleted (Exit), nothing is erased, nobody acts on their own record.
// Reads sources only (line ends normalised): no database, browser or running service.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {isAllowed} from "../apps/web/lib/hr/proxy-policy.ts";
const read=f=>fs.readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const U="123e4567-e89b-42d3-a456-426614174000";
const HR="services/hr-payroll-core/src/main/java/org/medicuria/hr/",WEB="apps/web/components/hr/people/";
const sql=read("services/hr-payroll-core/db/migration/V1570__m24_staff_record_removed.sql"),removal=read(HR+"StaffRemovalService.java");
const file=read(WEB+"StaffFile.tsx"),edit=read(WEB+"EditStaffDetails.tsx"),del=read(WEB+"RemoveStaffRecord.tsx");
const body=(src,from,to)=>{const a=src.indexOf(from);assert.ok(a>=0,from);const b=src.indexOf(to,a+from.length);return src.slice(a,b<0?undefined:b);};

test("edit: the three edit paths and the office entry of a licence are open to whoever keeps or approves staff files",()=>{
 const staff=read(HR+"StaffService.java"),profile=read(HR+"ProfileService.java"),keeper="if(!a.has(Perm.STAFF_MANAGE))a.require(Perm.STAFF_APPROVE);";
 for(const [src,name] of [[staff,"public Reply editDetails("],[staff,"public Reply setHireDate("],[profile,"public Reply saveStaffProfile("],[profile,"public Reply addStaffCredential("]])
  assert.ok(body(src,name,"\n }\n").includes(keeper),name);
 assert.match(body(profile,"public Reply addStaffCredential(","\n }\n"),/editor_must_be_independent/,"nobody enters a paper on their own file by the office route");
 assert.match(read(HR+"Api.java"),/@PostMapping\("\/staff\/\{id\}\/credentials"\)/);
});
test("edit: the contract names both rights on the four operations",()=>{
 const c=read("contracts/openapi/medicuria-m24-hr-v1.yaml");
 for(const op of ["staffCredentialAdd","staffDetails","staffHireDate","staffProfileSave"])assert.match(body(c,"operationId: "+op,"operationId: ").replace(/\s+/g," "),/`m24:staff_manage` or `m24:staff_approve`/,op);
 assert.match(c,/\/staff\/\{id\}\/credentials:/);
});
test("edit: one filled Edit details button in the head of the file opens the grouped form in front",()=>{
 assert.match(file,/const keeper=!own&&\(staffAdmin\|\|\(role==="director"&&p\.caps\.can\(M24\.staffApprove\)===true\)\);/);
 assert.match(file,/\{keeper&&<Btn kind="p" label=\{t\("Edit details","Modifier les informations"\)\} icon=\{Pencil\} onClick=\{\(\)=>setEditing\(true\)\}/);
 assert.match(file,/\{!keeper&&\(staffAdmin\|\|own\)&&<Btn kind="p"/,"the own file keeps My profile, and only one Edit button shows");
 assert.match(edit,/<InFrontDialog open=\{open\}/);
 for(const g of [`{t("Identity","Identité")}</legend>`,`{t("Contact","Contact")}</legend>`,`{t("Employment","Emploi")}</legend>`,`{t("Professional","Professionnel")}</legend>`])assert.ok(edit.includes(g),g);
 assert.match(edit,/<PhoneInput /);assert.match(edit,/<DateInput type="date"/);
 assert.match(edit,/className="button-primary b wide"/);
});
test("edit: only changed parts are sent, each with its own key, and a refusal stays inside the form",()=>{
 for(const p of ["`staff/${staff.id}/details`","`staff/${staff.id}/hire-date`","`staff/${staff.id}/profile`","`staff/${staff.id}/credentials`"])assert.ok(edit.includes(p),p);
 assert.match(edit,/const d=detailsBody\(b,values,version\.current\);\n  if\(d\)\{/);
 assert.match(edit,/version\.current=r\.data\.version/,"the next part is sent against the version the service answered");
 assert.match(edit,/className=\{styles\.err\} role="alert"/);assert.match(edit,/stale_version/);
 assert.doesNotMatch(edit,/p\.fail\(|\bfail\(/,"no refusal is thrown to a page banner behind the form");
 assert.match(edit,/The staff ID is given once and never changes/);
});
test("edit and delete: the browser proxy lets the new paths through, and nothing else new",()=>{
 assert.equal(isAllowed("GET",`staff/${U}/removal`),true);assert.equal(isAllowed("POST",`staff/${U}/removal`),true);
 assert.equal(isAllowed("POST",`staff-removals/${U}/decision`),true);assert.equal(isAllowed("POST",`staff/${U}/credentials`),true);
 assert.equal(isAllowed("GET",`staff-removals/${U}/decision`),false);assert.equal(isAllowed("DELETE",`staff/${U}`),false);assert.equal(isAllowed("POST",`staff/${U}/remove`),false);
});
test("delete: the service never erases a staff row; it marks it REMOVED with who, when and why",()=>{
 assert.doesNotMatch(removal,/DELETE\s+FROM/i);assert.doesNotMatch(sql,/DELETE\s+FROM\s+medicuria_hr\.staff\b/i);
 assert.match(sql,/removed_at/);assert.match(sql,/removed_by/);assert.match(sql,/removal_reason/);assert.match(sql,/staff_removed_whole/);
 assert.match(removal,/db\.audit\(a,cmd,"STAFF",staffId,"REMOVE"/);
 assert.match(removal,/private static void keeper\(Actor a\)\{if\(!a\.has\(Perm\.STAFF_MANAGE\)\)a\.require\(Perm\.STAFF_APPROVE\);\}/);
});
test("delete: recorded work refuses with 409 and its groups; no answer of the sign-in service refuses too",()=>{
 assert.match(removal,/staff_has_recorded_work/);
 assert.match(read(HR+"Platform.java"),/"staff_has_recorded_work"/);
 assert.match(removal,/if\(signIn==null\)return List\.of\("SIGN_IN_UNKNOWN"\);/);
 assert.match(removal,/catch\(Exception e\)\{return List\.of\("SIGN_IN_UNKNOWN"\);\}/);
 for(const g of ["EMPLOYMENT","OPEN_REQUEST","ACTED","ATTENDANCE","ROSTER","LEAVE","PAY","CONTRACT","DEPARTMENT_ROLE","RECORDS","STAFF_CARD"])assert.ok(sql.includes(`'${g}'`),g);
});
test("delete: the database repeats the rules (own record, recorded work, second person) and hides a removed row from every read",()=>{
 const guard=body(sql,"CREATE FUNCTION medicuria_hr.staff_removal_guard()","$t$;");
 assert.match(guard,/OLD\.user_ref=medicuria_hr\.session_actor\(\)/);assert.match(guard,/m24_decider_is_subject/);assert.match(guard,/staff_recorded_work/);assert.match(guard,/staff_removal_second_person_required/);
 assert.match(sql,/CREATE POLICY hr_removed_staff ON medicuria_hr\.staff AS RESTRICTIVE FOR SELECT TO medicuria_hr_runtime/);
 assert.match(sql,/removed_at IS NULL OR current_setting\('medicuria\.hr_removed',true\)='on'/);
 assert.doesNotMatch(body(sql,"CREATE FUNCTION medicuria_hr.staff_recorded_work","$f$;"),/SECURITY DEFINER/);
 const undo=read("services/hr-payroll-core/db/undo/U1570__m24_staff_record_removed.sql");
 assert.match(undo,/hr_removed_staff/);assert.match(undo,/REMOVED/);
});
test("delete: only the removal itself and the closing of its sign-in may see a removed row",()=>{
 const uses=[];
 for(const f of fs.readdirSync(new URL("../"+HR,import.meta.url)).filter(x=>x.endsWith(".java")))if(read(HR+f).includes("seeRemoved()"))uses.push(f);
 assert.deepEqual(uses.sort(),["AccessOrders.java","Db.java","StaffRemovalService.java"]);
});
test("delete: the never-used sign-in is closed by an order, and the sign-in service answers only the HR service about use",()=>{
 assert.match(removal,/"ACCESS_CLOSE"/);assert.match(sql,/staff_access_orders_change_or_close/);
 const c=read("services/staff-signin/src/main/java/org/medicuria/signin/SignInUseController.java");
 assert.match(c,/@GetMapping\("\/internal\/workforce\/sign-in-use"\)/);assert.match(c,/LeavingAccessController\.hrCaller\(secret, auth\)/);
 assert.match(c,/scope_denied/);assert.match(c,/"unavailable"/);
 assert.doesNotMatch(c,/INSERT|UPDATE |DELETE/,"it only reads");
 assert.match(read("services/staff-signin/src/main/java/org/medicuria/signin/StaffTokenGate.java"),/"\/internal\/workforce\/sign-in-use"/);
 assert.match(read("contracts/openapi/medicuria-staff-signin-leaving-v1.yaml"),/\/internal\/workforce\/sign-in-use:/);
});
test("delete: contract first, and the second person is a registered setting that is off by default",()=>{
 const c=read("contracts/openapi/medicuria-m24-staff-removal-v1.yaml");
 for(const x of ["/staff/{id}/removal:","/staff-removals/{id}/decision:","operationId: previewStaffRemoval","operationId: removeStaffRecord","operationId: decideStaffRemoval","staff_has_recorded_work"])assert.ok(c.includes(x),x);
 const s=JSON.parse(read("registers/facility-settings.d/hr-staff-removal.json"));
 assert.equal(s.length,1);assert.equal(s[0].key,"staff_removal_second_person_required");assert.equal(s[0].default,0);assert.equal(s[0].approval,"two-person");assert.ok(s[0].labelFr&&s[0].helpFr);
 assert.match(removal,/governedNo\("staff_removal_second_person_required"/);
 assert.match(read(HR+"FacilitySettings.java"),/StaffRemovalService\.SPECS/);
});
test("delete: an outlined danger button in the head, a form in front that names the person, asks the reason and offers Exit",()=>{
 assert.match(file,/\{keeper&&<RemoveStaffRecord staffId=\{s\.id\} name=\{name\} number=\{idOf\(s\)\} onExit=\{s\.status!=="TERMINATED"\?exit:undefined\} onChanged=\{reload\}\/>\}/);
 assert.match(del,/className=\{`button-secondary b \$\{styles\.dangerLine\}`\}/);assert.match(del,/<Trash2 aria-hidden="true"\/>/);
 assert.match(del,/t\("Delete staff record","Supprimer la fiche"\)/);
 assert.match(del,/Staff with recorded work are closed through Exit and their records are kept\./);
 assert.match(del,/Delete the record of \$\{name\} \(\$\{number\}\)\?/);
 assert.match(del,/t\("Start exit instead","Lancer plutôt le départ"\)/);
 assert.match(del,/<DwField required label=\{t\("Reason /);assert.match(del,/disabled=\{busy\|\|!!noReason\}/);
 assert.match(del,/router\.push\(HR_PATH\.staff\)/);
 const css=read(WEB+"people.module.css");
 assert.match(css,/\.root \.dangerLine\.dangerLine\{color:var\(--danger\);border-color:var\(--danger-border\);background:var\(--surface\)\}/);
 assert.doesNotMatch(body(css,".group{","@media (max-width:640px){.fields"),/box-shadow|gradient|#[0-9a-fA-F]{3,6}\b/,"flat, tokens only");
});
test("delete: no bulk delete, no quick row action and no Removed filter",()=>{
 for(const f of ["StaffRegister.tsx","Directory.tsx"].filter(x=>fs.existsSync(new URL("../"+WEB+x,import.meta.url)))){const src=read(WEB+f);assert.doesNotMatch(src,/RemoveStaffRecord|staff-removals|REMOVED/,f);}
 assert.doesNotMatch(read("apps/web/components/hr/Directory.tsx"),/RemoveStaffRecord|\/removal/);
});
test("every word of the two forms is in English and French",()=>{
 for(const [name,src] of [["edit",edit],["delete",del]]){
  const one=src.match(/\bt\((?:"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)\)/g)??[];
  assert.deepEqual(one,[],name+": t() with one language");
 }
 const i18n=read("apps/web/lib/hr/i18n.ts");
 for(const k of ["err.staff_has_recorded_work","err.editor_must_be_independent","err.invalid_credential"])assert.equal(i18n.split(`"${k}"`).length-1,2,k+" in both dictionaries");
});
test("delete: the same request sent again gets the stored first answer, although the removed record is hidden by then",()=>{
 // Before the command, the only reading of the record is for the sign-in question. It must not refuse a record it cannot see: the command answers,
 // with the stored reply for a repeated key and with not_found (under the row lock) for a new one.
 const ask=removal.slice(removal.indexOf("private List<String> signInGroups("),removal.indexOf("private List<String> work("));
 assert.doesNotMatch(ask,/not_found/);assert.match(ask,/if\(found\.isEmpty\(\)\)return List\.of\(\);/);
 const remove=removal.slice(removal.indexOf("public Reply remove("),removal.indexOf("public Reply decide("));
 assert.ok(remove.indexOf("signInGroups(a,staffId)")<remove.indexOf("db.command(a,cmd,"));assert.match(remove,/db\.command\(a,cmd,[^\n]*\n\s*Map<String,Object> s=lock\(a,staffId\);/);
 assert.match(removal,/private Map<String,Object> lock\([^\n]*\n[^\n]*\n\s*if\(r\.isEmpty\(\)\)throw new Violation\("not_found"\);/);
 const pg=read(HR.replace("src/main","src/test")+"StaffRemovalPgIntegrationTest.java");
 assert.match(pg,/removal\.remove\(officer,key,s,r\);\n\s*assertEquals\(200,removal\.remove\(officer,key,s,r\)\.status\(\)\);/);
});
