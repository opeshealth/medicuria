/**
 * Blood bank, specialty, portal, billing, insurance and device screens open at their address, keep their module switch, and need two
 * people for evidence.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
test("M15, M17, M18, M19, M20 and M36 screens render on the canonical route",()=>{
 for(const c of ["<BloodBankWorkbench","<SpecialtyWorkbench","<BillingWorkbench","<DrawnInsurance","<M36Workbench","<PatientPortalGate"])assert.ok(page.includes(c),c);
 assert.ok(page.includes('screen.module==="M18")return <PatientPortalGate'));
 const proxyIdx=page.indexOf('screenId==="M18-S07"'),portalIdx=page.indexOf('screen.module==="M18"');
 assert.ok(proxyIdx>-1&&proxyIdx<portalIdx,"the staff proxy-access screen M18-S07 stays first");
});
test("M18 canonical patient screens stay behind the patient session gate",()=>{
 const gate=read("apps/web/components/patient-portal/PatientPortalGate.tsx");
 const entry=read("apps/web/components/patient-portal/PatientPortalEntry.tsx");
 assert.match(gate,/const present\s*=\s*name!==null\s*&&\s*\(await cookies\(\)\)\.has\(name\)/);
 assert.match(gate,/<PatientPortalEntry\b[^>]*\bpresent=\{present\}/);
 assert.match(entry,/present\s*\?\s*<PatientPortal\b/,"a staff session without the patient cookie gets no portal");
});
test("gated BFFs exchange the session token for the service audience and keep their module gate",()=>{
 for(const [dir,gate,svc] of [["blood-bank","M15","operations"],["billing-and-cashier","M19","operations"],["devices-and-gateways","M36","operations"],["specialty","M17","specialty"],["insurance","M20","insurance"]]){
  const s=read(`apps/web/app/api/${dir}/proxy/[...segments]/route.ts`);
  assert.ok(s.includes(`moduleAuthorized("${gate}",process.env)`),gate);
  assert.ok(s.includes(`,"${svc}")`),svc);
  assert.ok(!/Authorization":"Bearer "\+request\.cookies/.test(s));
 }
 const ex=read("apps/web/lib/service-token-exchange.mjs");
 assert.ok(ex.includes('MEDICURIA_INSURANCE_OIDC_AUDIENCE')&&ex.includes('MEDICURIA_SPECIALTY_OIDC_AUDIENCE'));
});
test("evidence panel is bilingual, posts only to the allow-listed routes and is limited to the six modules",()=>{
 const p=read("apps/web/components/EvidencePanel.tsx"),w=read("apps/web/components/OperationsWorkbench.tsx");
 assert.ok(p.includes('EVIDENCE_MODULES=new Set(["M21","M22","M23","M25","M29","M31"])'));
 assert.ok(p.includes("/evidence-requests")&&p.includes('+"/decision"'));
 for(const s of ["Evidence issuance","Émission de preuves","does not verify a signature","ne vérifie aucune signature"])assert.ok(p.includes(s),s);
 assert.ok(w.includes("<EvidencePanel"),"mounted");
 assert.equal(w.match(/<EvidencePanel/g).length,1,"mounted once");
});
test("synthetic deployment supplies the evidence issuer, a separate ledger principal and two-person evidence personas",()=>{
 const compose=read("deploy/synthetic/compose.yaml"),e2e=read("deploy/synthetic/compose.e2e.yaml"),secrets=read("deploy/synthetic/init/secrets.sh"),seed=read("deploy/synthetic/init/seed.sh");
 assert.ok(compose.includes("MEDICURIA_OPS_EVIDENCE_ISSUER_JDBC_URL")&&compose.includes("medicuria_operations_evidence_issuer"));
 assert.ok(secrets.includes("MEDICURIA_OPS_EVIDENCE_ISSUER_PASSWORD"));
 assert.ok(!/evidence_request[^"\n]*evidence_issue|evidence_issue[^"\n]*evidence_request/.test(secrets),"no persona both requests and issues");
 assert.ok(e2e.includes("MEDICURIA_INSURANCE_BILLING_LEDGER_TOKEN_ENDPOINT"));
 // M20 stays dark in the default stack; only the CI e2e overlay opens it, and only with the reference that says it is not an authorization.
 assert.ok(!compose.includes("MEDICURIA_M20_ENABLED: \"true\"")&&compose.includes("MEDICURIA_M20_ENABLED: ${MEDICURIA_M20_ENABLED:-}"),"M20 stays dark by default");
 assert.ok(!read("deploy/synthetic/up.sh").includes("MEDICURIA_M20_ENABLED=true"),"M20 stays dark in up.sh");
 assert.match(e2e,/MEDICURIA_M20_ENABLED: "true"\r?\n\s+MEDICURIA_M20_AUTHORIZATION_REF: SYNTHETIC-CI-NOT-AUTHORIZED\r?\n/,"e2e opens M20 only with the not-authorized CI reference");
 assert.ok(seed.includes("ops_grants.txt"));
 assert.ok(secrets.includes("m19:read,m19:payer"));
});
test("governed configuration routes are gated and separate maker from checker capabilities",async()=>{
 const {safetyConfigRoute,administrationPolicyRoute,parseConfigBody,handleGovernedConfig}=await import("../apps/web/lib/clinical/governed-config-bff.mjs");
 assert.deepEqual(safetyConfigRoute(["M07_TERMINOLOGY"]),{action:"propose",path:"/api/v1/clinical/safety-config/M07_TERMINOLOGY",capability:"safety:config:propose"});
 assert.equal(safetyConfigRoute(["M07_TERMINOLOGY","3"]).capability,"safety:config:approve");
 assert.equal(safetyConfigRoute(["M07_TERMINOLOGY","3","approve"]).path,"/api/v1/clinical/safety-config/M07_TERMINOLOGY/3/approve");
 assert.equal(safetyConfigRoute(["nope"]),null);
 assert.equal(administrationPolicyRoute(["policies","1"]).capability,"medication:policy:approve");
 assert.equal(administrationPolicyRoute(["other"]),null);
 assert.equal(parseConfigBody("propose",{commandId:"x",evidenceRef:"E",payload:{}}),null);
 const r=await handleGovernedConfig(new Request("https://x.test/api/allergies/config/ABCD"),{action:"read",path:"/",capability:"c"},null,{authorized:()=>false,upstream:()=>{throw new Error("must not call");},env:{}});
 assert.equal(r.status,503);
 assert.ok(page.includes('<GovernedConfigPanel mode="safety"/>')&&page.includes('<GovernedConfigPanel mode="policy"/>'));
});
