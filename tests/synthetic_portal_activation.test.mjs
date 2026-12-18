// The demo patient's portal account reaches ACTIVE through the M18 lifecycle (audit finding L-17): invited by one person (seed.sh), identity checked by a
// second (portalverifier), opened by a third (portalactivator). Synthetic stack only; the production lifecycle rules are untouched.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8").replace(/\r\n/g,"\n");
const script=read("deploy/synthetic/init/activate-demo-portal.sh");
const sql=script.slice(script.indexOf("$PSQL <<'SQL'"),script.indexOf("\nSQL\n"));

test("the activation follows invite, identity check, open, each step by a different person",()=>{
 const verify=sql.indexOf("status='VERIFIED',verified_by=:'verifier'::uuid"),activate=sql.indexOf("status='ACTIVE',activated_by=:'activator'::uuid");
 assert.ok(verify>0&&activate>verify,"verify, then activate");
 assert.ok(sql.includes("AND status='INVITED'")&&sql.includes("AND status='VERIFIED'"),"each step only from the state before it");
 assert.ok(!/status='ACTIVE'[^;]*status='INVITED'/.test(sql),"never INVITED straight to ACTIVE");
 assert.ok(sql.includes("identity_evidence_ref='SYNTHETIC-DEMO"),"the identity check names synthetic evidence, no real document");
 assert.match(script,/\[ "\$PORTALVERIFIER" != "\$APPROVER" \] && \[ "\$PORTALACTIVATOR" != "\$APPROVER" \] && \[ "\$PORTALACTIVATOR" != "\$PORTALVERIFIER" \]/);
 // Safe to run again, and never reopens an account a person suspended or closed.
 assert.match(script,/ACTIVE\) echo "portal activation: demo patient account already ACTIVE"; exit 0/);
 assert.match(script,/SUSPENDED\|CLOSED\).*exit 1/);
 assert.ok(!/DISABLE TRIGGER|session_replication_role|DELETE FROM|TRUNCATE/i.test(script),"the database guards stay on");
 assert.ok(script.includes('PGOPTIONS="-c medicuria.synthetic_only=yes"'),"synthetic database only");
});

test("each step writes the audit event and outbox row the portal service writes",()=>{
 const store=read("services/portal-core/src/main/java/org/medicuria/portal/PortalStore.java");
 // PortalStore.event(): digest of type|id|action|version|actor|command, event type m18.<type>.<action>.
 assert.ok(store.includes('String digest=sha(type+"|"+id+"|"+action+"|"+version+"|"+actor.id()+"|"+key);'));
 assert.ok(store.includes('"m18."+type+"."+action'));
 for(const [action,actor] of [["VERIFY","verifier"],["ACTIVATE","activator"]]){
  assert.ok(sql.includes(`'account|'||s.id||'|${action}|'||s.version||'|'||:'${actor}'||'|'||k.command_id`),action+" digest");
  assert.ok(sql.includes(`'m18.account.${action}'`),action+" outbox event");
  assert.ok(sql.includes(`'${action}',s.version,:'${actor}'::uuid,k.command_id`),action+" audit actor");
 }
 assert.equal((sql.match(/INSERT INTO medicuria_portal\.audit_events/g)??[]).length,2);
 assert.equal((sql.match(/INSERT INTO medicuria_portal\.outbox/g)??[]).length,2);
 // The guard the script relies on is the production one: INVITED -> VERIFIED -> ACTIVE, version+1, independent people.
 const guard=read("services/portal-core/db/migration/V111__m18_portal_transition_guards.sql");
 assert.ok(guard.includes("(OLD.status='INVITED' AND NEW.status IN ('VERIFIED','CLOSED'))")&&guard.includes("(OLD.status='VERIFIED' AND NEW.status IN ('ACTIVE','CLOSED'))"));
 const schema=read("services/portal-core/db/migration/V110__m18_portal_accounts_proxy_grants.sql");
 assert.ok(schema.includes("CHECK(verified_by IS NULL OR verified_by<>inviter_id)")&&schema.includes("CHECK(activated_by IS NULL OR activated_by<>verified_by)"));
});

test("the two staff are the portal personas that hold those permissions, on a new stack and an existing one",()=>{
 const catalog=read("deploy/synthetic/init/personas.catalog").split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));
 const perms=key=>new Set((catalog.find(f=>f[1]===key)?.[4]??"").split(","));
 assert.ok(perms("portalverifier").has("m18:account_verify"));
 assert.ok(perms("portalactivator").has("m18:account_activate")&&!perms("portalactivator").has("m18:account_verify"));
 const env=read("deploy/synthetic/init/portal-activation-env.sh");
 assert.ok(env.includes("V=$(sub portalverifier); A=$(sub portalactivator)")&&env.includes('"$OUT/seed/portal-activation.env"'));
 assert.ok(read("deploy/synthetic/init/secrets.sh").includes('sh /init/portal-activation-env.sh "$OUT"'),"new stack: secrets.sh writes the staff ids");
 assert.ok(read("deploy/synthetic/init/refresh-personas.sh").includes('sh /init/portal-activation-env.sh "$OUT"'),"existing stack: refresh-personas.sh writes them");
 const seed=read("deploy/synthetic/init/seed.sh");
 const invite=seed.indexOf("INSERT INTO medicuria_portal.accounts"),run=seed.indexOf("sh /init/activate-demo-portal.sh");
 assert.ok(invite>0&&run>invite,"new stack: seed.sh activates right after the invitation");
});

test("acting for oneself needs only the ACTIVE account row, and the script checks that row is complete",()=>{
 // PortalStore.decide(): no proxy grant, consent or other row is read when the subject is the account's own subject_ref.
 const store=read("services/portal-core/src/main/java/org/medicuria/portal/PortalStore.java");
 const decide=store.slice(store.indexOf(" String decide(Actor actor"),store.indexOf(" public List<Object> listing("));
 assert.ok(decide.includes('if(!"ACTIVE".equals(accounts.get(0).get("status")))return "ACCOUNT_NOT_ACTIVE";'));
 assert.ok(decide.indexOf('if(!subject.equals(accounts.get(0).get("subject_ref"))){')<decide.indexOf("proxy_grants"),"grants are read only for another person");
 const check=script.slice(script.indexOf("complete=$($PSQL"));
 for(const field of ["status='ACTIVE'","subject_ref='$PATIENT'","inviter_id IS NOT NULL","verified_by IS NOT NULL","identity_evidence_ref IS NOT NULL","activated_by IS NOT NULL","version>=3"])
  assert.ok(check.includes(field),"completeness check: "+field);
 assert.match(check,/\[ "\$complete" = 1 \] \|\| \{[^}]*exit 1; \}/);
});

test("one refused resource no longer closes the whole patient portal (live defect after activation)",async()=>{
 // The health record is refused with consent_unverified until M32 consent is connected (the default ConsentPort says no). That 403 used to be
 // treated as lost access, which closed every screen with "You do not have access to this information" and stayed closed on navigation.
 const {losesScope,classify}=await import("../apps/web/lib/patient-portal/patient-client.ts");
 const f=(status,code)=>({ok:false,status,code});
 for(const code of ["consent_unverified","result_not_released","scope_not_granted","scope_not_configured"]){
  assert.equal(losesScope(f(403,code)),false,code+" refuses that screen only");
  assert.equal(classify(f(403,code)),"forbidden",code+" is still shown as refused on that screen");
 }
 // Lost access still closes everything and resets the person acted for: fail closed.
 for(const code of ["account_not_found","no_live_proxy_grant","permission_denied","grant_denied","something_new"])
  assert.equal(losesScope(f(403,code)),true,code);
 assert.equal(losesScope(f(401,"patient_identity_unverified")),true);
 assert.equal(losesScope(f(404,"not_found")),true);
 assert.equal(losesScope(f(503,"portal_unavailable")),false);
 const portal=read("apps/web/components/patient-portal/PatientPortal.tsx");
 assert.ok(!portal.includes("[401,403,404].includes("),"every scope-loss decision goes through losesScope");
 // The shared load hook moved to portal-core.tsx (one decision there); the screen file keeps the other three. Same four decisions, none written inline anywhere in the portal.
 const core=read("apps/web/components/patient-portal/portal-core.tsx");
 assert.ok(!core.includes("[401,403,404].includes("));
 assert.equal((portal.match(/losesScope\(/g)??[]).length,3);
 assert.equal((core.match(/losesScope\(/g)??[]).length,1);
 const nav=portal.slice(portal.indexOf("const navigate=useCallback"),portal.indexOf("},[guardLeave]);",portal.indexOf("const navigate=useCallback")));
 // The screen change now also sets the one-record target (drawn record pages) before setScreen(to); the reset still comes first and is unconditional.
 assert.ok(nav.includes("lost.current=false;setScopeLoss(null);")&&nav.indexOf("lost.current=false;setScopeLoss(null);")<nav.indexOf("setScreen(to);"),"a new screen asks again instead of staying closed");
});
