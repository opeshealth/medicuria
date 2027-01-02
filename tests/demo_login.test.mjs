/**
 * The demonstration sign-in is off by default and refused with production settings. Each job card stands for one seeded account with
 * limited rights, and the patient account gets no staff session.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,statSync} from "node:fs";
import {DEMO_ROLES,NO_SIGN_IN,SYNTHETIC_ISSUER,demoLoginEnabled,demoRole} from "../apps/web/lib/demo-login.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const enabled={MEDICURIA_DEMO_LOGIN:"true",MEDICURIA_OPS_OIDC_ISSUER:SYNTHETIC_ISSUER};
// Every persona line of the synthetic seed: key -> {label, entitlements by audience}.
const seed=read("deploy/synthetic/init/secrets.sh");
const personas=new Map(seed.split("\n").filter(l=>/^[a-z]+\|[^|]+\|(?:\$[A-Z]+|\$\(cat \/proc\/sys\/kernel\/random\/uuid\))\|\$TENANT\|\$FACILITY\|\$CELL\|/.test(l)).map(l=>{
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
test("a synthetic issuer served under the web host's own /oidc path is accepted, and nothing else",()=>{
 const pub={...enabled,MEDICURIA_SYNTHETIC_ISSUER:"https://app.medicuria.com/oidc",MEDICURIA_OPS_OIDC_ISSUER:"https://app.medicuria.com/oidc",MEDICURIA_OPS_WEB_ORIGIN:"https://app.medicuria.com:443"};
 assert.equal(demoLoginEnabled(pub),true);
 assert.equal(demoLoginEnabled({...pub,MEDICURIA_SYNTHETIC_ISSUER:"https://medicuria.hospital:13443/oidc",MEDICURIA_OPS_OIDC_ISSUER:"https://medicuria.hospital:13443/oidc",MEDICURIA_OPS_WEB_ORIGIN:"https://medicuria.hospital:13443"}),true);
 // The named issuer must be the one in use, on the web host, at /oidc, over https.
 for(const [named,ops,web] of [
  ["https://app.medicuria.com/oidc","https://idp.hospital.example","https://app.medicuria.com:443"],
  ["https://idp.hospital.example/oidc","https://idp.hospital.example/oidc","https://app.medicuria.com:443"],
  ["https://app.medicuria.com/realms/x","https://app.medicuria.com/realms/x","https://app.medicuria.com:443"],
  ["http://app.medicuria.com/oidc","http://app.medicuria.com/oidc","https://app.medicuria.com:443"],
  ["https://app.medicuria.com/oidc","https://app.medicuria.com/oidc",undefined],
  ["https://app.medicuria.com:8443/oidc","https://app.medicuria.com:8443/oidc","https://app.medicuria.com:443"],
 ])assert.equal(demoLoginEnabled({...enabled,MEDICURIA_SYNTHETIC_ISSUER:named,MEDICURIA_OPS_OIDC_ISSUER:ops,MEDICURIA_OPS_WEB_ORIGIN:web}),false,named+" "+ops);
 // Naming a public issuer never turns the panel on with a production issuer configured.
 assert.equal(demoLoginEnabled({...pub,MEDICURIA_OIDC_ISSUER:"https://idp.hospital.org/realms/x"}),false);
});
test("only deploy/synthetic sets the flag",()=>{
 const hits=[];
 const walk=d=>{for(const n of readdirSync(new URL("../"+d,import.meta.url))){
  const p=d+"/"+n;
  if(statSync(new URL("../"+p,import.meta.url)).isDirectory())walk(p);
  else if(/MEDICURIA_DEMO_LOGIN["']?\s*[:=](?![ \t]*(?:!reset null|"")[ \t]*(?:#.*)?\r?$)/m.test(read(p)))hits.push(p); // hospital mode names the flag only to take it away and to refuse it
 }};
 walk("deploy");
 assert.deepEqual(hits,["deploy/synthetic/compose.e2e.yaml"]);
});
test("server routes re-check the gate and demo sign-in is POST, same-origin",()=>{
 const start=read("apps/web/app/api/operations/auth/demo-start/route.ts");
 assert.match(start,/if\(!demoLoginEnabled\(process\.env\)\)return NextResponse\.json\(\{error:"demo_login_disabled"\},\{status:404\}\)/);
 assert.match(start,/opsCheckOrigin/);
 assert.doesNotMatch(start,/export async function GET/);
 // The chosen card travels to the issuer as a plain slug, only beside the login hint, so the session token names the card it came from.
 assert.match(start,/opsBeginLogin\(role\.persona,role\.id\)/);
 assert.match(read("apps/web/lib/operations-auth.ts"),/if\(loginHint&&demoRole&&\/\^\[a-z\]\[a-z-\]\{0,47\}\$\/\.test\(demoRole\)\)entries\.demo_role=demoRole;/);
 assert.match(read("apps/web/app/api/operations/auth/callback/route.ts"),/demoLoginEnabled\(process\.env\)\?demoRole/);
 // The real staff sign-in never names a persona or demo role. The only exception is the in-process preview branch, which runs only when
 // syntheticInProcessEnabled (demo login on, the synthetic issuer, and MEDICURIA_SYNTHETIC_IN_PROCESS=true) and then returns.
 const startRoute=read("apps/web/app/api/operations/auth/start/route.ts");
 const preview=startRoute.indexOf("if(syntheticInProcessEnabled(process.env)){"),previewEnd=startRoute.indexOf("return response;",preview);
 assert.ok(preview>0&&previewEnd>preview,"the preview branch is gated and returns");
 assert.match(read("apps/web/lib/synthetic-preview/oidc.mjs"),/return demoLoginEnabled\(env\) && !demoReviewersOnly\(env\) && env\?\.MEDICURIA_SYNTHETIC_IN_PROCESS === "true";/);
 assert.doesNotMatch(startRoute.slice(0,preview)+startRoute.slice(previewEnd),/login_hint|persona|demo/i);
 assert.match(startRoute.slice(previewEnd),/return await opsBeginLogin\(\);/);
 assert.match(read("apps/web/app/login/page.tsx"),/const demo=demoLoginEnabled\(process\.env\)/);
});
test("the requested role cards exist, each mapped to one distinct seeded persona",()=>{
 // The cards first asked for all stay; later cards (one per remaining persona) were added beside them, grouped by department.
 const FIRST=["doctor","nurse","triage-nurse","patient","pharmacist","pharmacy-technician","stock-approver","lab-technician","radiographer","radiologist","radiologist-verifier","receptionist","identity-verifier","ward-manager","admission-approver","ward-clerk","accountant","cashier","billing-approver","lab-verifier","lab-config-maker","lab-config-checker","prescription-authorizer","dose-witness","hr-manager","hr-officer","hr-approver","roster-planner","roster-reviewer","payroll-officer","payroll-approver","procurement","stores","facilities","driver","dietitian","blood-bank-technician","blood-bank-reviewer","transfusion-nurse","transfusion-physician","mortuary","facility-admin","facility-approver","evidence-requester","evidence-issuer","it-admin","reliability-approver","auditor","audit-reviewer","programmes-coverage","programmes-finance","programmes-surveillance","portal-support","portal-verifier","portal-activator","payer-configurer","payer-activator","claims-adjudicator","adjudication-checker"];
 for(const id of FIRST)assert.ok(DEMO_ROLES.some(r=>r.id===id),id);
 // The page and the server sign in only the jobs (with their second person) and the patient portal (owner 12-18).
 for(const id of FIRST)assert.equal(Boolean(demoRole(id)),id==="patient",id);
 assert.equal(new Set(DEMO_ROLES.map(r=>r.id)).size,DEMO_ROLES.length,"one card per id");
 // One persona per card, except the shared clinician account: its three doctor cards differ only by the role the issuer signs into the token.
 const byPersona=Map.groupBy(DEMO_ROLES,r=>r.persona);
 for(const [persona,cards] of byPersona)if(cards.length>1)assert.deepEqual([persona,cards.map(r=>r.id)],["clinician",["doctor","emergency-physician","specialty-physician"]]);
 // Every seeded persona has a card, or is named as one without (a test account with no everyday job).
 for(const key of personas.keys())assert.ok(byPersona.has(key)||Object.hasOwn(NO_SIGN_IN,key),key+" has no sign-in card");
 for(const key of Object.keys(NO_SIGN_IN))assert.ok((personas.has(key)||seed.includes("'"+key+"|"))&&!byPersona.has(key),key);
 for(const r of DEMO_ROLES){
  assert.ok(personas.has(r.persona),r.persona);
  assert.doesNotMatch(personas.get(r.persona).label,/SYNTHETIC|DEMO|TEST/i);
  assert.ok(r.en&&r.fr,r.id);assert.match(r.home,r.portal?/^\/portal\//:r.id==="midwife"?/^\/workforce\/wards\/maternity\?view=labour$/:/^\/workforce\/[a-z][a-z-]*$/);
 }
 assert.equal(demoRole("nobody"),null);assert.equal(demoRole(undefined),null);
});
test("no persona holds every capability and new personas carry no approval or configuration grant",()=>{
 const all=new Set([...personas.values()].flatMap(held));
 for(const [k,p] of personas){
  assert.ok(held(p).length<all.size,k);assert.ok(!held(p).includes("*"),k);
  // Only the booking clerk may call two services: scheduling, and clinical to issue the identity proof. The clinical entry carries no permission; the clinical roster decides.
  if(k==="scheduler")assert.deepEqual(p.ents.map(e=>e.split("=")[0]),["medicuria-synthetic-scheduling","$CLIN"]);
  else assert.equal(p.ents.length,["clinician","pharmacist","pharmacistdenied","itadmin","surgeon"].includes(k)?2:1,k+": only explicitly seeded audiences");
 }
 for(const k of ["coveragemaker","financemaker"])assert.doesNotMatch(held(personas.get(k)).join(","),/approve|config|authorize|manage|activate/,k);
 for(const k of ["billing","hrmanager","storekeeper","facilities","driver","dietitian","mortuary","auditor","patient"])
  assert.doesNotMatch(held(personas.get(k)).join(","),/approve|config|authorize|manage|activate/,k);
 // Existing main grants (7c049356 and 40419943): technical reliability policy and own inbox only.
 assert.deepEqual(personas.get("itadmin").ents,["medicuria-synthetic-reliability=m40:health_read,m40:telemetry_read,m40:backup_read,m40:recovery_read,m40:policy_manage,m40:server_health_read,m40:backup_destination_manage","medicuria-synthetic-operations=m37:inbox"]);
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
test("issuer honours login_hint only for a known persona, on the same code path, and the page itself holds no password field",()=>{
 const issuer=read("deploy/synthetic/oidc-issuer/Issuer.java");
 assert.match(issuer,/hinted == null \|\| q\.get\("state"\) == null\) \{ send\(x, 400/);
 // Three places issue a code: login_hint, the persona form, and the return from staff sign-in (staff ID with password or PIN).
 assert.equal(issuer.match(/issueCode\(x,/g).length,3);
 assert.match(issuer,/if \(hint != null && !demoPersonas\) \{ send\(x, 400/,"persona sign-in can be switched off");
 assert.match(issuer,/if \(!demoPersonas\) \{ send\(x, 400/,"the persona form too");
 // The web session token names the persona (and the chosen demo card) so the web picks the menu; service tokens keep their exact claim sets.
 // Every method of that name, so a short form that only passes its values on does not hide the one that writes the claims.
 const fn=name=>issuer.split("private static ").filter(part=>part.startsWith("String "+name+"(")).join("\n");
 assert.match(fn("session"),/\\"medicuria_persona\\":" \+ q\(p\.key\)/);
 assert.match(fn("session"),/role == null \? "" : ",\\"medicuria_role\\":" \+ q\(role\)/);
 for(const name of ["mint","platform"])assert.doesNotMatch(fn(name),/medicuria_persona|medicuria_role/,name);
 assert.match(issuer,/role != null && role\.matches\("\[a-z\]\[a-z-\]\{0,47\}"\) \? role : null/,"only a plain card slug is signed in");
 // The drawn page (22 December) shows the two staff fields only when the staff sign-in service answers under the same web address. The page itself
 // holds no field and checks nothing; the form hands what was typed to that service by POST and never puts it in an address, storage or the log.
 const page=read("apps/web/app/login/page.tsx"),form=read("apps/web/app/login/StaffSignInForm.tsx");
 assert.doesNotMatch(page,/type="password"|name="(?:secret|pin|staff_id)"|current-password/i);
 assert.match(page,/fieldsHere=!operations&&new URL\(found\.authorization_endpoint\)\.origin===new URL\(config\.webOrigin\)\.origin/);
 assert.match(form,/form\.method="post";form\.action=SERVICE\+"\/signin"/);assert.match(form,/const SERVICE="\/staff-signin"/);
 assert.doesNotMatch(form,/localStorage|sessionStorage|document\.cookie|console\./);
 const send=form.slice(form.indexOf("const submit=async"),form.indexOf(" return <form"));
 assert.equal((send.match(/typed/g)||[]).length,4,"the typed secret is read once, checked for being empty, told apart as password or PIN and posted, nothing else");
 assert.match(form,/useState<"PIN"\|"PASSWORD">\("PIN"\)/,"staff ID and PIN first (owner decision, 22 December 2026)");
 assert.ok(form.indexOf('choose("PIN")')<form.indexOf('choose("PASSWORD")'),"PIN is the first button, password stays possible");
 const words=read("apps/web/app/login/login-text.ts");
 assert.match(words,/staffId:"Staff ID or email"/);assert.match(words,/staffId:"Matricule ou e-mail"/);assert.doesNotMatch(words,/lock the account|verrouillent/);
 assert.match(words,/First time, or no PIN yet: choose Password/);assert.match(words,/Première fois, ou pas encore de PIN : choisissez Mot de passe/);
 const methodOf=new Function("typed","chosen","return "+form.match(/=>(\/\^.*?:chosen);/)[1]);
 assert.equal(methodOf("482913","PASSWORD"),"PIN");assert.equal(methodOf("a long password","PIN"),"PASSWORD");assert.equal(methodOf("48291375","PIN"),"PIN");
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
 assert.ok(roles.get("wardnurse").includes("triage:prioritize"),"whoever does the triage sets the priority (22 December 2026)");
 const m03=JSON.parse(read("apps/web/lib/app-shell/catalog.json")).groups.flatMap(g=>g.modules??[]).find(m=>m.id==="M03");
 assert.deepEqual(m03.permissionPrefixes,["triage:"]);
});
