// Who did something is said by name to every member of staff, and the rights given on 25 December 2026. The practitioner register is read by a few jobs
// only, so pharmacy, laboratory, finance and others saw "Staff member, ref. ...". Needs no database, browser or running service.
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,readdirSync} from "node:fs";
import {readStaffNames} from "../apps/web/lib/hr/staff-names.ts";
import {isAllowed} from "../apps/web/lib/hr/proxy-policy.ts";
import * as setup from "../apps/web/lib/clinical/first-day-setup.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const A="11111111-1111-4111-8111-111111111111";

test("the names read gives a name and a job, and nothing else of the staff file",()=>{
 const yaml=read("contracts/openapi/medicuria-m24-hr-v1.yaml"),at=yaml.indexOf("\n  /staff-names:\n"),answer=yaml.slice(at,yaml.indexOf("\n  /",at+5));
 assert.match(yaml,/\n  \/staff-names:\n    get:\n/);assert.match(answer,/additionalProperties: false\n\s+required:\n\s+- userRef\n\s+- displayName\n\s+- role\n/);
 const java=read("services/hr-payroll-core/src/main/java/org/medicuria/hr/ProfileService.java"),from=java.indexOf("public Map<String,Object> names(Actor a)"),body=java.slice(from,java.indexOf("\n }\n",from));
 assert.match(body,/SELECT s\.user_ref,concat_ws\(' ',s\.given_name,s\.family_name\) AS display_name,p\.title AS role "/);
 assert.match(body,/if\(!a\.has\(Perm\.STAFF_READ\)\)a\.require\(Perm\.SELF_PROFILE\);/);
 assert.doesNotMatch(body,/phone|department|staff_number|s\.id,/);
 assert.equal(isAllowed("GET","staff-names"),true);assert.equal(isAllowed("POST","staff-names"),false);
});
test("a failed or strange answer is an empty list, never a wrong name",async()=>{
 const get=(status,body)=>async()=>({status,body});
 assert.deepEqual(await readStaffNames(get(200,{items:[{userRef:A,displayName:" Ama Test ",role:"Nurse"},{userRef:A,displayName:""},{displayName:"No account"},null]})),[{userRef:A,displayName:"Ama Test",role:"Nurse"}]);
 for(const g of [get(403,{items:[{userRef:A,displayName:"x"}]}),get(200,{}),async()=>{throw new Error("offline");}])assert.deepEqual(await readStaffNames(g),[]);
});
test("no page looks a name up in the practitioner register alone",()=>{
 const base=new URL("../apps/web/components/",import.meta.url),alone=[];
 for(const f of readdirSync(base,{recursive:true})){const file=String(f).replaceAll("\\","/");if(!/\.tsx?$/.test(file)||file==="notes/use-staff-names.ts")continue;
  const s=readFileSync(new URL(file,base),"utf8");if(!s.includes("use-staff-names"))continue;
  if(/\.people\.find\((\w+) ?=> ?\1\.practitionerId\.toLowerCase\(\) ?=== ?[^;\n]*\)\?\.displayName ?\?\? ?(?!.*directory)/.test(s))alone.push(file);}
 assert.deepEqual(alone,[],"use colleague() or staffName() of notes/use-staff-names");
 // The names never enter a list a person chooses from: only registered practitioners are offered.
 assert.match(read("apps/web/components/notes/use-staff-names.ts"),/others:named\.map/);
});
test("transport learns who a patient is and nothing more",()=>{
 const java=read("services/clinical-core/src/main/java/org/medicuria/registration/PatientIdentityJdbc.java");
 assert.match(java,/boolean details=a\.capabilities\(\)\.contains\("patient:read"\);if\(!details\)need\(a,NAMES\);/);
 for(const f of ['"dateOfBirth",!details||','"estimatedAgeYears",!details||','"administrativeSex",details?'])assert.ok(java.includes(f),f);
 const jobs=JSON.parse(read("apps/workforce-mobile/src/medicuria/jobRights.generated.json"));
 for(const job of ["jobtransportofficer","jobdriverambulancecrew"]){assert.ok(jobs[job].rights.includes("patient:names"),job);assert.ok(!jobs[job].rights.includes("patient:read"),job);}
});
test("the rights of 25 December stand in the catalogue, the edited jobs, the undo file and the phone list alike",()=>{
 const sql=read("services/identity/db/job_roles_added_rights_v2.sql"),undo=read("services/identity/undo/U_job_roles_added_rights_v2_2026-12-25.sql"),pilot=read("deploy/synthetic/init/pilot-roles.catalog");
 const phone=JSON.parse(read("apps/workforce-mobile/src/medicuria/jobRights.generated.json")),codes=new Map(read("deploy/synthetic/init/job-access.catalog").split("\n").filter(l=>/^job/.test(l)).map(l=>[l.split("|")[1],l.split("|")[0]]));
 const rows=t=>[...t.matchAll(/\('(JOB_[A-Z_]+)',ARRAY\[([^\]]*)\]\)/g)].map(m=>[m[1],m[2]]);
 assert.equal(rows(sql).length,13);assert.deepEqual(rows(undo),rows(sql));
 for(const [code,list] of rows(sql)){assert.ok(codes.has(code),code);for(const r of list.replaceAll("'","").split(",")){assert.ok(phone[codes.get(code)].rights.includes(r),code+" "+r);assert.ok(pilot.includes(r),r);}}
 // Everyone who treats a patient reads the allergies from the catalogue, which every release applies again; the first installation's list is applied once.
 const people=new Map(read("deploy/synthetic/init/job-accounts.catalog").split("\n").filter(l=>/^job/.test(l)).map(l=>[l.split("|")[0],l.split("|")[2].split(";")[0].split(",")]));
 for(const [j,p] of people)people.set(j,p.flatMap(x=>people.get(x)??[x]));
 const may=new Set(pilot.split("\n").filter(l=>/^[a-z]+\|clinical\|/.test(l)&&l.split("|")[3].split(",").includes("allergy:read")).map(l=>l.split("|")[0]));
 for(const j of ["jobsurgeon","jobanaesthetist","jobtheatrenurse","jobnurse","jobtriagenurse","jobwardmanager","jobdoctor","jobspecialistdoctor"])assert.ok(people.get(j).some(p=>may.has(p)),j);
 assert.ok(may.has("midwife"));
 // Nothing that decides money is among them. One approval is: the director approves staff files (m24:staff_approve), and only the director gets it here.
 assert.deepEqual(rows(sql).filter(([,l])=>l.includes("m24:staff_approve")),[["JOB_HOSPITAL_DIRECTOR","'m24:staff_approve','m32:disclosure_account'"]]);
 assert.doesNotMatch(rows(sql).join().replace("m24:staff_approve",""),/approve|settle|post|submit|decide/);
 const hash=createHash("sha256").update(sql).digest("hex");assert.ok(read("services/identity/db/MANIFEST.sha256").includes(hash+" identity owner job_roles_added_rights_v2.sql"));
 for(const f of ["deploy/synthetic/init/identity-init.sh",".github/workflows/staff-signin-ci.yml"])assert.match(read(f),/ job_roles_added_rights_v2 /,f);
});
test("the first-day page names what is set up elsewhere, in both languages",()=>{
 assert.deepEqual(setup.LINKS.map(l=>l.id),["kitchen-codes","blood-bank","theatre"]);
 for(const l of setup.LINKS)for(const w of [l.title,l.text,l.proposer,l.approver])assert.ok(w.en&&w.fr,l.id);
 const feed=setup.proposal(setup.ITEMS.find(i=>i.id==="kitchen-feed"),{},{});assert.equal(feed.path,"/api/allergies/config/M07_FEED_POLICY");assert.deepEqual(feed.content.includeTypes,["allergy","intolerance"]);
 // The addresses open the page at the right place.
 assert.match(read("apps/web/components/app-shell/TabbedScreenStack.tsx"),/get\("part"\)/);assert.match(read("apps/web/components/surgery-and-theatre/M14Workbench.tsx"),/get\("view"\)==="settings"/);
});
test("content approvals: a part nobody submitted is a line, not a button that is switched off",()=>{
 const s=read("apps/web/components/content/Governance.tsx");assert.doesNotMatch(s,/disabled=\{!x\.submissionId\}/);assert.match(s,/return x\.submissionId\?<button/);
});
