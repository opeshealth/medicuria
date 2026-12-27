// Who changes and approves the hospital's pay and staff settings: Human Resources, the hospital director and the hospital
// administrator (whose persona the IT administrator's job holds). The rule of the HR service is read from its
// source and tried with the rights each job really holds, on a new installation and with the first rights of an older one.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {whoChanges} from "../apps/web/lib/facility-configuration/setting-rights.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const HR="services/hr-payroll-core/src/main/java/org/medicuria/hr/";
const domain=read(HR+"domain/Domain.java"),settings=read(HR+"FacilitySettings.java");
const body=domain.match(/public boolean managesHrSettings\(\)\{\s*return ([^;]+);/)?.[1];
/** The Java condition, evaluated with a set of rights. */
const may=rights=>{
 assert.match(body,/^(?:has\(Perm\.[A-Z_]+\)|\|\||&&|[()\s])+$/,"only rights joined by and/or");
 const has=name=>{const right=domain.match(new RegExp("\\b"+name+'="([^"]+)"'))?.[1];assert.ok(right,name);return rights.includes(right);};
 return Function("has","return "+body.replace(/Perm\.([A-Z_]+)/g,'"$1"'))(has);
};
const phone=JSON.parse(read("apps/workforce-mobile/src/medicuria/jobRights.generated.json")),jobs={};
(function walk(o,key){if(!o||typeof o!=="object")return;if(Array.isArray(o.rights)){jobs[key]=o.rights;return;}for(const [k,v] of Object.entries(o))walk(v,k);})(phone,"");

test("Human Resources, the directors and the administrators change the settings, and no other job does",()=>{
 const holders=Object.keys(jobs).filter(k=>may(jobs[k])).sort();
 assert.deepEqual(holders,["actingdirector","hospitalreviewer","hospitalreviewer2","jobhospitaldirector","jobhospitaldirector2","jobhrofficer","jobhrofficer2","jobitadministrator","jobitadministrator2"].concat(Object.keys(jobs).filter(k=>/^hospitalreviewer[345]$/.test(k))).sort());
 assert.ok(Object.keys(jobs).length>70,"every job was tried");
 // The administrators do it by a right that opens nothing else: no pay, no roster, no payroll work.
 for(const k of ["hospitalreviewer","jobitadministrator"]){
  assert.ok(jobs[k].includes("m24:settings_manage"),k);
  assert.deepEqual(jobs[k].filter(r=>/^m24:(rules|payroll|roster|payment|comp|confidential|reconcile|staff_approve|staff_private|leave)/.test(r)),[],k);
 }
});
test("the first rights of the HR officer, before any later release added one, are enough",()=>{
 const line=read("deploy/synthetic/init/secrets.sh").match(/^HRM="([^"]+)"$/m)[1].split(",");
 assert.ok(may(line));
 assert.ok(may(["m24:department_head_manage"]),"the director of an installation where staff approval was not added yet");
});
test("two other jobs together do not add up to Human Resources",()=>{
 const others=Object.keys(jobs).filter(k=>!may(jobs[k]));
 for(const a of others)for(const b of others)assert.ok(!may([...jobs[a],...jobs[b]]),a+" + "+b);
});
test("the service asks for that rule on a change, on a decision and in the answer, and never lets the proposer decide",()=>{
 assert.equal(settings.match(/a\.requireHrSettings\(\);/g)?.length,2);
 assert.equal(settings.match(/a\.managesHrSettings\(\)/g)?.length,2);
 assert.ok(!settings.includes("ROSTER_MANAGE"));
 assert.match(settings,/if\(a\.id\(\)\.equals\(p\.getFirst\(\)\.get\("proposedBy"\)\)\)throw new Violation\("approver_must_be_independent"\);/);
 assert.match(read("services/hr-payroll-core/db/migration/V009__m24_two_person_settings.sql"),/setting_proposal_independent CHECK\(decided_by IS NULL OR decided_by<>proposed_by\)/);
});
test("rosters keep their own rights: the planner, and a head for the own department",()=>{
 const departments=read(HR+"DepartmentService.java");
 assert.match(departments,/if\(a\.has\(Perm\.ROSTER_MANAGE\)\)return "HR";\n {2}return of\(leads\(db,a\.id\(\)\),department\)/);
 assert.match(settings,/public Map<String,Object> view\(Actor a\)\{if\(!a\.has\(Perm\.SETTINGS_MANAGE\)\)a\.require\(Perm\.ROSTER_READ\);/,"the roster page still reads its values");
});
test("the pay settings page follows the service's word and says who changes them, in both languages",()=>{
 const page=read("apps/web/components/hr/pay/Misc.tsx");
 assert.match(page,/setMayEdit\(r\.data\?\.canEdit===true\)/);
 assert.match(page,/reason=\{mayEdit===false\?whoChanges\("m24:rules_manage",lang\)/);
 assert.match(whoChanges("m24:rules_manage","en"),/human resources or the hospital director/);
 assert.match(whoChanges("m24:rules_manage","fr"),/les ressources humaines ou la direction de l’hôpital/);
 const all=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")),list=Array.isArray(all)?all:all.settings;
 // The shift templates belong to the roster page, not to this list.
 assert.deepEqual(list.filter(s=>s.permission==="m24:roster_manage").map(s=>s.key),["m24.shiftTemplates"]);
});
