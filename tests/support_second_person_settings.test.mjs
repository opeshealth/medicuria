// Transport, equipment and the kitchen: every step that asks for a second person, and every departure of a vehicle, follows a hospital setting that the
// service, the database and the screens read alike (27 December 2026). Static checks; the PostgreSQL tests of the services prove the behaviour.
import assert from "node:assert/strict";
import test from "node:test";
import {existsSync,readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const OPS="services/operations-core/",NUT="services/nutrition-core/",J=OPS+"src/main/java/org/medicuria/operations/",K=NUT+"src/main/java/org/medicuria/nutrition/";
const own=JSON.parse(read("registers/facility-settings.d/support-second-person.json")),drawn=JSON.parse(read("registers/facility-settings.d/drawn-registers-17.json"));
const entry=k=>[...own,...drawn].find(s=>s.key===k),keys=read(J+"FacilitySettings.java"),kitchen=read(K+"FacilitySettings.java");
const sql=n=>read(OPS+"db/migration/"+n+".sql");

test("each rule ships two people, says its risk in both languages, and is loosened only with a reason and a second person",()=>{
 const two=keys.slice(keys.indexOf("TWO_PERSON_KEYS=Set.of("),keys.indexOf("static boolean twoPerson("));
 for(const [module,key] of [["M23","maintenance_plan_needs_second_person"],["M23","planned_work_needs_second_person"],["M23","safety_hold_needs_second_person"],
   ["M23","repair_check_needs_second_person"],["M25","trip_cost_needs_second_person"]]){
  const s=entry(key);assert.deepEqual([s?.module,s?.default,s?.approval],[module,1,"two-person"],key);assert.ok(s.helpEn&&s.helpFr,key);
  assert.ok(two.includes('"'+module+"/"+key+'"'),key);assert.match(keys.slice(keys.indexOf('"'+key+'"')),/^[^;]*?",1,0,1\)/,key);
 }
 // Off on purpose: with one dispatcher an escalated delay could never be closed. Both doors follow it.
 assert.deepEqual([entry("escalated_delay_second_person")?.default,entry("escalated_delay_second_person")?.approval],[0,"two-person"]);
 for(const key of ["tray_acknowledgement_people","incident_resolution_people","substitution_people","cooked_meal_release_people"]){
  const s=entry(key);assert.deepEqual([s?.module,s?.default,s?.approval],["M26",2,"two-person"],key);
  assert.ok(kitchen.includes('SettingSpec.guarded("'+key+'"'),key);
 }
 // One rule in both doors: only an escalation follows it; a delay nobody escalated follows the general rule of the registers.
 assert.match(read(J+"TransportService.java"),/own&&!\("ESCALATION"\.equals\(/);assert.match(sql("V1701__m25_trip_delay_by_one_person_is_a_setting"),/CASE WHEN k='ESCALATION'\s+THEN/);
 assert.match(entry("escalated_delay_second_person").helpEn,/not escalated follows/);assert.match(entry("escalated_delay_second_person").helpFr,/pas été escaladé suit/);
 assert.match(kitchen,/s\.twoPerson\(\)&&s\.fallback\(\)==null\?db\.settingSeed/,"a guarded setting keeps its shipped value until somebody changes it");
});

test("PostgreSQL stamps the rule from the setting, checks it, and every migration has its way back",()=>{
 const names=["V1700__m25_vehicle_rules_at_every_departure","V1701__m25_trip_delay_by_one_person_is_a_setting","V1702__m23_maintenance_decisions_by_one_person_are_settings",
  "V1703__m23_settings_changed_by_two_people","V1704__m23_m25_hold_repair_and_trip_cost_by_one_person_are_settings"];
 for(const n of names){assert.ok(existsSync(new URL("../"+OPS+"db/undo/"+n.replace("V","U")+".sql",import.meta.url)),n);assert.match(sql(n),/SET LOCAL lock_timeout/);}
 for(const [n,key] of [[1,"escalated_delay_second_person',0)<>1"],[2,"maintenance_plan_needs_second_person',1)"],[2,"planned_work_needs_second_person',1)"],
  [4,"safety_hold_needs_second_person',1)"],[4,"repair_check_needs_second_person',1)"],[4,"trip_cost_needs_second_person',1)"]])assert.ok(sql(names[n]).includes(key),key);
 const v017=read(NUT+"db/migration/V017__m26_second_person_is_a_setting.sql"),u017=read(NUT+"db/undo/U017__m26_second_person_is_a_setting.sql");
 for(const key of ["tray_acknowledgement_people","incident_resolution_people","substitution_people","cooked_meal_release_people"])assert.ok(v017.includes("NEW.facility_id,'"+key+"')"),key);
 assert.match(u017,/acknowledged_at < %L::timestamptz/,"a tray one person confirmed can still come back after the undo");
 assert.match(read(OPS+"db/undo/U1702__m23_maintenance_decisions_by_one_person_are_settings.sql"),/decision='APPROVED' AND decided_by=proposed_by/);
});

test("the audit says when one person did both steps",()=>{
 const m=read(J+"MaintenanceService.java");
 for(const a of ["PM_POLICY_DECIDED","PM_PLAN_DECIDED","PM_OCCURRENCE_COMPLETED","PM_HOLD_RELEASED"])assert.ok(m.includes('"'+a+'_WITHOUT_SECOND_PERSON"'),a);
 assert.ok(read(J+"MaintenanceGuards.java").includes('"REPAIR_VERIFIED_WITHOUT_SECOND_PERSON"'));
 assert.ok(read(J+"TransportFleetService.java").includes('"TRIP_COST_WITHOUT_SECOND_PERSON"'));
 assert.ok(read(J+"TransportService.java").includes('"EXCEPTION_WITHOUT_SECOND_PERSON"'));
});

test("every way to send a vehicle asks one check, and the way out of an emergency has words on the web and the phone",()=>{
 assert.match(read(J+"TransportRegisterService.java"),/TransportVehicleDeparture\.ask\(/);
 assert.match(read(J+"OperationsDomainEffects.java"),/TransportVehicleDeparture\.ofTrip\(/);
 const web=read("apps/web/components/drawn-support/register/text.ts"),screen=read("apps/web/lib/operations/refusals.mjs"),phone=read("apps/workforce-mobile/src/stores/codes.ts");
 for(const code of ["vehicle_out_of_service","vehicle_fault_open","vehicle_check_required"])for(const [name,words] of [["register",web],["trip screen",screen],["phone",phone]]){
  assert.ok(words.includes(code),name+" "+code);assert.ok(words.includes(code+"_reason")||words.includes("_reason"),name+" "+code+"_reason");}
});

test("one vehicle has one open trip: every door asks, the database holds it, and the board shows the trips of the pages",()=>{
 const sql=read("services/operations-core/db/migration/V1994__m25_one_vehicle_one_open_trip.sql");
 assert.match(sql,/BEFORE INSERT ON medicuria_operations\.transport_register_cases/);assert.match(sql,/BEFORE INSERT ON medicuria_operations\.transport_assignments/);
 assert.match(read(J+"TransportRegisterService.java"),/if\(leaves\)TransportVehicleDeparture\.free\(/);assert.match(read(J+"OperationsDomainEffects.java"),/TransportVehicleDeparture\.free\(/);
 assert.match(read(J+"OperationsErrors.java"),/"m25_vehicle_on_trip","vehicle_on_trip"/);
 for(const f of ["apps/web/components/drawn-support/register/text.ts","apps/web/lib/operations/refusals.mjs","apps/workforce-mobile/src/stores/codes.ts"])assert.match(read(f),/vehicle_on_trip:/,f);
 const board=read("apps/web/components/transport/TransportBoardPanel.tsx");assert.match(board,/data\?\.registerTrips\?\?\[\]/);assert.match(board,/"ARRIVED"/);
});

test("the maintenance calendar looks as far ahead as the hospital plans, on the web and on the phone",()=>{
 assert.match(read("apps/web/components/maintenance/MaintenancePanel.tsx"),/useMaintenanceChoice\("planner_horizon_days"\)/);
 const phone=read("apps/workforce-mobile/src/drawn/wire/supply/maintenance.ts");
 assert.equal(phone.split("await planAhead(").length-1,2);assert.doesNotMatch(phone,/next six months/);
});

test("no page says that every change of a setting needs a second person",()=>{
 for(const f of ["apps/web/lib/identity-and-access/admin-it/text.ts","apps/web/lib/programmes/drawn/words.ts","apps/web/components/drawn-work/words13.ts","apps/web/components/drawn-work/words14.ts"])
  assert.doesNotMatch(read(f),/a change needs a second person|un changement exige une seconde personne/,f);
});

test("a new stock or transport request is not offered while its module is switched off",()=>{
 const C="apps/web/components/";
 for(const [f,m] of [["stock-requests/StockRequestList.tsx","M22"],["billing-and-cashier/cx/Stock.tsx","M22"],["hr/people/ListPage.tsx","M22"],["lab/drawn/LabReagentsReports.tsx","M22"],
  ["lab/drawn/LabTeamSettings.tsx","M22"],["pharmacy/drawn/PharmacyDrawnPages.tsx","M22"],["dashboards/doctor/drawn/DoctorStockRequests.tsx","M22"],["dashboards/doctor/pages/ReferralsPage.tsx","M25"]]){
  const s=read(C+f);assert.match(s,/import \{[^}]*useModuleOn[^}]*\} from/,f);assert.match(s,new RegExp('useModuleOn\\([^)]*"'+m+'"'),f);}
});
