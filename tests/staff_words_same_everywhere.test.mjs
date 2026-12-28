// One hospital, one word: leave on the rosters, job and department names in French, the two staff numbers, the hospital's own name,
// amounts, times and allergens read the same on every page that shows them. English and French.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json")),ts=app("typescript");
const read=f=>readFileSync(path.join(root,"apps/web",f),"utf8");
const STUBS={},cache=new Map();
/** Loads a TypeScript file of the web app with the real files it uses; only what a browser gives is replaced. */
function load(rel){
 const file=path.join(root,"apps/web",rel);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",out)(name=>{
  const stub=Object.keys(STUBS).find(k=>name.endsWith(k));if(stub)return STUBS[stub];
  if(name.endsWith(".css"))return {__esModule:true,default:{}};
  if(!name.startsWith("."))return app(name);
  const base=path.resolve(path.dirname(file),name),ext=["",".ts",".tsx"].find(e=>/\.[a-z]+$/.test(base+e)&&existsSync(base+e));
  if(ext===undefined)throw Error("not found: "+name+" from "+rel);
  return /\.mjs$/.test(base+ext)?createRequire(file)(base+ext):load(path.relative(path.join(root,"apps/web"),base+ext));
 },module,module.exports);
 return module.exports;
}
const words=load("lib/service-names.ts"),{frenchRoleTitle}=await import("../apps/web/lib/app-shell/role-titles-fr.mjs"),cards=load("lib/job-cards.json");

test("approved leave is found for today's shifts, once per unit and day, and a refusal changes nothing",async()=>{
 const {shiftsOnLeave}=load("lib/hr/on-leave.ts"),day="2026-12-26",zone="Africa/Douala",asked=[];
 const s=(id,from,to,more={})=>({id,staffId:"p-"+id,startsAt:from,endsAt:to,...more});
 const rosters=[{unit:"MED",shifts:[s("a","2026-12-26T07:00:00Z","2026-12-26T15:00:00Z"),s("b","2026-12-26T07:00:00Z","2026-12-26T15:00:00Z"),s("old","2026-12-24T07:00:00Z","2026-12-24T15:00:00Z")]}];
 const found=await shiftsOnLeave(rosters,day,zone,async(unit,on)=>{asked.push(unit+on);return {items:[{shiftId:"a",state:"ON_LEAVE"},{shiftId:"b",state:"DUE"}]};});
 assert.deepEqual([...found],["a"]);assert.deepEqual(asked,["MED"+day],"one read, and none for a shift of another day");
 assert.equal((await shiftsOnLeave(rosters,day,zone,async()=>null)).size,0);
 const told=[{unit:"MED",shifts:[s("c","2026-12-26T07:00:00Z","2026-12-26T15:00:00Z",{onLeave:true})]}];
 assert.deepEqual([...await shiftsOnLeave(told,day,zone,async()=>{throw Error("not asked");})],["c"],"the roster's own answer is used when it has one");
 for(const f of ["dashboards/doctor/drawn/DoctorTeam","dashboards/nurse/NurseDashboard","hospital-areas/AreaPage"])assert.match(read("components/"+f+".tsx"),/shiftsOnLeave\(/,f);
});
test("a job has one French name everywhere, the one of its job card",()=>{
 for(const c of cards){assert.equal(frenchRoleTitle(c.en),c.fr,c.en);assert.equal(words.jobTitle(c.en,"fr"),c.fr);assert.equal(words.jobTitle(c.en,"en"),c.en);}
 assert.equal(words.jobTitle("A job typed by hand","fr"),"A job typed by hand","an unknown job is shown as it was typed");
 assert.equal(words.jobTitle(null,"fr")??null,null);
 assert.doesNotMatch(read("components/app-shell/AppShell.tsx"),/STAFF_TITLE_FR/);
});
test("department and job names are translated where they are shown, and never where they are sent",()=>{
 assert.equal(words.departmentName("Laboratory","fr"),"Laboratoire");assert.equal(words.departmentName("Laboratory","en"),"Laboratory");
 for(const f of ["dashboards/doctor/DoctorDashboard","dashboards/doctor/drawn/DoctorProfile","dashboards/doctor/drawn/DoctorTeam","dashboards/doctor/drawn/DoctorWorkday","dashboards/doctor/drawn/ReportSheet","dashboards/diagnostics/DiagnosticsDashboard",
  "dashboards/office/ReceptionDesk","dashboards/office/ReceptionPages","dashboards/nurse/NurseDashboard","app-shell/NotificationBell","profile/MyProfile","profile/StaffIdCard","dashboards/kit/SafetyControls","hr/Directory","hr/Employment","hr/Roster",
  "hr/people/DepartmentDesk","hr/people/Leaving","hr/people/StaffWork","hr/people/StaffRegister","hr/people/Reports","hr/people/HireDates","hr/people/MyDepartment","hr/people/StaffFile"])
  assert.match(read("components/"+f+".tsx"),/departmentName\(/,f);
 assert.match(read("components/audit/ActivityLog.tsx"),/departmentIn\(/);
 assert.match(read("components/hr/Directory.tsx"),/<option key=\{d\.id\} value=\{d\.(id|code)\}>\{deptIn\(/,"the value of a choice stays what the service knows");
});
test("the hospital's own French department name is read before the known one, and is forgotten when it is taken away",()=>{
 const {departmentName,learnFrenchNames}=words;
 learnFrenchNames({departments:[{name:"X-ray room",nameFr:"Salle de radio"},{name:"Laboratory",nameFr:"Labo central"},{name:"Surgery",nameFr:null}]});
 assert.deepEqual(["X-ray room","Laboratory","Surgery"].map(x=>departmentName(x,"fr")),["Salle de radio","Labo central","Chirurgie"]);
 assert.equal(departmentName("X-ray room","en"),"X-ray room");
 learnFrenchNames({employment:{departmentName:"Laboratory"}});assert.equal(departmentName("Laboratory","fr"),"Labo central","an answer that does not say changes nothing");
 learnFrenchNames({items:[{name:"X-ray room",nameFr:null}]});learnFrenchNames({employment:{departmentName:"Laboratory",departmentNameFr:null}});
 assert.deepEqual(["X-ray room","Laboratory"].map(x=>departmentName(x,"fr")),["X-ray room","Laboratoire"]);
 for(const none of [null,undefined,"",[],{items:[null,1,{}]}])learnFrenchNames(none);
 assert.match(read("lib/hr/client.ts"),/learnFrenchNames\(json\)/);
 for(const f of ["hr/people/AccountRequests","hr/people/Decisions","hr/people/DepartmentRoleFields","hr/pay/Catalogue","identity-and-access/admin-it/StaffOnboarding","identity-and-access/admin-it/StaffAccounts"])assert.match(read("components/"+f+".tsx"),/departmentName\(/,f);
 assert.match(read("components/hr/pay/RoleChoice.tsx"),/jobTitle\(j\.title/);
});
test("why two records may be one patient is said in plain words in both languages",()=>{
 const source=read("components/records/connections-21.ts");
 assert.match(source,/KEYED_NAME_DOB_MATCH:b\("Same name and date of birth","Même nom et même date de naissance"\)/);assert.match(source,/f2:matchWords\(x\.basis\)/);
});
test("the staff ID and the payroll number are never called by the same name",()=>{
 const {shownNumber,numberName}=load("lib/hr/staff-number.ts"),old={staffNumber:"P-0007"},now={staffNumber:"P-0007",signInId:"MED-012"};
 assert.deepEqual([numberName(old,"en"),numberName(old,"fr"),shownNumber(old)],["Staff number (payroll)","Numéro de paie","P-0007"]);
 assert.deepEqual([numberName(now,"en"),numberName(now,"fr"),shownNumber(now)],["Staff ID","Matricule","MED-012"]);
 assert.equal(shownNumber({staffNumber:"P-0007",signInId:null}),"P-0007","nobody is left without a number");
 assert.equal(numberName([now,old],"fr"),"Numéro de paie");assert.equal(numberName([],"fr"),"Numéro de paie");
 for(const f of ["pay/docs.ts","pay/printouts.ts","MyWorkday.tsx","GateAttendance.tsx"])assert.match(read("components/hr/"+f),/numberName\(/,f);
 assert.match(read("components/hr/people/Reports.tsx"),/idOf\(s\)/);assert.match(read("components/hr/StaffPicker.tsx"),/idOf\(x\)/);
});
test("a French reader reads the hospital's own French name when it has given one",()=>{
 STUBS["/print-branding"]={usePrintBranding:()=>({})};STUBS["./facility-profile"]={useFacilityProfile:()=>({values:{}})};
 const {hospitalNameIn}=load("lib/hospital-name.ts");delete STUBS["/print-branding"];delete STUBS["./facility-profile"];
 assert.equal(hospitalNameIn("fr","Synthetic Hospital","Hôpital Synthétique"),"Hôpital Synthétique");
 assert.equal(hospitalNameIn("en","Synthetic Hospital","Hôpital Synthétique"),"Synthetic Hospital");
 for(const none of [undefined,null,"  "])assert.equal(hospitalNameIn("fr","Synthetic Hospital",none),"Synthetic Hospital");
 assert.equal(hospitalNameIn("fr",undefined,undefined),null);
 for(const f of ["app-shell/AppShell","profile/StaffIdCard","dashboards/cashier/FinanceManagerHome","dashboards/office/ReceptionDesk","hr/pay/RoleChoice","dashboards/doctor/drawn/DoctorProfile"])assert.match(read("components/"+f+".tsx"),/useHospitalName\(/,f);
});
test("a stock unit made from a department is named in French, one the hospital named keeps its name",()=>{
 STUBS["facility-configuration/api"]={OperationsError:class extends Error{},call:async()=>[]};
 const {inFrench}=load("lib/stock-requests/api.ts");delete STUBS["facility-configuration/api"];
 assert.deepEqual(inFrench([{unitCode:"A",en:"Laboratory",fr:"Laboratory"},{unitCode:"B",en:"Laboratory",fr:"Labo du soir"}]),[{unitCode:"A",en:"Laboratory",fr:"Laboratoire"},{unitCode:"B",en:"Laboratory",fr:"Labo du soir"}]);
});
test("programme amounts are money, not minor units; francs have none and euros have two",()=>{
 const {amountText}=load("lib/currency-words.ts"),plain=s=>s.replace(/\s/g," ");
 assert.match(plain(amountText(12500,"XAF","fr")),/^12 500 /);assert.match(plain(amountText(12500,"EUR","fr")),/125,00/);assert.match(amountText(12500,"EUR","en"),/125\.00/);
 for(const f of ["programmes/IndicatorsPanel.tsx","programmes/FinanceWorkspace.tsx"])assert.doesNotMatch(read("components/"+f),/minor units|unités mineures/i,f);
 assert.match(read("components/drawn-support/register/connect-insurance.ts"),/moneyText\(minor/);
});
test("laboratory times are the hospital's, whatever the clock zone of the computer",()=>{
 const profile=load("lib/facility-profile.ts");
 STUBS["lib/facility-profile"]={...profile,facilityZone:()=>"Africa/Douala",facilityInstant:(d,t)=>new Date(d+"T"+t+":00+01:00").toISOString()};
 const {toLocal,fromLocal}=load("components/lab/lab-drawn-bits.tsx");delete STUBS["lib/facility-profile"];
 assert.equal(toLocal("2026-12-26T23:30:00Z"),"2026-12-27T00:30");assert.equal(fromLocal("2026-12-27T00:30"),"2026-12-26T23:30:00.000Z");
 for(const bad of ["","not a date","2026-13-45T10:00","2026-12-27T25:00"])assert.equal(fromLocal(bad),"",bad);
 assert.doesNotMatch(read("components/lab/drawn/LabFlow.tsx"),/getTimezoneOffset/);assert.doesNotMatch(read("lib/registry/patient-search.ts"),/getTimezoneOffset/);
 for(const f of ["components/app-shell/ScreenLock.tsx","app/login/LoginAnatomy.tsx"])assert.match(read(f),/facilityClockIn\(/,f);
});
test("wards, allergens, stock and staff states have one word",()=>{
 const wards=read("lib/beds/ward-directory.ts");assert.doesNotMatch(wards,/Critical Care|Pediatrics|USI/);assert.match(wards,/en: "Intensive care", fr: "Réanimation"/);
 assert.match(read("lib/hospital-areas/areas.mjs"),/en:"Intensive care",fr:"Réanimation"/);
 const a=load("lib/nutrition/allergens.ts");
 assert.equal(a.allergenName("NUTS","fr"),"Fruits à coque");assert.equal(a.allergenName("NUTS","en"),"Nuts");
 assert.match(read("components/stock-office/stock-lifecycle.ts"),/"Entretien ménager"/);
 for(const f of ["components/profile/profile-ui.tsx","lib/hr/i18n.ts","components/hr/people/StaffRegister.tsx"])assert.match(read(f),/En intégration/,f);
 assert.match(read("components/dashboards/doctor/drawn/NotificationPrefs.tsx"),/HANDOVER:\{en:"Handover",fr:"Transmissions"\}/);
 assert.match(read("components/analytics/director/Staff.tsx"),/tr\("Clocked in now","Pointés présents"\)/);
});
