// 22 December 2026: hire dates that are not known yet, the clinician list, the demo jobs, and the employment record of a job that only reads.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as hire from "../apps/web/lib/hr/hire-date.ts";
import {cliniciansOf,isClinician} from "../apps/web/lib/hr/clinicians.ts";
import {departmentName,jobTitle} from "../apps/web/lib/service-names.ts";
import {isAllowed} from "../apps/web/lib/hr/proxy-policy.ts";
import {jobOf} from "../deploy/synthetic/e2e/demo-jobs.mjs";
const read=f=>fs.readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const U="123e4567-e89b-42d3-a456-426614174000",open={hireDate:"2026-12-22",hireDateKnown:false},known={hireDate:"2015-03-02",hireDateKnown:true};

test("nothing is counted from a hire date that is not known yet, and it is never shown as a date or as 0",()=>{
 assert.equal(hire.yearsOfService(open,"2026-12-22"),null);
 assert.equal(hire.hireDateText(open,false,d=>d),"Hire date to confirm");assert.equal(hire.hireDateText(open,true,d=>d),"Date d’embauche à confirmer");
 assert.equal(hire.leaveFigure(null,false),"Hire date to confirm");assert.equal(hire.leaveFigure("0",false),"0");assert.equal(hire.leaveFigure("0.0000",false),"0");assert.equal(hire.leaveFigure("10.5000",true),"10,5");assert.equal(hire.leaveFigure("20",false),"20");assert.equal(hire.leaveFigure(undefined,false),"—");
});
test("a known date counts completed years; a service that does not say is read as before",()=>{
 assert.equal(hire.yearsOfService(known,"2026-03-01"),10);assert.equal(hire.yearsOfService(known,"2026-03-02"),11);
 assert.equal(hire.hireDateText({hireDate:"2015-03-02"},false,d=>d),"2015-03-02");
});
test("a certificate is refused with a sentence that says who does what",()=>{
 assert.equal(hire.certificateRefusal(known,false),null);
 assert.match(hire.certificateRefusal(open,false),/not known yet. Human Resources enter it/);assert.match(hire.certificateRefusal(open,true),/Ressources humaines/);
 assert.match(read("apps/web/components/hr/pay/Staff.tsx"),/reason=\{certificateRefusal\(d,lang==="fr"\)\?\?/);
});
test("the staff file certifies no date that is not known, and the own profile says so",()=>{
 const file=read("apps/web/components/hr/people/StaffFile.tsx");
 assert.match(file,/const refusal=\(kind:"cert"\|"attest"\)=>noLetter\?\?/);assert.match(file,/const letter=\(kind:"cert"\|"attest"\)=>refusal\(kind\)\?p\.fail\(refusal\(kind\)!\):p\.openPreview/);
 assert.equal(file.match(/disabled=\{!!noLetter\}/g).length,2);
 assert.match(file.slice(file.indexOf("function TabBody(")),/const noLetter=certificateRefusal\(s,/);assert.match(file,/leaveFigure\(x\.balance,/);
 const letters=file.split("\n").filter(l=>l.includes("fmtDate(s.hireDate"));
 assert.ok(letters.length&&letters.every(l=>/We certify that/.test(l)),"only the letters, which are not opened then, write the date itself");
 for(const f of ["apps/web/components/profile/MyProfile.tsx","apps/web/components/dashboards/doctor/drawn/DoctorProfile.tsx"])assert.match(read(f),/hireDateText\(emp/,f);
 assert.match(read("services/hr-payroll-core/src/main/java/org/medicuria/hr/ProfileService.java"),/self_hire_date_known\(\)/);
});
test("a list that did not answer is named and can be read again",()=>{
 assert.match(read("apps/web/components/hr/people/Hub.tsx"),/Try again[^\n]*onClick=\{rows\.reload\}/);
 assert.match(read("apps/web/components/hr/people/ListPage.tsx"),/pick\(c\.title,lang\)\}: \$\{t\("the HR service did not answer/);
 assert.equal(read("apps/web/components/hr/people/Home.tsx").match(/<Unread lists=\{w\.failed\} again=\{w\.reload\}\/>/g).length,2);
});
test("only complete days that are not in the future are sent",()=>{
 const people=["a","b","c","d"].map(id=>({id}));
 assert.deepEqual(hire.datesToSend(people,new Map([["a","2015-03-02"],["b","2027-01-01"],["c","2015-3"]]),"2026-12-22").map(p=>p.id),["a"]);
});
test("the hire date has its own command, only for whoever keeps or approves staff files, and never for the own file",()=>{
 assert.ok(isAllowed("POST",`staff/${U}/hire-date`));assert.ok(!isAllowed("GET",`staff/${U}/hire-date`));
 const java=read("services/hr-payroll-core/src/main/java/org/medicuria/hr/StaffService.java"),body=java.slice(java.indexOf("public Reply setHireDate"),java.indexOf("private static Map<String,Object> forReader"));
 for(const part of ["if(!a.has(Perm.STAFF_MANAGE))a.require(Perm.STAFF_APPROVE);","editor_must_be_independent","staff_detail_edits",'"HIRE_DATE"'])assert.ok(body.includes(part),part);
 assert.match(read("contracts/openapi/medicuria-m24-hr-v1.yaml"),/\n  \/staff\/\{id\}\/hire-date:\n/);
});
test("a clinician list names clinicians, in English and French",()=>{
 for(const r of ["Doctor","Specialist doctor","Surgeon","Anaesthetist","Radiologist","Medical director","Médecin généraliste","Chirurgien","Gynécologue","Pédiatre"])assert.ok(isClinician(r),r);
 for(const r of ["Cashier","Storekeeper","Nurse","Infirmier anesthésiste","Medical records officer","Secrétaire médicale","Auditeur interne","Clinical staff","Pharmacist","Radiographer","",null])assert.ok(!isClinician(r),String(r));
 const e=(role,userRef=U)=>({role,userRef});
 assert.deepEqual(cliniciansOf([e("Doctor"),e("Cashier"),e("Surgeon",null)]).people.map(x=>x.role),["Doctor"]);
 assert.deepEqual(cliniciansOf([e("Clinical staff")]),{people:[e("Clinical staff")],all:true});
 assert.match(read("apps/web/components/encounters/EncounterCommands.tsx"),/clinicians\.people\.map/);
});
test("every person of the demo has a real job and a department, with codes the service accepts",()=>{
 const people=[...read("deploy/synthetic/e2e/seed-demo-roster.mjs").matchAll(/\["([a-z0-9]+)", "SYN[JDK]-\d{3}"/g)].map(m=>m[1]);
 assert.ok(people.length>60);
 const titles=new Map();
 for(const p of people){
  const j=jobOf(p);assert.ok(j,p);assert.notEqual(j.position.title,"Clinical staff");
  for(const c of [j.dept.code,j.position.code])assert.match(c,/^[A-Z0-9_-]{1,32}$/);
  assert.equal(titles.get(j.position.code)??j.position.title+j.dept.code,j.position.title+j.dept.code,"one position belongs to one department");
  titles.set(j.position.code,j.position.title+j.dept.code);
 }
 assert.equal(jobOf("jobcashier").dept.name,"Finance and billing");assert.equal(jobOf("nobody"),null);
});
test("the staff lists open the full staff file from the visible link",()=>{
 assert.match(read("apps/web/components/hr/people/StaffRegister.tsx"),/label=\{t\("Open file","Ouvrir le dossier"\)\}[^\n]*href=\{HR_PATH\.file\(r\.id\)\}/);
 const directory=read("apps/web/components/hr/Directory.tsx");
 assert.match(directory,/<Link className="button-secondary b" href=\{HR_PATH\.file\(r\.id\)\}>/);assert.ok(!directory.includes('"dir.open"'));
});
test("the employment record offers a form or a decision only to a job that holds the right, and no change is chosen beforehand",()=>{
 const x=read("apps/web/components/hr/Employment.tsx");
 assert.match(x,/ch:\{kind:"",/);
 for(const [right,legend] of [["staffManage","emp.requestChange"],["contractManage","emp.draftContract"],["contractManage","emp.account"]])
  assert.ok(x.includes(`{may(M24.${right})&&<form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("${legend}")}`),legend);
 assert.match(x,/\{may\(M24\.staffApprove\)&&<div[^\n]*emp\.applyDue/);
});
test("jobs and departments are read in the reader's language, and the pay file names the department, not its code",()=>{
 assert.equal(departmentName("Finance and billing","fr"),"Finances et facturation");assert.notEqual(jobTitle("Storekeeper","fr"),"Storekeeper");
 assert.match(read("apps/web/components/stock-office/StockDrawnPages.tsx"),/releaseJobs\([^\n]*jobTitle\(role, lang\)/);
 const pay=read("apps/web/components/hr/pay/Staff.tsx");
 assert.equal(pay.match(/ · \$\{department\([sd]\.departmentCode\)\}`/g).length,2);assert.doesNotMatch(pay,/· \$\{(?:[sd]\.departmentCode|contract\.payBasis)\}/);
 const desk=read("apps/web/components/hr/people/DepartmentDesk.tsx");
 assert.doesNotMatch(desk,/<b key="d">\{d\.name\}|intro:`\$\{d\.name\}|intro:d\.name/);
 for(const f of ["Directory","Employment"])assert.match(read(`apps/web/components/hr/${f}.tsx`),/value=\{p\.id\}>\{jobTitle\(p\.title,lang\)\}</,f);
 assert.match(read("contracts/openapi/medicuria-m24-hr-v1.yaml").split("\n  /gate/punch:")[1].slice(0,2500),/signInId:/);
});
