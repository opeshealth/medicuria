// Owner decision 18 December 2026: the Doctor and Specialist doctor jobs open the health programmes (drawing 19, clinician), at the level of R52.
// A job without the grant stays refused. Row-level and facility checks stay in the programmes service.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";

const lines=f=>fs.readFileSync(new URL("../deploy/synthetic/init/"+f,import.meta.url),"utf8").split(/\r?\n/).filter(l=>l&&!l.startsWith("#"));
const jobs=Object.fromEntries(lines("job-accounts.catalog").map(l=>{const [k,,m]=l.split("|");return [k,m.replace(";",",").split(",").filter(Boolean)];}));
const personas=Object.fromEntries(lines("personas.catalog").map(l=>{const p=l.split("|");return [p[1],{aud:p[3],perms:(p[4]??"").split(",")}];}));
const nav=JSON.parse(fs.readFileSync(new URL("../apps/web/lib/app-shell/job-nav.json",import.meta.url),"utf8"));
/** Every programmes permission a job's members hold (members may be earlier jobs). */
function programmePerms(job,seen=new Set()){
 if(seen.has(job))return [];seen.add(job);
 return (jobs[job]??[]).flatMap(m=>jobs[m]?programmePerms(m,seen):personas[m]?.aud==="programmes"?personas[m].perms:[]);
}
const malariaLink=menu=>nav.roles[menu].groups.some(g=>(g.links??[]).some(l=>l.href.startsWith("/workforce/programmes/malaria")));

test("Doctor and Specialist doctor hold the programme clinician grant and see the malaria menu",()=>{
 for(const [job,menu] of [["jobdoctor","JOB-DOCTOR"],["jobspecialistdoctor","JOB-SPECIALISTDOCTOR"]]){
  const perms=programmePerms(job);
  assert.ok(perms.includes("programmes:surveillance:read"),job);
  assert.equal(featureStatuses({programmes:{ok:true,permissions:perms}}).programmes,"available",job);
  assert.ok(malariaLink(menu),menu);
 }
});

test("A job without the grant is still refused programmes",()=>{
 const perms=programmePerms("jobcashier");
 assert.deepEqual(perms,[]);
 assert.equal(featureStatuses({programmes:{ok:true,permissions:perms}}).programmes,"role");
 assert.ok(!malariaLink("JOB-CASHIER"));
});
