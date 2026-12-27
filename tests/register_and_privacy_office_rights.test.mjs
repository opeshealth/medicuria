/**
 * The privacy office's lists ask for a right of that office, and the administration registers for a right to keep them. The rights each service asks for are read
 * from its source and compared with what each hospital job holds in the role catalogues, so a job is not added or lost unseen. Needs no database.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const lines=f=>read("deploy/synthetic/init/"+f).split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith("#"));
/** Rights of every job account: what its member accounts hold together. A name with 2 at the end is the colleague who also heads the department. */
function jobs(){
 const held=new Map(),out=new Map(),add=(k,text)=>{const s=held.get(k)??new Set();for(const p of text.match(/[a-z0-9_]+[:.][A-Za-z0-9_.]+/g)??[])s.add(p);held.set(k,s);};
 for(const f of ["personas.catalog","pilot-roles.catalog"])for(const l of lines(f)){const x=l.split("|");add(/^M\d\d$/.test(x[0])?x[1]:x[0],x.at(-1));}
 for(const l of lines("job-accounts.catalog")){
  const [key,,members]=l.split("|"),[own,head=""]=members.split(";");
  for(const [k,m] of [[key,own],[key+"2",own+","+head]])out.set(k,new Set(m.split(",").flatMap(n=>[...(held.get(n)??[]),...(out.get(n)??[])])));
 }
 return out;
}
const rightsIn=(source,name)=>{const at=source.match(new RegExp(name+"=Set\\.of\\(([^;]*?)\\);"));assert.ok(at,name);return [...at[1].matchAll(/"([^"]+)"/g)].map(m=>m[1]);};
const both=names=>names.flatMap(n=>[n,n+"2"]).sort();

test("only the jobs of the privacy office, the records officer and the director read the office's lists",()=>{
 const rules=read("services/privacy-core/src/main/java/org/medicuria/privacy/Rules.java"),store=read("services/privacy-core/src/main/java/org/medicuria/privacy/PrivacyStore.java");
 const office=rightsIn(rules,"OFFICE");
 // The rights of a desk, and of the reader, never open the lists.
 for(const p of ["m32:read","m32:directive_create","m32:care_consent_record","m32:consent_followup_open"])assert.ok(!office.includes(p),p);
 assert.ok(!office.includes("SETTINGS")&&!office.includes("m32:settings_manage"),"nor does the right for the settings alone");
 const readers=[...jobs()].filter(([,s])=>s.has("m32:read")&&office.some(p=>s.has(p))).map(([k])=>k).sort();
 assert.deepEqual(readers,both(["jobhospitaldirector","jobmedicalrecordsofficer","jobprivacyandauditofficer"]));
 assert.match(store,/if\("retention_policies"\.equals\(table\)\)actor\.requireSetting\("m32:read"\);\s*else if\("directives"\.equals\(table\)\)actor\.requireConsentList\(\);\s*else actor\.requireOffice\(\);/);
 // The consents of the whole hospital: the same jobs, so no desk and no doctor.
 const checkers=rightsIn(rules,"CONSENT_CHECKERS");
 assert.deepEqual([...jobs()].filter(([,s])=>s.has("m32:read")&&[...office,...checkers].some(p=>s.has(p))).map(([k])=>k).sort(),readers);
 // The web and the phone name the same rights as the service.
 const phone=read("apps/workforce-mobile/src/medicuria/permissions.ts").match(/PRIVACY_OFFICE[^=]*= \[([^\]]*)\]/)[1];
 assert.deepEqual([...phone.matchAll(/'([^']+)'/g)].map(m=>m[1]).sort(),[...office].sort());
 for(const p of [...office,"m32:read","m32:directive_create","m32:care_consent_record"])
  assert.equal(featureStatuses({privacy:{ok:true,permissions:[p]}})["read.privacyOffice"],office.includes(p)?"available":"role",p);
 assert.match(store,/breaches\(Actor actor,UUID id\)\{\s*actor\.requireOffice\(\);/);
});
test("the doctor and the receptionist still read the consents of the patient in front of them",()=>{
 const store=read("services/privacy-core/src/main/java/org/medicuria/privacy/PrivacyStore.java");
 assert.match(store,/if\(subject==null\)return listing\(actor,"directives",limit,offset,status\);\s*actor\.require\("m32:read"\);/);
 const all=jobs();for(const j of both(["jobdoctor","jobspecialistdoctor","jobreceptionist"]))assert.ok(all.get(j).has("m32:read"),j);
 assert.match(read("apps/web/components/attachments/NoteAttachments.tsx"),/directives\?limit=100&status=ACTIVE&subjectRef=/);
 // The consent form stays where only the hospital's list is refused, and a complaint at the desk goes to the governance service, not to these lists.
 assert.match(read("apps/web/components/privacy/PrivacyWorkbench.tsx"),/\(status==="ready"\|\|formOnly\)&&screen==="M32-S02"/);
 assert.match(read("apps/web/components/dashboards/office/RegisterComplaint.tsx"),/govPost\("complaints"/);
});
test("the jobs that keep the administration registers keep them; amending a document is not enough",()=>{
 const records=read("services/operations-core/src/main/java/org/medicuria/operations/AdminRecordStore.java"),steps=read("services/operations-core/src/main/java/org/medicuria/operations/AdminStepStore.java");
 const keepers=rightsIn(records,"KEEPERS"),all=[...jobs()].filter(([,s])=>s.has("m31:amend"));
 assert.deepEqual(all.filter(([,s])=>keepers.some(p=>s.has(p))).map(([k])=>k).sort(),both(["jobitadministrator","jobmedicalrecordsofficer"]));
 assert.deepEqual(all.filter(([,s])=>!keepers.some(p=>s.has(p))).map(([k])=>k).sort(),both(["jobdoctor","jobspecialistdoctor","jobsurgeon"]));
 assert.match(records,/correct\([^)]*\)\{\s*requireKeeper\(a\);/);
 assert.match(steps,/contains\("m33:access_review"\)\)\)AdminRecordStore\.requireKeeper\(a\);/);
});
