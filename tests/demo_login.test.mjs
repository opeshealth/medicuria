import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,statSync} from "node:fs";
import {DEMO_ROLES,SYNTHETIC_ISSUER,demoLoginEnabled,demoRole} from "../apps/web/lib/demo-login.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const enabled={MEDICURIA_DEMO_LOGIN:"true",MEDICURIA_OPS_OIDC_ISSUER:SYNTHETIC_ISSUER};
// Every persona line of the synthetic seed: key -> {label, entitlements by audience}.
const seed=read("deploy/synthetic/init/secrets.sh");
const personas=new Map(seed.split("\n").filter(l=>/^[a-z]+\|SYNTHETIC [^|]*\|\$[A-Z]+\|\$TENANT\|\$FACILITY\|\$CELL\|/.test(l)).map(l=>{
 const f=l.trim().split("|");return [f[0],{label:f[1],ents:f[6].split(";")}];
}));
// Catalogue personas are written to the issuer by secrets.sh at seed time, with the same fields.
for(const l of read("deploy/synthetic/init/personas.catalog").split("\n")){
 const f=l.trim().split("|");if(l.startsWith("#")||f.length<5||f[3]==="existing"||personas.has(f[1]))continue;
 personas.set(f[1],{label:f[2],ents:["medicuria-synthetic-"+f[3]+"="+f[4]]});
}
const held=p=>p.ents.flatMap(e=>e.split("=")[1]?.split(",").filter(Boolean)??[]);

test("demo panel is off by default and with a partial configuration",()=>{
 assert.equal(demoLoginEnabled({}),false);
 assert.equal(demoLoginEnabled({MEDICURIA_OPS_OIDC_ISSUER:SYNTHETIC_ISSUER}),false);
 assert.equal(demoLoginEnabled({MEDICURIA_DEMO_LOGIN:"true"}),false);
 for(const v of ["1","TRUE","yes"," true"])assert.equal(demoLoginEnabled({...enabled,MEDICURIA_DEMO_LOGIN:v}),false);
 assert.equal(demoLoginEnabled(enabled),true);
});
test("production configuration is refused even with the flag set",()=>{
 for(const issuer of ["https://idp.hospital.example","https://oidc-synthetic.test.attacker.example","http://oidc-synthetic.test"])
  assert.equal(demoLoginEnabled({...enabled,MEDICURIA_OPS_OIDC_ISSUER:issuer}),false,issuer);
 assert.equal(demoLoginEnabled({...enabled,MEDICURIA_OIDC_ISSUER:"https://idp.hospital.org/realms/x"}),false);
});
test("only deploy/synthetic sets the flag",()=>{
 const hits=[];
 const walk=d=>{for(const n of readdirSync(new URL("../"+d,import.meta.url))){
  const p=d+"/"+n;
  if(statSync(new URL("../"+p,import.meta.url)).isDirectory())walk(p);
  else if(read(p).includes("MEDICURIA_DEMO_LOGIN"))hits.push(p);
 }};
 walk("deploy");
 assert.deepEqual(hits,["deploy/synthetic/compose.e2e.yaml"]);
});
test("server routes re-check the gate and demo sign-in is POST, same-origin",()=>{
 const start=read("apps/web/app/api/operations/auth/demo-start/route.ts");
 assert.match(start,/if\(!demoLoginEnabled\(process\.env\)\)return NextResponse\.json\(\{error:"demo_login_disabled"\},\{status:404\}\)/);
 assert.match(start,/opsCheckOrigin/);
 assert.doesNotMatch(start,/export async function GET/);
 assert.match(read("apps/web/app/api/operations/auth/callback/route.ts"),/demoLoginEnabled\(process\.env\)\?demoRole/);
 assert.doesNotMatch(read("apps/web/app/api/operations/auth/start/route.ts"),/login_hint|persona|demo/i);
 assert.match(read("apps/web/app/login/page.tsx"),/const demo=demoLoginEnabled\(process\.env\)/);
});
test("the requested role cards exist, each mapped to one distinct seeded persona",()=>{
 assert.deepEqual(DEMO_ROLES.map(r=>r.id),["doctor","nurse","triage-nurse","patient","pharmacist","pharmacy-technician","stock-approver","lab-technician","radiographer","radiologist","radiologist-verifier","receptionist","identity-verifier","ward-manager","admission-approver","ward-clerk","accountant","cashier","billing-approver","lab-verifier","lab-config-maker","lab-config-checker","prescription-authorizer","dose-witness","hr-manager","hr-officer","hr-approver","roster-planner","roster-reviewer","payroll-officer","payroll-approver","procurement","stores","facilities","driver","dietitian","blood-bank-technician","blood-bank-reviewer","transfusion-nurse","transfusion-physician","mortuary","facility-admin","facility-approver","evidence-requester","evidence-issuer","it-admin","reliability-approver","auditor","audit-reviewer","programmes-coverage","programmes-finance","programmes-surveillance","portal-support","portal-verifier","portal-activator","payer-configurer","payer-activator","claims-adjudicator","adjudication-checker"]);
 assert.equal(new Set(DEMO_ROLES.map(r=>r.persona)).size,DEMO_ROLES.length);
 for(const r of DEMO_ROLES){
  assert.ok(personas.has(r.persona),r.persona);
  assert.match(personas.get(r.persona).label,/^SYNTHETIC /);
  assert.ok(r.en&&r.fr,r.id);assert.match(r.home,r.portal?/^\/portal\//:/^\/workforce\/[a-z][a-z-]*$/);
 }
 assert.equal(demoRole("nobody"),null);assert.equal(demoRole(undefined),null);
});
test("no persona holds every capability and new personas carry no approval or configuration grant",()=>{
 const all=new Set([...personas.values()].flatMap(held));
 for(const [k,p] of personas){
  assert.ok(held(p).length<all.size,k);assert.ok(!held(p).includes("*"),k);
  // Only the booking clerk may call two services: scheduling, and clinical to issue the identity proof. The clinical entry carries no permission; the clinical roster decides.
  if(k==="scheduler")assert.deepEqual(p.ents.map(e=>e.split("=")[0]),["medicuria-synthetic-scheduling","$CLIN"]);
  else assert.equal(p.ents.length,["clinician","pharmacist","pharmacistdenied","itadmin"].includes(k)?2:1,k+": only explicitly seeded audiences");
 }
 for(const k of ["coveragemaker","financemaker"])assert.doesNotMatch(held(personas.get(k)).join(","),/approve|config|authorize|manage|activate/,k);
 for(const k of ["billing","hrmanager","storekeeper","facilities","driver","dietitian","mortuary","auditor","patient"])
  assert.doesNotMatch(held(personas.get(k)).join(","),/approve|config|authorize|manage|activate/,k);
 // Existing main grants (7c049356 and 40419943): technical reliability policy and own inbox only.
 assert.deepEqual(personas.get("itadmin").ents,["medicuria-synthetic-reliability=m40:health_read,m40:telemetry_read,m40:backup_read,m40:recovery_read,m40:policy_manage","medicuria-synthetic-operations=m37:inbox"]);
});
test("the Doctor persona reads laboratory and medication work of its own patient and decides none of it",()=>{
 const grant=k=>seed.match(new RegExp("^grant\\.4\\."+k+"=(.*)$","m"))[1];
 assert.equal(grant("actor"),"$CLINICIAN");assert.equal(grant("patients"),"$CARE_SCOPE","an empty list would not be the doctor's care scope");assert.ok(seed.includes('CARE_SCOPE="$PATIENT,$DEMO_PATIENTS"'),"the care scope is the synthetic patient plus the demo inpatients");
 assert.deepEqual(grant("capabilities").split(",").filter(c=>/^(lab|medication|dispense|m37)[:.]/.test(c)).sort(),["lab:critical_ack","lab:read","medication:read"]);
});
test("role profiles of the demo accounts: facility work, the own inbox, and a restricted denied account for each",()=>{
 const roster=k=>{const m=seed.match(new RegExp("^[$]"+k+"[|](P?)[|](.*)$","m"));return {patients:m[1],caps:m[2].split(",")};};
 for(const k of ["LABTECH","LABVERIFIER"])assert.ok(roster(k).caps.includes("lab:facility"),k);
 assert.ok(roster("PHARMACIST").caps.includes("medication:facility"));
 assert.doesNotMatch(roster("PHARMACIST").caps.join(),/prescribe|authorize|administer|approve|override/);
 for(const k of ["LABTECHBENCH","PHARMDENIED"]){assert.doesNotMatch(roster(k).caps.join(),/:facility/,k);assert.equal(roster(k).patients,"",k);}
 assert.deepEqual(personas.get("clinician").ents,["$CLIN=","$OPS=m37:inbox"]);
 assert.match(seed,/^\$CLINICIAN\|m37:inbox$/m,"the inbox also needs a current workforce grant");
 assert.deepEqual([...seed.matchAll(/^\$ITADMIN\|(.*)$/gm)].map(match=>match[1]),["m37:inbox"],"technical administrator gets only its own inbox in the operations roster");
 assert.doesNotMatch(seed,/^\$AUDITOR\|/m,"the auditor gets no clinical or operations grant");
});
test("the patient persona is portal-only and gets no staff session",()=>{
 assert.deepEqual(personas.get("patient").ents,["medicuria-synthetic-portal=patient.self"]);
 assert.equal(demoRole("patient").portal,true);
 const cb=read("apps/web/app/api/operations/auth/callback/route.ts");
 const portal=cb.slice(cb.indexOf("if(demo?.portal)"),cb.indexOf("const response=clear("));
 assert.doesNotMatch(portal,/OPS_COOKIE\.token|OPS_COOKIE\.csrf/);
 assert.match(portal,/serviceBearer\(result\.access_token,"portal"\)/);
});
test("issuer honours login_hint only for a known persona, on the same code path, and the page has no password field",()=>{
 const issuer=read("deploy/synthetic/oidc-issuer/Issuer.java");
 assert.match(issuer,/hinted == null \|\| q\.get\("state"\) == null\) \{ send\(x, 400/);
 assert.equal(issuer.match(/issueCode\(x,/g).length,2);
 assert.doesNotMatch(read("apps/web/app/login/page.tsx"),/password/i);
});
test("triage officer is least privilege, scoped to care patients, and clinician owns priority and receipt",()=>{
 const lines=seed.split("\n");
 const caps=k=>lines.find(l=>l.startsWith(`grant.${k}.capabilities=`)).split("=")[1].split(",");
 const n=lines.find(l=>/^grant\.\d+\.actor=\$TRIAGE$/.test(l)).split(".")[1];
 assert.deepEqual(caps(n).sort(),["facility:view","patient:identity-review","patient:read","patient:register","patient:view","triage:assess","triage:emergency-intake","triage:handover","triage:intake","triage:queue","triage:read","triage:sign"]);
 for(const no of ["triage:prioritize","triage:receive","triage:manage"])assert.ok(!caps(n).includes(no),no);
 assert.ok(lines.includes(`grant.${n}.patients=$CARE_SCOPE`));
 const roles=new Map(read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>/^(clinician|wardnurse)\|clinical\|/.test(l)).map(l=>[l.split("|")[0],l.split("|")[3].split(",")]));
 assert.ok(roles.get("clinician").includes("triage:prioritize")&&roles.get("clinician").includes("triage:receive")&&roles.get("clinician").includes("triage:read"));
 assert.ok(!roles.get("clinician").includes("triage:queue"));
 assert.ok(!roles.get("wardnurse").includes("triage:prioritize"));
 const m03=JSON.parse(read("apps/web/lib/app-shell/catalog.json")).groups.flatMap(g=>g.modules??[]).find(m=>m.id==="M03");
 assert.deepEqual(m03.permissionPrefixes,["triage:"]);
});
