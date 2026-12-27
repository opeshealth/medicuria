// One list of synthetic personas. deploy/synthetic/init/personas.catalog names every persona of the stack; init/secrets.sh stays the only
// source of grants for the rows marked "existing". Each persona has a sign-in card (or is named in NO_SIGN_IN), and the role menu the
// server picks for it follows the server-confirmed persona or its permissions, never its display name.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {DEMO_ROLES,NO_SIGN_IN} from "../apps/web/lib/demo-login.mjs";
import {profileFromPersona,profileFromPermissions} from "../apps/web/lib/app-shell/role-profile.mjs";
import roleNav from "../apps/web/lib/app-shell/role-nav.json" with {type:"json"};

const root=new URL("../",import.meta.url);
// Effective permissions per synthetic persona, as secrets.sh + personas.catalog + pilot-roles.catalog (pilot roles on) produce them.
function syntheticPersonas(root){
 const read=p=>readFileSync(new URL(p,root),"utf8");
 const seed=read("deploy/synthetic/init/secrets.sh");
 const vars={};
 for(const m of seed.matchAll(/^([A-Z][A-Z0-9_]*)="([^"$]*)"$/gm))vars[m[1]]=m[2];
 const aud={OPS:"operations",PHARM:"pharmacy",CLIN:"clinical",PRIV:"privacy"};
 const personas=new Map();
 const block=seed.slice(seed.indexOf('cat > "$OUT/issuer/personas.txt" <<PERS'),seed.indexOf("\nPERS\n"));
 for(const line of block.split("\n").slice(1)){
  const f=line.split("|");if(f.length<7)continue;
  const ents={};
  for(const e of f.slice(6).join("|").split(";")){
   const [a,v=""]=e.split("=");
   const name=a.startsWith("$")?aud[a.slice(1)]:a.replace("medicuria-synthetic-","");
   const perms=v.startsWith("$")?(vars[v.slice(1)]??""):v;
   ents[name]=[...(ents[name]??[]),...perms.split(",").filter(Boolean)];
  }
  personas.set(f[0],{key:f[0],label:f[1],actor:f[2],ents,source:"secrets.sh"});
 }
 for(const l of read("deploy/synthetic/init/personas.catalog").split("\n")){
  if(!l||l.startsWith("#"))continue;const f=l.split("|");
  if(f[3]==="existing"||personas.has(f[1]))continue;
  personas.set(f[1],{key:f[1],label:f[2],actor:null,ents:{[f[3]]:(f[4]??"").split(",").filter(Boolean)},source:"personas.catalog"});
 }
 // Clinical roster: grants written by secrets.sh, keyed by the actor variable.
 const roster={};
 for(const m of seed.matchAll(/^grant\.\d+\.actor=(\$[A-Z]+)\ngrant\.\d+\.tenant=.*\ngrant\.\d+\.facility=.*\ngrant\.\d+\.capabilities=(.*)$/gm))roster[m[1]]=m[2].split(",");
 const table=seed.slice(seed.indexOf("done <<EOF3"),seed.indexOf("\nEOF3\n",seed.indexOf("done <<EOF3")));
 for(const line of table.split("\n").slice(1)){const f=line.split("|");if(f.length===3)roster[f[0]]=[...f[2].split(","),"patient:read","patient:view","facility:view"];}
 for(const p of personas.values())if(p.actor&&roster[p.actor]){p.ents.clinical=[...(p.ents.clinical??[]),...roster[p.actor]];}
 const org=personas.get("orgeditor");if(org&&roster.$ORGEDITOR)org.ents.clinical=[...(org.ents.clinical??[]),...roster.$ORGEDITOR];
 // Pilot roles (MEDICURIA_SYNTHETIC_PILOT_ROLES=1).
 for(const l of read("deploy/synthetic/init/pilot-roles.catalog").split("\n")){
  if(!l||l.startsWith("#"))continue;const [key,a,,extra]=l.split("|");const p=personas.get(key);if(!p)continue;
  p.ents[a]=[...new Set([...(p.ents[a]??[]),...extra.split(",").filter(Boolean)])];
 }
 for(const p of personas.values())p.permissions=new Set(Object.values(p.ents).flat());
 return personas;
}

const read=p=>readFileSync(new URL(p,root),"utf8").replace(/\r\n/g,"\n");
const personas=syntheticPersonas(root);
const seed=read("deploy/synthetic/init/secrets.sh");
const heredoc=seed.slice(seed.indexOf('cat > "$OUT/issuer/personas.txt" <<PERS'),seed.indexOf("\nPERS\n")).split("\n").slice(1).map(l=>l.split("|")).filter(f=>f.length>=7);
const catalog=read("deploy/synthetic/init/personas.catalog").split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));
const pilot=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));

test("personas.catalog names every persona of secrets.sh; secrets.sh alone holds the grants of the existing ones",()=>{
 const listed=new Map(catalog.map(f=>[f[1],f]));
 // A persona serving two modules may be listed once per module; its rows never disagree on where its grants live.
 for(const f of catalog)assert.equal(listed.get(f[1])[3],f[3],f[1]+" rows agree");
 for(const f of heredoc){
  const row=listed.get(f[0]);
  assert.ok(row,f[0]+" is listed in personas.catalog");
  assert.equal(row[3],"existing",f[0]+" is defined by secrets.sh, so its catalog row is marked existing");
  // A copy of the grants in the catalog is documentation only, and may never claim more than secrets.sh gives.
  const held=new Set(Object.values(personas.get(f[0]).ents).flat());
  for(const p of (row[4]??"").split(",").filter(Boolean))assert.ok(held.has(p),f[0]+": "+p+" is not granted by secrets.sh");
 }
 for(const f of catalog)if(f[3]==="existing")assert.ok(heredoc.some(h=>h[0]===f[1])||seed.includes("\n"+f[1]+"|"),f[1]+" is marked existing but secrets.sh does not define it");
});

test("every persona has a sign-in card, or is named as one without",()=>{
 const carded=new Set(DEMO_ROLES.map(r=>r.persona));
 for(const key of personas.keys())assert.ok(carded.has(key)||Object.hasOwn(NO_SIGN_IN,key),key);
 for(const r of DEMO_ROLES){
  assert.ok(personas.has(r.persona),r.id+": unknown persona "+r.persona);
  assert.ok(r.en&&r.fr&&r.en!==r.id,r.id+" has EN and FR labels");
  if(!r.portal)assert.ok(roleNav.roles[r.menu],r.id+": menu "+r.menu+" exists");
 }
});

test("the menu follows the confirmed persona, and the granted permissions lead to the same menu",()=>{
 // The shared clinician account has three cards; the issuer-signed demo role picks the emergency and specialty menus.
 const SHARED=new Set(["emergency-physician","specialty-physician"]);
 const CLAIM_ONLY=new Set(["midwife"]);
 const first=new Map();for(const r of DEMO_ROLES)if(!r.portal&&!first.has(r.persona))first.set(r.persona,r);
 for(const [persona,card] of first){
  assert.equal(profileFromPersona({medicuria_persona:persona}),card.menu,persona+" by persona claim");
  // The midwife holds the same permissions as the ward nurse (drawing 3); only the confirmed persona sends her to the drawn maternity menu (drawing 14).
  if(!CLAIM_ONLY.has(persona))assert.equal(profileFromPermissions([...personas.get(persona).permissions]),card.menu,persona+" by granted permissions");
 }
 for(const r of DEMO_ROLES)if(SHARED.has(r.id))assert.notEqual(r.menu,first.get(r.persona).menu,r.id+" has its own menu");
});

// The owner, 24 December 2026: no register is closed to the director. The reading rights must never turn the menu into another job's.
test("the director, the acting director and the deputy keep their own menu with every register open to them",()=>{
 const members=readFileSync(new URL("deploy/synthetic/init/job-accounts.catalog",root),"utf8").split(/\r?\n/).find(l=>l.startsWith("jobhospitaldirector|")).split("|")[2].split(/[;,]/).filter(Boolean);
 const installed=new Set(members.flatMap(m=>[...personas.get(m).permissions]));
 assert.equal(profileFromPermissions([...installed]),"R38","the installed director job");
 for(const [who,menu] of [["hospitaldirector","R38"],["actingdirector","R38A"],["deputydirector","R38D"]])assert.equal(profileFromPermissions([...personas.get(who).permissions]),menu,who);
 const registers=["m14:read","m15:read","m16:read","m17:read","m18:read","m20:read","m25:read","m26:order_read","m27:read","m30:formulary_read","m36:read","m38:sync_read","authority:read","death:mortuary_read"];
 for(const who of ["hospitaldirector","actingdirector"])for(const right of registers)assert.ok(personas.get(who).permissions.has(right),who+" reads "+right);
 // The medical record of a named patient is not part of the order.
 for(const who of ["hospitaldirector","actingdirector"])for(const right of ["patient:read","patient:search","note.read","observation.read","lab:read","diagnosis:read","allergy:read","medication:read","statistics:detail","programmes:followup:read","m17:restricted_specialty","m24:confidential_read"])assert.ok(!personas.get(who).permissions.has(right),who+" "+right);
 // Reading never brings the change with it.
 for(const who of ["hospitaldirector","actingdirector"])for(const right of ["m02:waitlist","m14:readiness","m14:checklist","m15:issue","m25:dispatch","m27:release","m36:manage"])assert.ok(!personas.get(who).permissions.has(right),who+" "+right);
});

test("grants that must stay split or narrow",()=>{
 const has=(k,p)=>personas.get(k).permissions.has(p);
 assert.ok(!has("hospitaldirector","statistics:detail"),"the director reads aggregate statistics only");
 assert.ok(!has("orgeditor","m28:stat_submit")&&!has("orgeditor","m28:stat_reopen"),"the hospital settings editor does not submit statistics");
 assert.ok(!(has("statsubmitter","m28:stat_submit")&&has("statsubmitter","m28:stat_approve")),"statistics submitter never approves");
 assert.ok(!(has("theatreconfigmaker","m14:configure")&&has("theatreconfigmaker","m14:configure_approve")),"theatre configuration maker never approves");
 assert.ok(!(has("theatreconfigchecker","m14:configure")&&has("theatreconfigchecker","m14:configure_approve")),"theatre configuration approver never proposes");
 // A payer authorization: who drafts the request never records the payer's decision.
 // The finance manager records it (24 December 2026). The service also refuses whoever drafted or submitted that very request.
 for(const [k,p] of personas)assert.ok(!(p.permissions.has("m20:auth_request")&&p.permissions.has("m20:auth_record")),k+": payer request and decision");
 // Since 27 December 2026 a hospital may decide otherwise for its own staff (insurer_agreement_second_person). It ships with two people, and without an
 // approved decision both the service and the database refuse the person who drafted or submitted the request.
 const insurer=read("services/insurance-core/src/main/java/org/medicuria/insurance/InsuranceStore.java"),v1301=read("services/insurance-core/db/migration/V1301__m20_insurance_pages_follow_the_one_person_settings.sql");
 assert.match(insurer,/AGREEMENT="insurer_agreement_second_person"/);assert.match(insurer,/alone\(a,AGREEMENT,au\.get\("submitted_by"\),au\.get\("created_by"\)\);/);
 assert.match(insurer,/if\(!Arrays\.asList\(first\)\.contains\(a\.id\(\)\)\)return false;\s*if\(!onePerson\(a,setting\)\)throw new Problem\("independent_checker_required"\);/);
 assert.match(v1301,/SELECT COALESCE\(\(SELECT NOT c\.value [\s\S]*?c\.setting_key=setting AND c\.status='APPROVED' ORDER BY c\.decided_at DESC LIMIT 1\),false\)/);
 for(const first of ["submitted_by","created_by"])assert.match(v1301,new RegExp("decided_by<>"+first+" OR single_person_allowed"),first);
 const choice=JSON.parse(read("registers/facility-settings.d/money-second-person.json")).find(s=>s.key==="insurer_agreement_second_person");
 assert.equal(choice.default,true,"ships with two people");assert.equal(choice.approval,"two-person","and one person alone cannot change that");
 // The same for every job, and one job can record the decision. The head of insurance (members after the semicolon) also decides for colleagues.
 const jobs=read("deploy/synthetic/init/job-accounts.catalog").split("\n").filter(l=>/^job/.test(l)).map(l=>l.split("|")).map(l=>[l[0],l[2].split(";")[0].split(",")]);
 const holds=(members,x)=>members.some(k=>personas.get(k)?.permissions.has(x));
 for(const [job,members] of jobs)assert.ok(!(holds(members,"m20:auth_request")&&holds(members,"m20:auth_record")),job+": payer request and decision");
 assert.ok(jobs.some(([job,members])=>job==="jobfinancemanager"&&holds(members,"m20:auth_record")),"the finance manager records the payer's decision");
 // Workflow steps that need a holder.
 for(const perm of ["m21:close","m22:reorder","m25:dispatch","m25:cancel","m25:escalate","m25:cost","m24:gate_record","m14:receive"])
  assert.ok([...personas.values()].some(p=>p.permissions.has(perm)),perm+" has a holder");
 // Identity-only clinical grants: find and read a patient, nothing else (every job may also report an incident and read their own reports).
 for(const [key,aud,scope,extra] of pilot)if(aud==="clinical"&&/^(privacy|directive|audit|iomt|device|programmes|coverage|finance|surveillance)/.test(key)){
  assert.equal(scope,"care",key);assert.deepEqual(extra.split(",").filter(x=>!/^incident:(report|read)$/.test(x)&&!(key==="privacyreviewer"&&["attachment:withdraw-consent","record:restrict"].includes(x))).sort(),["patient:read","patient:search"],key);
 }
});

test("PERSONAS.md is exactly what persona-table.cjs writes; a clinical roster grant of a catalogue persona is read from secrets.sh",()=>{
 // The every-screen browser job starts with this check, and that job is path-filtered: a hand edit of the generated table has to fail here first.
 const run=spawnSync(process.execPath,[fileURLToPath(new URL("deploy/synthetic/e2e/persona-table.cjs",root)),"--check"],{encoding:"utf8"});
 assert.equal(run.status,0,run.stderr||run.stdout);
 const table=read("deploy/synthetic/PERSONAS.md");
 const rowOf=key=>table.split("\n").find(l=>l.includes("| `"+key+"` |"))??"";
 for(const [key,grant] of [["queuedisplay",92],["gateattendant",91],["orgeditor",90]]){
  const caps=seed.match(new RegExp("^grant\\."+grant+"\\.capabilities=(.*)$","m"))[1].split(",").join(", ");
  assert.ok(seed.includes("grant."+grant+".actor=$"+key.toUpperCase()+"\n"),key+" holds roster grant "+grant);
  assert.ok(rowOf(key).endsWith("clinical roster grant in init/secrets.sh (no patient scope): "+caps+" |"),key+": "+rowOf(key));
 }
 // Hand-written notes live beside the generated table, which links them.
 assert.ok(table.includes("](PERSONAS-NOTES.md)"));
 assert.ok(read("deploy/synthetic/PERSONAS-NOTES.md").includes("## Directed nursing tasks"));
});
