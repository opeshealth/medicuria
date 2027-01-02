// 27 December 2026: the pay, shift and visitor forms follow the hospital's settings, and the CNPS return prints the rates the run used.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {registerHooks} from "node:module";
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(!name.startsWith("."))throw e;try{return next(name+".ts",context);}catch{return next(name+".tsx",context);}}}});
const {overtimeBandWords,payWays,proposedCnps}=await import("../apps/web/components/hr/pay/data.ts");
const {returnDoc}=await import("../apps/web/components/hr/pay/printouts.ts");
const {createSpec}=await import("../apps/web/components/hr/people/forms.ts");
const {col}=await import("../apps/web/lib/hr/people/model.ts");
const {facilityToday,facilityInstant}=await import("../apps/web/lib/facility-profile.ts");
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const setting=(file,key)=>JSON.parse(read("registers/facility-settings.d/"+file+".json")).find(x=>x.key===key);

test("only the ways of paying that are switched on are offered; all of them while the settings are not read",()=>{
 assert.deepEqual(payWays(null),["BANK","MOMO","CASH"]);
 assert.deepEqual(payWays({pay_bank_transfer_enabled:1,pay_mobile_money_enabled:0,cash_payment_allowed:0}),["BANK"]);
 assert.match(read("apps/web/components/hr/pay/forms.tsx"),/filter\(\(\[way\]\)=>ways\.some/);
 const kit=read("apps/web/components/hr/pay/kit.tsx");assert.match(kit,/This hospital does not pay in cash/);assert.match(kit,/Cet hôpital ne paie pas en espèces/);
});
test("the overtime labels carry the hours of the settings, and no number when they are not known",()=>{
 assert.deepEqual(overtimeBandWords({overtime_first_band_hours:8,overtime_next_band_hours:12}),{first:["Weekday, first 8 hours","Semaine, 8 premières h"],next:["Weekday, next 12 hours","Semaine, 12 h suivantes"]});
 for(const x of Object.values(overtimeBandWords(null)).flat())assert.doesNotMatch(x,/\d/);
 assert.doesNotMatch(read("apps/web/components/hr/pay/forms.tsx"),/first 8 hours|8 premières/);
});
test("the step form follows the highest step of the chosen grade",()=>{
 const forms=read("apps/web/components/hr/pay/forms.tsx");
 assert.doesNotMatch(forms,/0 to 12/);assert.match(forms,/\{max:top,label:l\(`Step \(0 to \$\{top\}\)`/);assert.match(read("apps/web/components/hr/pay/Staff.tsx"),/g\.maxStep\]/);
 assert.match(read("apps/web/components/hr/pay/kit.tsx"),/f\.from\?\{\.\.\.f,\.\.\.f\.from\(v\)\}:f/);
});
test("the CNPS settings fill in the form for new rates, and their help says that pay follows the approved rates",()=>{
 assert.deepEqual(proposedCnps({cnps_pension_employee_bp:420,cnps_pension_employer_bp:420,cnps_family_employer_bp:700,cnps_accident_employer_bp:175,cnps_ceiling:750000}),
  {cnpsEmp:"4.2",cnpsEr:"4.2",family:"7",accident:"1.75",cnpsCap:"750000"});
 assert.deepEqual(proposedCnps({irpp_professional_expenses_bp:3000,irpp_yearly_allowance:500000,salary_tax_from_gross:62000,cac_on_irpp_bp:1000}),{proExp:"30",cac:"10",allowance:"500000",taxFrom:"62000"});
 assert.deepEqual(proposedCnps(null),{});assert.deepEqual(proposedCnps({cnps_ceiling:0}),{},"a ceiling of 0 is never proposed");
 for(const k of ["cnps_pension_employee_bp","cnps_pension_employer_bp","cnps_family_employer_bp","cnps_accident_employer_bp","cnps_ceiling","irpp_professional_expenses_bp","irpp_yearly_allowance","salary_tax_from_gross","cac_on_irpp_bp"]){
  assert.match(setting("payroll-printouts",k).helpEn,/only when those rates are approved/,k);assert.match(setting("payroll-printouts",k).helpFr,/que lorsque ces taux sont approuvés/,k);}
 assert.match(setting("hr-leave-settings","leave_days_earned_per_year").helpEn,/Leave types that exist.*do not change/);
});
test("the CNPS return prints the rates of the run, and never the settings",()=>{
 const doc=rates=>returnDoc("en",{run:{id:"r",currency:"XAF",periodStart:"2026-12-01",periodEnd:"2026-12-31",employerCode:"H",staffCount:0},kind:"CNPS",codes:[],lines:[],totals:[],rates}).sections[0].rows.map(x=>x[1]);
 const all=doc({pensionEmployeeBp:280,pensionEmployerBp:420,familyEmployerBp:700,accidentEmployerBp:175,ceiling:600000});
 assert.ok(all.includes("2.8 % / 4.2 %")&&all.some(x=>/600.?000/.test(x)),all.join("|"));
 assert.ok(doc({pensionEmployeeBp:280,pensionEmployerBp:null,familyEmployerBp:null,accidentEmployerBp:null,ceiling:null}).includes("2.8 % / see the pay rules"));
 const java=read("services/hr-payroll-core/src/main/java/org/medicuria/hr/PayCatalogService.java");
 assert.doesNotMatch(java,/cur\.get\("cnps_/);assert.match(java,/JOIN medicuria_hr\.rule_sets s ON s\.id=r\.rule_set_id/);
});
test("the CNPS return names its columns in words, in both languages",()=>{
 const run={id:"r",currency:"XAF",periodStart:"2026-12-01",periodEnd:"2026-12-31",employerCode:"H",staffCount:1},line={staffNumber:"1",familyName:"SYNTHETIC",gross:"100",code:"CNPS",itemKind:"DEDUCTION",amount:"3"};
 const heads=lang=>returnDoc(lang,{run,kind:"CNPS",codes:["CNPS","CNPS_PF","OWN_CODE"],lines:[line],totals:["CNPS","CNPS_PF","OWN_CODE"].map(code=>({...line,code}))}).table.columns.slice(3);
 assert.deepEqual(heads("fr"),["CNPS pension, salarié","CNPS prestations familiales","OWN_CODE"]);assert.deepEqual(heads("en").slice(0,2),["CNPS pension, employee","CNPS family allowances"]);
});
test("the new shift of the control panel starts from the length of the setting",()=>{
 assert.match(read("apps/web/components/facility-configuration/control-panel/forms/ShiftTemplates.tsx"),/useFacilityNumber\(SETTINGS,"shift_template_minutes"\)/);
});
test("a visitor pass starts no further back than the hospital allows",async()=>{
 const send=async(limits,now,date)=>{
  const wasFetch=globalThis.fetch,wasNow=Date.now;let body;
  globalThis.fetch=async(url,init)=>{if(init?.method==="POST")body=JSON.parse(init.body);return new Response(JSON.stringify(init?.method==="POST"?{}:{items:[],...limits}),{status:200,headers:{"content-type":"application/json"}});};
  Date.now=()=>now;
  try{await createSpec(col("visitors"),{lang:"en",t:en=>en,role:"officer",openForm(){},say(){}}).run({name:"Visitor",date},crypto.randomUUID());}finally{globalThis.fetch=wasFetch;Date.now=wasNow;}
  return body;
 };
 const today=facilityToday(),midnight=facilityInstant(today,"00:00")??new Date(today+"T00:00:00").toISOString(),noon=Date.parse(midnight)+12*3_600_000;
 assert.equal((await send({maxHours:24,maxHoursBack:24},noon,today)).validFrom,midnight,"as before at the default");
 assert.equal((await send({maxHours:24},noon,today)).validFrom,midnight,"an older service says nothing: the default");
 assert.equal((await send({maxHours:48,maxHoursBack:2},noon,today)).validFrom,null);
 assert.equal((await send({maxHours:4,maxHoursBack:0},noon,today)).validFrom,null);
 assert.equal((await send({maxHours:4,maxHoursBack:24},noon,today)).validFrom,new Date(noon).toISOString());
 assert.match(read("services/hr-payroll-core/src/main/java/org/medicuria/hr/VisitorService.java"),/"maxHoursBack",HrLimits\.number\(db,"visitor_pass_max_hours_back"\)/);
});
