// Repairs of 22 December 2026 before the staff training: money counted once, a proposal can be refused, the sign-in id in the register, and each job's own desk.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {moneyIntent} from "../apps/web/lib/billing-and-cashier/money-intent.ts";
import {opensDesk} from "../apps/web/lib/app-shell/own-home.ts";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8"),WEB="apps/web/",CX=WEB+"components/billing-and-cashier/cx/";
const tab=()=>{const m=new Map();return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>{m.set(k,v);},removeItem:k=>{m.delete(k);}};};

test("the same deposit keeps its key over a page reload until the service has answered",()=>{
 const s=tab(),parts=["deposit","ACC-1","CASH",5000,""];let now=1000;const clock=()=>now;
 const a=moneyIntent(parts,s,clock);assert.equal(a.again,false);
 a.answered({ok:false,kind:"unavailable"});
 const b=moneyIntent(parts,s,clock);assert.equal(b.key,a.key,"a lost answer keeps the key, in storage and not in the page");assert.equal(b.again,true);
 b.answered({ok:false,kind:"unauthenticated"});assert.equal(moneyIntent(parts,s,clock).key,a.key,"a session that ended keeps it too");
 assert.notEqual(moneyIntent(["deposit","ACC-1","CASH",5001,""],s,clock).key,a.key,"another amount is another intention");
 b.answered({ok:true});assert.notEqual(moneyIntent(parts,s,clock).key,a.key,"after the answer the same amount is new money");
 const c=moneyIntent(parts,s,clock);now+=31*60*1000;assert.notEqual(moneyIntent(parts,s,clock).key,c.key,"an old one is forgotten");
 for(const [k,v] of s.m)assert.ok(!/ACC-1|5000/.test(k+v),"the storage names no account and no amount");
});
test("all three deposit forms send the key, and a lost answer never reads as a refusal",()=>{
 const desk=read(CX+"CashierDesk.tsx"),acc=read(CX+"Accounts.tsx"),words=read(CX+"words.ts");
 assert.equal((desk.match(/businessKey:once\.key/g)??[]).length,5,"deposit, direct payment, a bill paid in one way or two, and every bill of a patient paid in cash (28 Dec 2026)");assert.equal((acc.match(/businessKey:once\.key/g)??[]).length,1);
 for(const s of ["No answer. The payment may be recorded: press the same button again, do not start again.","You have no open shift of your own."])assert.ok(words.includes(JSON.stringify(s)+":"),s);
 assert.match(desk,/open_shift_required:/);assert.match(desk,/amount_exceeds_balance:/);
});
test("a proposal can be refused, once-only deposits are unique in the database, and a second person still approves",()=>{
 const sql=read("services/operations-core/db/migration/V1324__m19_refuse_a_proposal_and_deposit_once.sql");
 assert.match(sql,/NEW\.approved_by<>OLD\.created_by/);assert.match(sql,/OLD\.status='DRAFT' AND NEW\.status='RETIRED'/);
 assert.match(sql,/CREATE UNIQUE INDEX \w+ ON medicuria_operations\.m19_folio_deposits\(cell_id,facility_id,business_key\) WHERE business_key IS NOT NULL/);
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/billing/CashierService.java"),/total-paid-amount-al-cr,/);
});
test("Retire asks for the right the service asks for",()=>{
 for(const f of ["ConsultationFee.tsx","Setup.tsx"])for(const line of read(CX+f).split("\n").filter(l=>l.includes('"retire"')&&l.includes("<Btn")))assert.match(line,/m19:config_approve/);
 assert.match(read(CX+"PriceListPage.tsx"),/id:"retire"[^\n]*m19:config_approve/);
});
test("an overtime rate says which hours it pays, and the bands are those of the service",()=>{
 const page=read(WEB+"components/hr/pay/Catalogue.tsx");
 assert.match(page,/name:"band"[^\n]*required:true/);assert.match(page,/band:v\.band/);
 const known=read("services/hr-payroll-core/src/main/java/org/medicuria/hr/domain/OvertimeBands.java");
 for(const b of ["FIRST_8","NEXT_8","BEYOND_16","NIGHT","SUNDAY_HOLIDAY"]){assert.ok(page.includes(`"${b}"`),b);assert.ok(known.includes(b),b);}
 assert.doesNotMatch(read(WEB+"components/hr/people/Leaving.tsx"),/sessions end at once/);
});
test("the practitioner register saves the sign-in id and refuses a person without one",()=>{
 const page=read(WEB+"components/signing/PractitionerRegistry.tsx");
 assert.match(page,/name="practitionerId" value=\{regRef\}/);assert.match(page,/disabled=\{!regRef\}/);
 assert.match(read(WEB+"components/dashboards/kit/SafetyControls.tsx"),/userRef: e\.userRef/);
});
test("job clinicians are registered on test stacks only, and never removed",()=>{
 const sh=read("deploy/synthetic/init/job-clinicians.sh");
 assert.match(sh,/ON CONFLICT DO NOTHING/);assert.doesNotMatch(sh,/\b(UPDATE|DELETE)\b/);assert.match(sh,/grep -q '\^job'/);
 assert.match(read("deploy/synthetic/compose.live.yaml"),/MEDICURIA_SYNTHETIC_JOB_CLINICIANS:-0/);
 const jobs=read("deploy/synthetic/init/job-accounts.catalog");
 for(const m of sh.matchAll(/^(job[a-z]+)\|[A-Z_]+$/gm))assert.ok(new RegExp("^"+m[1]+"\\|","m").test(jobs),m[1]);
});
test("a walk-in's reason is asked only where it can be kept",()=>{
 const page=read(WEB+"components/dashboards/office/ReceptionPages.tsx");
 assert.equal((page.match(/reasonAtTriage:"/g)??[]).length,2,"English and French");assert.match(page,/asks\?<Field label=\{t\.visitReason\}/);
});
test("the records and human resources desks open for their own jobs; an unknown job is not locked out",()=>{
 for(const p of ["JOB-MEDICALRECORDSOFFICER","R37","R09"])assert.equal(opensDesk("records",p,{}),true,p);
 for(const p of ["JOB-DOCTOR","JOB-CASHIER","JOB-HROFFICER"])assert.equal(opensDesk("records",p,{}),false,p);
 for(const p of ["JOB-HROFFICER","JOB-PAYROLLOFFICER"])assert.equal(opensDesk("hr",p,{M24:"role"}),true,p);
 assert.equal(opensDesk("hr","JOB-CASHIER",{M24:"role"}),false);assert.equal(opensDesk("hr","JOB-HOSPITALDIRECTOR",{M24:"available"}),true);
 assert.equal(opensDesk("hr",null,{M24:"role"}),true);assert.equal(opensDesk("records",null,null),true);
});
test("doctor, nurse and theatre nurse may ask for stock for their own department, on the demo and on live",()=>{
 const pilot=read("deploy/synthetic/init/pilot-roles.catalog").split(/\r?\n/),jobs=read("deploy/synthetic/init/job-accounts.catalog").split(/\r?\n/),sql=read("services/identity/db/job_roles_added_rights_v1.sql");
 assert.ok(pilot.includes("storesrequester|operations||m22:request"));
 assert.match(pilot.find(l=>l.startsWith("clinician|clinical|")),/,nursing_policy:read/);
 assert.deepEqual(jobs.filter(l=>/[|,;]storesrequester([,;]|$)/.test(l)).map(l=>l.split("|")[0]).sort(),["jobdoctor","jobnurse","jobtheatrenurse"]);
 assert.match(sql,/\('JOB_DOCTOR',ARRAY\['m22:request',(?:'[^']+',)*'nursing_policy:read'[^\]]*\]\),[\s\S]*\('JOB_NURSE',ARRAY\['m22:request','patient:search'[^\]]*\]\),\('JOB_THEATRE_NURSE',ARRAY\['m22:request'[^\]]*\]\)/);
 assert.doesNotMatch(sql.replace(/^--.*$/gm,""),/m22:(issue|approve|adjust|reorder)/);
 const office=read("services/operations-core/src/main/java/org/medicuria/operations/StockOfficeService.java"),cupboard=office.slice(office.indexOf("> setCupboard("),office.indexOf("> retireParLevel("));
 assert.match(cupboard,/not_unit_member/);
});
