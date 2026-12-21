// "When a form is filled and Save is pressed, it really saves and is recorded." Source scan of the save handlers fixed for this rule:
// success may be shown only after the service confirmed it, never in a catch, never with an invented id or number, and one
// command id is kept per user intent so a retry after a lost answer cannot record twice.
// Run: node --test tests/saves_are_real.test.mjs   (Node 22.18+ strips TypeScript types natively)
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(join(root,p),"utf8").replace(/\r\n/g,"\n");

const FIXED=[
 "apps/web/components/app-shell/NotificationBell.tsx",
 "apps/web/components/dashboards/office/OfficeDashboard.tsx",
 "apps/web/components/beds/AdtPanel.tsx",
 "apps/web/components/beds/WardAdminPanel.tsx",
 "apps/web/components/clinical/GovernedConfigPanel.tsx",
 "apps/web/components/MortuaryWorkbench.tsx",
 "apps/web/components/StoresControlPanel.tsx",
 "apps/web/components/encounters/EncounterCommands.tsx",
 "apps/web/components/encounters/EncounterWorklist.tsx",
 "apps/web/components/transport/TransportActionsPanel.tsx",
 "apps/web/components/blood-bank/BloodPolicySettings.tsx",
 "apps/web/components/observations/ObservationGovernance.tsx",
 "apps/web/components/registry/PatientAttributes.tsx",
 "apps/web/components/registry/ProvisionalIdentity.tsx",
 "apps/web/components/registry/IdentityProofSettings.tsx",
 "apps/web/components/registry/IdentityProofIssue.tsx",
 "apps/web/components/offline/QueueVisibility.tsx",
 "apps/web/components/notifications/NotificationWorkbench.tsx",
 "apps/web/components/notifications/InboxNotificationDetail.tsx",
 "apps/web/components/imaging/ImagingCommissioning.tsx",
 "apps/web/components/integrations/RegistryPanel.tsx",
 "apps/web/lib/devices-and-gateways/client.ts",
 "apps/web/components/devices-and-gateways/M36Workbench.tsx",
 "apps/web/components/consultation/ConsultationPoints.tsx",
 "apps/web/components/facility-configuration/M29Impact.tsx",
 "apps/web/components/facility-configuration/AwaitingApproval.tsx",
 "apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx",
 "apps/web/components/programmes/ExchangeWorkspace.tsx",
 "apps/web/components/insurance/InsuranceWorkbench.tsx",
 "apps/web/components/surgery-and-theatre/M14Workbench.tsx",
];
const SUCCESS=/\b(?:t|L|x|c)\.(?:ok|done|success|saved|recorded|approved|proposed)\b|"(?:Saved|Recorded|Done|Sent)\.?"/;

test("no catch block in a fixed save handler announces success",()=>{
 for(const f of FIXED){
  const src=read(f);
  for(const m of src.matchAll(/catch\s*(?:\([^)]*\))?\s*\{([^{}]*)\}/g))
   assert.ok(!/set(?:Notice|Note|Msg|Message|Saved|Outcome|Phase)\(/.test(m[1])||!SUCCESS.test(m[1]),f+": success inside catch: "+m[0].slice(0,120));
 }
});

test("no fire-and-forget write whose failure is swallowed",()=>{
 for(const f of FIXED){
  const src=read(f);
  assert.ok(!/void\s+fetch\([^)]*\{[^}]*method:\s*["'](?:POST|PUT|PATCH|DELETE)["'][\s\S]{0,400}?\.catch\(\s*\(\s*\)\s*=>\s*\{\s*\}\s*\)/.test(src),f+": write fired without awaiting the answer");
 }
});

test("command ids are kept per intent, not minted on every click",()=>{
 for(const f of FIXED.filter(x=>!/MortuaryWorkbench|StoresControlPanel|ObservationGovernance|EncounterCommands|EncounterWorklist/.test(x))){
  const src=read(f);
  assert.ok(!/commandId:\s*uuidV4\(\)/.test(src),f+": commandId:uuidV4() inside a handler makes a retry a second command");
 }
 const transport=read("apps/web/components/transport/TransportActionsPanel.tsx");
 assert.ok(!/sourceEventId:\s*newKey\(\)/.test(transport)&&!/idempotencyKey:\s*newKey\(\)/.test(transport),"transport event/exception keys must be kept per intent");
 const obs=read("apps/web/components/observations/ObservationGovernance.tsx");
 assert.ok(!/body:Record<string,unknown>=\{commandId:uuidV4\(\)/.test(obs),"policy proposal must use a per-intent command id");
 const mortuary=read("apps/web/components/MortuaryWorkbench.tsx");
 assert.ok(!/const cmd=pendingCommand\|\|uuidV4\(\)/.test(mortuary),"mortuary command id must be bound to the action");
 const worklist=read("apps/web/components/encounters/EncounterWorklist.tsx");
 assert.ok(/setProvision\("done"\);retry\.current=null/.test(worklist),"a provisioned visit must settle its intent so the next visit is new");
});

test("the notification bell shows an acknowledgement only after the service confirms it",()=>{
 const src=read("apps/web/components/app-shell/NotificationBell.tsx");
 assert.ok(!/`n-\$\{idx\}`/.test(src),"no invented notification ids");
 const markOne=src.slice(src.indexOf("const markOne"),src.indexOf("const markAll"));
 assert.ok(markOne.indexOf("await ackRemote")>=0&&markOne.indexOf("await ackRemote")<markOne.indexOf("confirmAck("),"acknowledged state follows the awaited answer");
 assert.ok(/if \(ok\) confirmAck/.test(markOne),"only a 2xx confirms");
 assert.ok(/"Idempotency-Key": key/.test(src),"one key per acknowledgement intent");
 const markAll=src.slice(src.indexOf("const markAll"),src.indexOf("const detailPageHref"));
 assert.ok(/markNoticesRead/.test(markAll)&&!/ackRemote|confirmAck/.test(markAll),"Mark all read never acknowledges");
 assert.ok(/reception \? !item\.read : !item\.acked/.test(src),"other roles keep Acknowledge on an alert that was only read");
 assert.ok(/ackFailed:/.test(src)&&/Non acquittée/.test(src),"EN/FR failure text");
});

test("no invented record numbers or misleading outcomes",()=>{
 const office=read("apps/web/components/dashboards/office/OfficeDashboard.tsx");
 assert.ok(!/invoiceNumber\?\?"4111"/.test(office),"interim bill number must come from the service");
 const queue=read("apps/web/components/offline/QueueVisibility.tsx");
 assert.ok(/r\.status==="OFFLINE"\|\|r\.status==="RETRY_LATER"/.test(queue),"an offline drain must not be reported as a finished retry");
 const wb=read("apps/web/components/notifications/NotificationWorkbench.tsx");
 assert.ok(!/\.then\(\(\)=>set(?:When|Reason)\(""\)\)/.test(wb),"refused schedule/redrive keeps the typed input");
 const cfg=read("apps/web/components/clinical/GovernedConfigPanel.tsx");
 assert.ok(/throw new Error\("invalid_response"\)/.test(cfg)&&!/String\(r\.version\?\?r\.policyVersion\)/.test(cfg),"draft version must be a number returned by the service");
});

test("mobile queues never hide expired or unconfirmed changes",()=>{
 for(const f of ["apps/staff-mobile/OfflinePanel.tsx","apps/patient-mobile/OfflinePanel.tsx"]){
  const src=read(f);
  assert.ok(/r\.state === 'EXPIRED'/.test(src),f+": expired changes must be listed");
  assert.ok(/c\.queued \+ c\.submitted \+ c\.pendingDomain/.test(src),f+": header counts received-but-unconfirmed changes");
 }
 const staff=read("packages/mobile-runtime/ui/StaffHome.tsx");
 const submit=staff.slice(staff.indexOf("const submit = async"),staff.indexOf("return <>",staff.indexOf("const submit = async")));
 assert.ok(/\} catch \{/.test(submit)&&/pendingCommand\.current\.id/.test(submit),"keep-on-device shows a failure and reuses one command id");
});

test("fleet rollout evidence route passes the proxy shape check",async()=>{
 const policy=await import(pathToFileURL(join(root,"apps/web/lib/fleet/proxy-policy.ts")).href);
 const U="11111111-1111-4111-8111-111111111111";
 assert.ok(policy.isSafeSegments(["rollouts",U,"cells",U,"evidence"])&&policy.isAllowed("POST",`rollouts/${U}/cells/${U}/evidence`));
});

test("the uuid intent store replays on a lost answer and settles on a definite one",async()=>{
 const {intentIds}=await import(pathToFileURL(join(root,"apps/web/lib/uuid.ts")).href);
 let n=0;const ids=intentIds(()=>"id-"+(++n));
 const a=ids.id("x");ids.settle("x",0);assert.equal(ids.id("x"),a,"status 0 keeps the key");
 ids.settle("x",503);assert.equal(ids.id("x"),a,"5xx keeps the key");
 ids.settle("x",200);assert.notEqual(ids.id("x"),a,"success settles the key");
});

test("vitals, medication, bed and imaging commands keep one id per intent",()=>{
 const obs=read("apps/web/components/observations/ObservationCapture.tsx");
 const batch=obs.slice(obs.indexOf("const submitVitalsBatch"),obs.indexOf("const submit=useCallback"));
 assert.ok(/commandId:c\.commandId\}/.test(batch)&&/body:JSON\.stringify\(\{\.\.\.command,expectedRevision:rev\}\)/.test(batch),"the vitals send loop resends the stored command ids");
 assert.ok(/if\(r\.status<500\)for\(let k=i;/.test(batch),"only a definite refusal renews the refused and later commands");
 assert.ok(/batch\.current\.key!==key/.test(batch)&&/b\.next=i\+1/.test(batch),"changed readings are a new intent; confirmed steps are not resent");
 const med=read("apps/web/components/medication/MedicationWorkbench.tsx");
 assert.ok(/const intent=key\+" "\+route\+" "\+JSON\.stringify\(body\)/.test(med),"an edited draft is a new intent");
 const beds=read("apps/web/components/beds/BedBoard.tsx");
 assert.ok(!/commandId:uuidV4\(\)/.test(beds),"override discharge keeps its id");
 assert.equal(beds.match(/void run\("service\/"\+bed\.bedId,\{[^}]*\},\["service"/g)?.length,2,"bed service changes carry an intent key");
 const meta=beds.slice(beds.indexOf("const setMeta"),beds.indexOf("const bedsEpoch"));
 assert.ok(meta.indexOf("setEvsMeta")>meta.indexOf("if(r.ok)"),"bed markers change only after the service confirms");
 const img=read("apps/web/components/imaging/ImagingWorkbench.tsx");
 assert.ok(!/viewer-launch",\{commandId:uuidV4\(\)\}/.test(img),"viewer launch keeps one id per study");
});

test("second wave: m36, consultation points, m29, triage queue, programmes, insurance and m14 keep one key per intent",()=>{
 const m36=read("apps/web/lib/devices-and-gateways/client.ts");
 assert.ok(!/commandId:opts\?\.commandId\?\?uuidV4\(\)/.test(m36)&&/clientIntents\.settle\(intent,r\.status\)/.test(m36),"m36 writes keep one commandId per intent");
 const points=read("apps/web/components/consultation/ConsultationPoints.tsx");
 assert.ok(!/"Idempotency-Key":uuidV4\(\)/.test(points),"consultation point key kept per intent");
 for(const f of ["apps/web/components/facility-configuration/M29Impact.tsx","apps/web/components/facility-configuration/AwaitingApproval.tsx"]){
  const src=read(f);
  assert.ok(!/transitionBody\([^)]*uuidV4\(\)\)/.test(src)&&!/post\([^;]*uuidV4\(\)\)/.test(src),f+": approval key kept per intent");
 }
 const triage=read("apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx");
 assert.ok(/if\(sending\.current\)return;/.test(triage)&&/clientIntents\.id\(intent\)/.test(triage),"triage queue: one command at a time, id per intent");
 const exchange=read("apps/web/components/programmes/ExchangeWorkspace.tsx");
 assert.ok(!/setKey\(uuidV4\(\)\)/.test(exchange)&&/keys\.id\(intent\)/.test(exchange),"programmes key bound to address and inputs");
 const insurance=read("apps/web/components/insurance/InsuranceWorkbench.tsx");
 assert.ok(!/response\.data\.findings/.test(insurance),"a 2xx without a body is still reported as saved");
 const m14=read("apps/web/components/surgery-and-theatre/M14Workbench.tsx");
 assert.ok(/answers recorded/.test(m14)&&/réponses enregistrées/.test(m14),"a partly recorded checklist says how many answers were saved");
});
