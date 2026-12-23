// Child vaccines and growth (V1300), the right of a restricted specialty, and the HIV and tuberculosis follow-up (V107): rules and what the screens may ask for.
import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {dosesToGive} from "../apps/web/lib/maternity/child-health.ts";
import {allowed,query} from "../apps/web/lib/programmes/proxy-policy.ts";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const P="11111111-1111-4111-8111-111111111111";

test("a dose of the calendar is still to give until it is recorded, and a wrong line does not count",()=>{
 const calendar=[{vaccine:"BCG",doseNumber:0,dueAgeDays:0},{vaccine:"PENTA",doseNumber:1,dueAgeDays:42}];
 assert.deepEqual(dosesToGive([],[],[],"2026-01-01","2026-12-23"),[]);
 const all=dosesToGive(calendar,[],[],"2026-12-01","2026-12-23");
 assert.deepEqual(all.map(d=>[d.vaccine,d.dueOn,d.late]),[["BCG","2026-12-01",true],["PENTA","2027-01-12",false]]);
 assert.deepEqual(dosesToGive(calendar,[{vaccine:"PENTA",doseNumber:1,errorReason:null}],[{care:"BCG"}],"2026-12-01","2026-12-23"),[]);
 assert.equal(dosesToGive(calendar,[{vaccine:"PENTA",doseNumber:1,errorReason:"wrong child"}],[{care:"BCG"}],null,"2026-12-23")[0].dueOn,null);
});

test("the vaccine migration is the one that was locked, and no vaccine schedule is invented",()=>{
 const f="V1300__m10_child_vaccines_and_growth.sql",sql=read("services/clinical-core/db/migration/"+f).replaceAll("\r\n","\n");
 assert.ok(read("registers/migration-sha256-lock.json").includes(createHash("sha256").update(sql).digest("hex")));
 assert.doesNotMatch(sql,/INSERT INTO \S*maternity_vaccine_calendar/i);
});

test("a restricted specialty asks for its own right",()=>{
 assert.match(read("services/specialty-core/src/main/resources/application.yml"),/restricted-packages: \$\{MEDICURIA_SPECIALTY_RESTRICTED_PACKAGES:PSYCHIATRY\}/);
 assert.ok(read("services/specialty-core/src/main/java/org/medicuria/specialty/SpecialtyApplication.java").includes('"m17:restricted_specialty"'));
});

test("the follow-up is asked for by patient or as the missed list, and nothing else",()=>{
 assert.equal(query("GET","follow-up",new URLSearchParams("state=MISSED&size=100"))?.toString(),"state=MISSED&size=100");
 assert.equal(query("GET","follow-up",new URLSearchParams("programme=OTHER")),null);
 assert.ok(allowed("POST","follow-up")&&allowed("GET","follow-up/"+P)&&allowed("POST","follow-up/"+P+"/entries")&&allowed("POST","follow-up/"+P+"/end"));
 assert.ok(!allowed("POST","follow-up/"+P));
});

test("no job sees the HIV and tuberculosis follow-up until the hospital gives the right; whoever lacks it is told why",()=>{
 const grants=read("deploy/synthetic/init/personas.catalog").split(/\r?\n/).filter(l=>l.includes("programmes:followup:"));
 assert.deepEqual(grants.filter(l=>!l.startsWith("#")).map(l=>l.split("|")[1]),["followupcare"]);
 for(const f of ["job-accounts.catalog","pilot-roles.catalog"])for(const l of read("deploy/synthetic/init/"+f).split(/\r?\n/).filter(x=>x&&!x.startsWith("#")))
  assert.ok(!/programmes:followup:|m17:restricted_specialty/.test(l)&&!(f==="job-accounts.catalog"&&l.includes("followupcare")),l);
 const record=read("apps/web/components/encounters/PatientRecord.tsx");
 assert.match(record,/mayFollowUp\?<PatientFollowUp[^>]*\/>:<FollowUpRefused/);assert.match(record,/!mayRestricted&&/);
 const s=p=>featureStatuses({programmes:{ok:true,permissions:p}})["read.programmeFollowUp"];
 assert.equal(s(["programmes:surveillance:read"]),"role");
 assert.notEqual(s(["programmes:followup:read"]),"role");
 const m=p=>featureStatuses({specialty:{ok:true,permissions:p}})["read.restrictedSpecialty"];
 assert.equal(m(["m17:read"]),"role");assert.notEqual(m(["m17:read","m17:restricted_specialty"]),"role");
});

test("a dialysis, eye, mental health, physiotherapy or dental consultation point reads in both languages",async()=>{
 const {WORDS,knownService}=await import("../apps/web/lib/service-names.ts");
 for(const code of ["DIALYSIS","OPHTHALMOLOGY","PSYCHIATRY","MENTAL_HEALTH","PHYSIOTHERAPY","REHABILITATION","DENTISTRY"]){assert.ok(knownService(code),code);assert.ok(WORDS[code][0]&&WORDS[code][1],code);}
});
