/**
 * Work passed between departments: critical signs sent on, prescriptions the pharmacy did not receive listed and sent again, one hospital
 * day everywhere. Reads source files only.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {eventName,handOffReason,linkName} from "../apps/web/lib/service-links.mjs";
import {linkState} from "../apps/web/lib/pharmacy/link-state.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const J="services/clinical-core/src/main/java/org/medicuria/";
const roots=[J+"production/ProductionCompositionRoot.java",J+"testdeployment/SyntheticTestCompositionRoot.java"];

test("both images send a critical vital sign on, list the hand-offs, remind nurses and use the hospital's day",()=>{
 for(const f of roots){const s=read(f);
  for(const part of ["ObservationAlertJdbc","CriticalAlertRelay","ObservationGovernanceHttpHandler","ObservationAdmissionGuard","HandoffHttpHandler","HandoffWatch.configured","NursingTaskReminderRelay","PatientProofRevocationRelay.configured("])assert.ok(s.includes(part),f+": "+part);
  assert.match(s,/HospitalDay\.in\(/,f);assert.match(s,/\.inZone\(/,f);
 }
});

test("a date is judged on the hospital's day",()=>{
 for(const f of ["allergy/AllergyModel.java","allergy/AllergyJdbc.java","registration/RegistrationRequestPolicy.java","nursing/MaternityJdbc.java"])assert.match(read(J+f),/HospitalDay|hospitalDay|LocalDate today/,f);
});

test("every service of the stack takes the one time zone of the hospital",()=>{
 const zones=[...read("deploy/synthetic/compose.yaml").matchAll(/^ {6}(MEDICURIA_\w*FACILITY_(?:TIME_)?ZONE): (.*)$/gm)];
 assert.ok(zones.length>=8);
 for(const [,key,value] of zones)assert.equal(value.trim(),"${MEDICURIA_FACILITY_TIME_ZONE:-Africa/Douala}",key);
});

test("prescriptions the pharmacy did not receive are listed with the reason and sent again",()=>{
 const P="services/pharmacy-core/src/main/java/org/medicuria/pharmacy/",service=read(P+"OrderDeliveryService.java");
 assert.match(service,/a\.require\(Perm\.ADMIN_REQUEST_HANDLE\)/);assert.match(service,/pharmacy\?"d\.patient_ref,d\.patient_label,":""/,"the administrator sees no patient name");
 assert.match(service,/db\.audit\(a,key,"ORDER_DELIVERY"/);
 assert.match(read(P+"FeedRelay.java"),/patient_label=COALESCE\(\?,patient_label\)/);
 assert.match(read("apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx"),/<NotReceived med=\{q\.med\} onSent=\{q\.refresh\}\/>/);
 assert.match(read("apps/web/components/reliability/Health.tsx"),/<ServiceLinks\/>/);
 for(const lang of ["en","fr"]){
  assert.doesNotMatch(handOffReason("UNIT_MISMATCH",lang),/UNIT_MISMATCH/);assert.match(handOffReason("SOMETHING_NEW",lang),/SOMETHING_NEW/,"an unknown reason is never hidden");
  assert.notEqual(linkName(["observation_alert"],"en"),linkName(["observation_alert"],"fr"));assert.ok(eventName("lab.critical.created","lab_critical",lang));
 }
});

test("the administrator holds the two rights of the list, and no patient list comes with them",()=>{
 const rows=read("deploy/synthetic/init/pilot-roles.catalog").split("\n");
 assert.ok(rows.includes("itadmin|clinical|aggregate|clinical:hand_offs,incident:report,incident:read,observation:settings_manage,clinical:record_access_rule"));assert.ok(rows.includes("itadmin|pharmacy||pharmacy.admin_request.handle"));
});

// A right that a service does not know is left out by it: the person then lacks it without anybody noticing. So the two lists are compared here.
test("every right given for a service is one the service knows",()=>{
 const domain={pharmacy:"pharmacy-core",nutrition:"nutrition-core",hr:"hr-payroll-core",analytics:"analytics-core",content:"clinical-content-core",insurance:"insurance-core"};
 const files={"pharmacy-core":"pharmacy/Domain.java","nutrition-core":"nutrition/domain/Domain.java","hr-payroll-core":"hr/domain/Domain.java","analytics-core":"analytics/domain/Domain.java","clinical-content-core":"content/domain/Domain.java","insurance-core":"insurance/InsuranceApplication.java"};
 const given=[];
 for(const line of read("deploy/synthetic/init/pilot-roles.catalog").split("\n")){const [who,aud,,perms]=line.split("|");if(!line.startsWith("#")&&perms&&domain[aud])given.push([who,aud,perms]);}
 for(const [,aud,perms] of read("deploy/synthetic/init/secrets.sh").matchAll(/medicuria-synthetic-([a-z]+)=([a-z0-9_:.,]+)/g))if(domain[aud])given.push(["secrets.sh",aud,perms]);
 assert.ok(given.length>20);
 const missing=new Set();
 for(const [who,aud,perms] of given){
  const main=read("services/"+domain[aud]+"/src/main/java/org/medicuria/"+files[domain[aud]]);
  // A right may be named by a constant of the class that asks for it.
  const src=main+(/PERMISSIONS=Set\.of\([\s\S]*?MergeCheckApi\.RIGHT\)/.test(main)?read("services/insurance-core/src/main/java/org/medicuria/insurance/MergeCheckApi.java"):"");
  for(const p of perms.split(","))if(p&&!src.includes('"'+p+'"'))missing.add(who+" "+aud+" "+p);
 }
 assert.deepEqual([...missing],[]);
});

test("one installation command starts the hospital's file set, sets the alert receivers and stops when a link is missing",()=>{
 const install=read("deploy/synthetic/install-hospital.sh"),check=read("deploy/synthetic/check-links.sh");
 for(const f of ["compose.e2e.yaml","compose.staff-signin.yaml","compose.identity.yaml","set-urgent-alert-receivers.sh --apply","check-links.sh"])assert.ok(install.includes(f),f);
 assert.ok(install.indexOf("medicuria_stack_has_data")<install.indexOf("up-e2e.sh"),"a machine with data is refused first");
 assert.doesNotMatch(check,/docker (rm|stop|restart|compose)|\b(insert into|delete from|update medicuria|alter|drop|create|truncate)\b/i,"the check only reads");
 const sessions=check.split("\n").filter(l=>/\bpsql\b/.test(l));
 assert.ok(sessions.length===2&&sessions.every(l=>l.includes('-e PGOPTIONS="$READONLY"'))&&check.includes("READONLY='-c default_transaction_read_only=on'"),"and its database sessions cannot write");
 assert.match(check,/notification_role_routes where status='ACTIVE'/,"receivers who do not work here are named");
 assert.match(read("deploy/synthetic/upgrade.sh"),/check-links\.sh/);
 // A new hospital never opens a job without a password, and a later update keeps it so.
 assert.match(install,/MEDICURIA_DEMO_LOGIN_FOR="\$\{MEDICURIA_DEMO_LOGIN_FOR:-reviewers\}" MEDICURIA_SYNTHETIC_DEMO_PERSONAS="\$\{MEDICURIA_SYNTHETIC_DEMO_PERSONAS:-0\}"/);
 assert.ok(install.indexOf("DEMO_PERSONAS:-0")<install.indexOf("bash ./e2e/up-e2e.sh"),"before anything starts");
 assert.match(read("deploy/synthetic/init/staff-signin-init.sh"),/BUTTONS=\$\{MEDICURIA_SYNTHETIC_DEMO_PERSONAS:-\$\(cat "\$S\/issuer\/demo_personas"/);
});

test("billing that does not answer lets a routine patient go on, marked to be paid, unless the hospital chose to hold",()=>{
 const s=read(J+"triage/TriagePaymentClearance.java");
 assert.match(s,/return v==null\|\|!v\.strip\(\)\.equalsIgnoreCase\("HOLD"\)/);assert.match(s,/return goOn\?Answer\.TO_BE_PAID:Answer\.UNAVAILABLE/);
});

test("a retry on the phone is the same command; the full or old queue is never emptied by itself",()=>{
 const intents=read("apps/workforce-mobile/src/api/intents.ts"),offline=read("apps/workforce-mobile/src/api/offline.ts");
 // Only a definite answer ends the command: no answer keeps it, and after a lost answer a refused sign-in keeps it too.
 assert.match(intents,/if \(unanswered\(e\)\) command\.lost = true;\s*else if \(!\(command\.lost && signInRefused\(e\)\)\) await settle\(\);/);
 assert.match(intents,/if \(waiting\.get\(key\) === command\) waiting\.delete\(key\)/);
 // The next person's press never repeats it: the author is part of the key.
 assert.match(intents,/const key = `\$\{author\?\.by \?\? ''\}\|\$\{author\?\.scope \?\? ''\}\|\$\{intent\}`/);
 assert.match(offline,/opes\.sync\.item\./);assert.doesNotMatch(offline,/\.shift\(\)|slice\(-200\)/);
});

test("an empty pharmacy queue is never shown without a warning while the link that brings prescriptions does not work",()=>{
 const now=Date.parse("2026-12-28T10:00:00Z"),at=(lastCheckedAt,checkError=null)=>linkState({lateAfterMinutes:15,lastCheckedAt,checkError},now);
 assert.equal(at("2026-12-28T09:59:00Z"),"working");
 assert.equal(at("2026-12-28T09:40:00Z"),"still");
 assert.equal(at("2026-12-28T09:59:00Z","SOURCE_CAPTURE_FAILED"),"failed","the last check failed, however short ago the one before was");
 for(const never of [null,undefined,"","not a date"])assert.equal(at(never),"never",String(never));
 assert.equal(at(null,"SOURCE_CAPTURE_FAILED"),"never","it failed from the first day");
 const page=read("apps/web/components/pharmacy/drawn/NotReceived.tsx");
 assert.match(page,/const link=linkState\(shown,Date\.now\(\)\)/);assert.match(page,/link==="working"\)return null;/,"nothing is hidden while the link does not work");
 for(const words of ["No prescription has ever been fetched","Aucune ordonnance n’a jamais été cherchée","The last check for new prescriptions failed","La dernière recherche de nouvelles ordonnances a échoué"])assert.ok(page.includes(words),words);
 assert.match(page,/link!=="working"&&<Note tone="danger"/);
});

test("a prescription without a quantity stays on the pharmacy's list until it is completed or stopped",()=>{
 const service=read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/OrderDeliveryService.java");
 assert.doesNotMatch(service,/interval '7 days'/);
 assert.match(service,/n\.order_version>d\.order_version/,"a newer version (completed, stopped) ends it");
 assert.match(service,/LIMIT "\+MOST_LISTED/);assert.match(service,/AS quantity_missing_total"\+WITHOUT_QUANTITY/,"what is beyond the page is counted, never left out silently");
 assert.match(read("services/pharmacy-core/db/migration/V1583__m13_newest_version_of_a_prescription.sql"),/ON medicuria_pharmacy\.feed_deliveries\(cell_id, facility_id, order_ref, order_version\)/);
 assert.match(read("contracts/openapi/medicuria-m13-pharmacy-order-deliveries-v1.yaml"),/quantityMissingTotal:/);
 assert.match(read("apps/web/components/pharmacy/drawn/NotReceived.tsx"),/quantityMissingTotal/);
});
