// 27 December 2026: rules of human resources that were fixed in the code are hospital settings, with the earlier rule as the default.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {leaveNotice} from "../apps/web/lib/hr/leave-notice.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const java="services/hr-payroll-core/src/main/java/org/medicuria/hr/",db="services/hr-payroll-core/db/";
const V=read(db+"migration/V1563__m24_second_person_is_a_setting.sql"),V65=read(db+"migration/V1565__m24_second_person_groups.sql"),registry=[...JSON.parse(read("registers/facility-settings.d/hr-second-person.json")),...JSON.parse(read("registers/facility-settings.d/hr-limits.json"))];

test("the register, the service and the database name the same settings with the same defaults",()=>{
 const code=read(java+"HrLimits.java"),found={};
 for(const [,key] of code.matchAll(/second\("([a-z_]+)"/g))found[key]=[1,0,1];
 for(const [,key,...n] of code.matchAll(/number\("([a-z_]+)",.*?",(\d+),(\d+),(\d+)\)/g))found[key]=n.map(Number);
 assert.equal(Object.keys(found).length,17);
 assert.deepEqual(Object.fromEntries(registry.map(s=>[s.key,[s.default,s.min,s.max]])),found);
 for(const key of Object.keys(found).filter(k=>k.endsWith("_second_person_required")))assert.ok((V+V65).includes(`'${key}'`),key);
});
test("the database refuses a decision about oneself whatever the setting, and the leaving keeps its own rule",()=>{
 assert.equal(V.match(/NEW\.decided_by IS NOT NULL AND medicuria_hr\.leaving_is_own|IS NOT NULL AND medicuria_hr\.leaving_is_own/g).length,2);
 assert.match(V,/single_person_allowed AND kind<>'TERMINATE'/);assert.match(V,/<>'TERMINATE'\) THEN RAISE/);
 assert.doesNotMatch(V,/ALTER TABLE medicuria_hr\.(?:account_link_requests|roster_shifts|payroll_runs|leave_requests)/,"account links, overtime, pay and leave are untouched");
});
test("one person alone needs a linked account on both files, in the service and the database; a change of the rule needs a second person",()=>{
 assert.equal(V.match(/NOT medicuria_hr\.one_person_may_decide\(NEW\.staff_id\)/g).length,2);
 for(const f of ["StaffService.java","ProfileService.java"])assert.match(read(java+f),/HrLimits\.alone\(db,/,f);
 assert.match(read(java+"HrLimits.java"),/SettingSpec second\(.*governedYes\(/);
 for(const s of registry.filter(x=>x.key.endsWith("_second_person_required"))){assert.equal(s.approval,"two-person",s.key);assert.match(s.helpEn,/Risk:/);assert.match(s.helpFr,/Risque/);}
 for(const f of ["apps/web/lib/hr/i18n.ts","apps/web/components/hr/pay/kit.tsx","apps/workforce-mobile/src/drawn/wire/office/base.ts"])assert.match(read(f),/second_person_no_account/,f);
});
test("an undo that cannot run changes nothing, counts the rows and says what to do",()=>{
 for(const f of ["U1562__m24_visitor_pass_hours_is_a_setting","U1563__m24_second_person_is_a_setting","U1564__m24_shift_and_roster_length_are_settings","U1565__m24_second_person_groups"]){
  const u=read(db+"undo/"+f+".sql"),stop=u.indexOf("RAISE EXCEPTION 'U15");
  assert.ok(stop>0&&stop<u.search(/^(?:ALTER|DROP|UPDATE|CREATE)/m),f+": checks first");assert.match(u,/stopped and changed nothing: .*%/);assert.match(u,/USING HINT='Leave V15\d\d in place/);}
});
test("the undo puts back the exact earlier functions and checks",()=>{
 const U=read(db+"undo/U1563__m24_second_person_is_a_setting.sql"),body=(sql,name)=>sql.slice(sql.indexOf(`FUNCTION medicuria_hr.${name}()`)).split("END $t$;")[0];
 assert.equal(body(U,"bind_maker_checker"),body(read(db+"migration/V002__m24_db_bound_maker_checker.sql"),"bind_maker_checker"));
 assert.equal(body(U,"leaving_guard_change"),body(read(db+"migration/V1560__m24_own_requests_leave_move_overtime_badge.sql"),"leaving_guard_change"));
});
test("three groups: every table is stamped, checked and undone; what is one's own always needs somebody else",()=>{
 const U=read(db+"undo/U1565__m24_second_person_groups.sql"),V66=read(db+"migration/V1566__m24_leaving_needs_linked_files.sql"),U66=read(db+"undo/U1566__m24_leaving_needs_linked_files.sql");
 const tables=[...V65.matchAll(/^ALTER TABLE medicuria_hr\.([a-z_]+) ADD COLUMN single_person_allowed/gm)].map(x=>x[1]);
 assert.equal(tables.length,11);
 for(const x of tables){
  assert.match(V65,new RegExp(`CREATE TRIGGER ${x}_03_one_person BEFORE INSERT OR UPDATE ON medicuria_hr\\.${x}\\n.*one_person_rule\\('(?:people|roster|pay)_second_person_required'`),x);
  assert.match(U,new RegExp(`DROP TRIGGER ${x}_03_one_person`),x);assert.match(U,new RegExp(`medicuria_hr\\.${x} DROP COLUMN single_person_allowed`),x);
  assert.ok(V65.split("FUNCTION medicuria_hr.alone_refused")[1].includes(`'${x}'`),x+" is known to alone_refused");
 }
 for(const never of ["payroll_runs","leave_requests","account_link_requests","roster_shifts","pay_adjustments","staff_advances","final_settlements","pay_rule_sets"])assert.ok(!tables.includes(never),never);
 const body=(sql,name)=>sql.slice(sql.indexOf(`FUNCTION medicuria_hr.${name}()`)).split("END $t$;")[0];
 assert.equal(body(U,"bind_maker_checker"),body(V,"bind_maker_checker"));assert.equal(body(U66,"leaving_guard_change"),body(V,"leaving_guard_change"));
 assert.equal(body(U,"guard_roster_lead"),body(read(db+"migration/V1538__m24_department_leads_and_roster_approval.sql"),"guard_roster_lead"));
 assert.match(V66,/COALESCE\(needs,'1'\)='0' AND medicuria_hr\.one_person_may_decide\(NEW\.staff_id\)/);
 for(const [f,key,start] of [["hr-staff-leaving","leaving_second_person_required",1],["hr-department-head","department_head_two_person",0]]){
  const s=JSON.parse(read(`registers/facility-settings.d/${f}.json`)).find(x=>x.key===key);assert.equal(s.approval,"two-person");assert.equal(s.default,start);}
 const calls=["StaffService","PayCatalogService","PayRegisters","PayrollService","TimeService"].map(f=>read(java+f+".java")).join("");
 assert.equal(calls.match(/HrLimits\.alone\(db,a,/g).length,9);
});
test("switching off the check of declarations needs a second person, in the service and the database",()=>{
 const V67=read(db+"migration/V1567__m24_switching_a_check_off_needs_two.sql"),s=JSON.parse(read("registers/facility-settings.d/payroll-printouts.json")).find(x=>x.key==="declaration_filing_two_person");
 assert.equal(s.approval,"two-person");assert.equal(s.default,0);
 assert.match(read(java+"FacilitySettings.java"),/OFF_NEEDS_TWO="declaration_filing_two_person"/);
 assert.match(V67,/p\.base_version=base AND p\.decided_by=NEW\.updated_by/);
 assert.match(read(db+"undo/U1567__m24_switching_a_check_off_needs_two.sql"),/DROP TRIGGER facility_settings_off_needs_two/);
});
test("who asks for leave reads the hospital's notice; without one nothing is said",()=>{
 assert.match(leaveNotice(15,false),/15 days of notice/);assert.match(leaveNotice(1,true),/1 jour avant/);
 for(const none of [0,undefined,null])assert.equal(leaveNotice(none,false),null);
 for(const p of ["hr/MyLeave.tsx","dashboards/doctor/drawn/ProfileTabs.tsx","hr/people/forms.ts"])assert.match(read("apps/web/components/"+p),/leaveNotice\(/);
});
test("a pay setting that no calculation reads says so on the control panel",()=>{
 const all=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));
 for(const key of ["pay_day_of_month","payroll_cutoff_day","thirteenth_month_enabled","pay_hours_per_month","pay_currency"]){
  const s=all.find(x=>x.key===key);assert.match(s.helpEn,/not used? .*yet|not used yet/i);assert.match(s.helpFr,/pas (?:\S+ )?encore/i);assert.match(s.labelEn,/not in use yet/);}
});
