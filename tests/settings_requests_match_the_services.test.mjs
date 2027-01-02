// Saving a setting: the request the control panel builds for every settings address holds the fields its service accepts, and none it refuses.
// The 25 blood bank settings could not be saved, because their request carried no commandId and the operations service answered 400.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {registerHooks} from "node:module";
// The browser files name each other without an ending, as Next.js allows.
registerHooks({resolve(name,context,next){
 if(name.startsWith(".")&&!/\.(?:ts|mjs|js|json)$/.test(name)){const at=new URL(name+".ts",context.parentURL);if(existsSync(at))return next(at.href,context);}
 return next(name,context);
}});
const yaml=createRequire(import.meta.url)("js-yaml"),root=new URL("../",import.meta.url),read=p=>readFileSync(new URL(p,root),"utf8");
const {saveSetting}=await import("../apps/web/lib/settings/client.ts"),{proposal}=await import("../apps/web/lib/facility-configuration/facility-settings.ts");
const {operationsWaiting,governedWaiting}=await import("../apps/web/lib/facility-configuration/switch-off.ts");
const billing=await import("../apps/web/lib/billing-and-cashier/proxy-policy.ts"),blood=await import("../apps/web/lib/blood-bank/proxy-policy.ts");
const register=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));
const ID="11111111-1111-4111-8111-111111111111";

/** The fields of a request record of a service. */
const record=(file,name)=>{const m=read("services/"+file).match(new RegExp("public record "+name+"\\(([^)]*)\\)"));assert.ok(m,file+" "+name);return m[1].split(",").map(x=>x.trim().split(/\s+/).pop()).sort();};
const OPS="operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java";
/** Address of the browser → the request record of its service. An address that is not here fails the test: name its record when a module is added. */
const RECORDS={analytics:["analytics-core/src/main/java/org/medicuria/analytics/FacilitySettings.java","Change"],"billing-and-cashier":[OPS,"Change"],"blood-bank":[OPS,"Change"],operations:[OPS,"Change"],
 hr:["hr-payroll-core/src/main/java/org/medicuria/hr/FacilitySettings.java","Change"],integrations:["integration-management-core/src/main/java/org/medicuria/integrationmanagement/IntegrationStore.java","SettingChange"],
 nutrition:["nutrition-core/src/main/java/org/medicuria/nutrition/FacilitySettings.java","Change"],offline:["offline-sync-core/src/main/java/org/medicuria/offline/FacilitySettings.java","Change"],
 fleet:["cell-lifecycle-core/src/main/java/org/medicuria/fleet/FacilitySettings.java","Change"],
 privacy:["privacy-core/src/main/java/org/medicuria/privacy/PersonRules.java","Change"],programmes:["programmes-core/src/main/java/org/medicuria/programmes/FacilitySettings.java","Change"],
 reliability:["reliability-core/src/main/java/org/medicuria/reliability/FacilitySettings.java","Change"]};
const proxyOf=address=>address.split("/")[2],route=name=>read(`apps/web/app/api/${name}/proxy/[...segments]/route.ts`);
async function sent(base,key){
 let seen=null;globalThis.fetch=async(url,init)=>{seen={url,...init};return {ok:true,status:200,json:async()=>({settings:[],canEdit:true})};};
 assert.ok((await saveSetting(base,key,1,3,"A good reason",ID)).ok);
 return {url:seen.url,header:seen.headers["Idempotency-Key"],body:JSON.parse(seen.body)};
}
test("a setting saved alone: every address sends exactly the fields of its service's record",async()=>{
 const own=register.filter(s=>s.web.module),bases=new Map(own.map(s=>[s.web.module.base,s.web.module.key]));
 assert.ok(bases.size>=18);assert.ok(own.filter(s=>s.web.module.base==="/api/blood-bank/proxy/facility-settings").length>=25);
 for(const [base,key] of bases){
  const name=proxyOf(base),r=await sent(base,key),body={...r.body};
  assert.ok(RECORDS[name],base+" has no request record in this test");
  // The billing proxy puts the header into the body; every other proxy sends the body as it came.
  if(name==="billing-and-cashier"&&billing.isSettingsChange("POST",r.url.split("/proxy/")[1])&&/JSON\.stringify\(\{\.\.\.parsed,commandId:key\}\)/.test(route(name)))body.commandId=r.header;
  assert.deepEqual(Object.keys(body).sort(),record(...RECORDS[name]),base);
  if("commandId" in body)assert.equal(body.commandId,ID,base);
  else{assert.equal(r.header,ID,base);assert.match(route(name),/headers\["Idempotency-Key"\]=key/,base);}
 }
});
test("the blood bank request passes its proxy to the settings of module M15, and its approval carries a command too",()=>{
 const key=register.find(s=>s.web.module?.base.startsWith("/api/blood-bank/")).web.module.key;
 assert.ok(blood.policy("POST","facility-settings/"+key));
 assert.equal(blood.upstreamRoute("facility-settings/"+key),"/api/v1/operations/M15/facility-settings/"+key);
 const [q]=operationsWaiting({items:[{proposalId:ID,module:"M15",key}]}),fields=record(OPS,"ProposalDecision");
 assert.equal(blood.upstreamRoute(q.approve.path.split("/proxy/")[1]),`/api/v1/operations/M15/facility-settings/proposals/${ID}/decision`);
 assert.ok(!q.headerOnly,"the list of approvals adds commandId to the body");
 for(const step of [q.approve,q.refuse])for(const f of Object.keys({...step.body,commandId:ID}))assert.ok(fields.includes(f),f);
});
test("approving a change of the services that read the header sends the fields of their decision",()=>{
 for(const [name,type] of [["analytics","SettingDecision"],["hr","Decision"],["nutrition","Decision"]]){
  const [q]=governedWaiting(`/api/${name}/proxy/facility-settings`,{settings:[{key:"some_rule",proposal:{proposalId:ID}}]});
  assert.ok(q.headerOnly);assert.deepEqual(Object.keys(q.refuse.body).sort(),record(RECORDS[name][0],type),name);
 }
});

const contracts=new Map(),contract=file=>{if(!contracts.has(file)){const t=read("contracts/openapi/medicuria-"+file);contracts.set(file,file.endsWith("json")?JSON.parse(t):yaml.load(t));}return contracts.get(file);};
/** Address of a form → its contract and the path there. */
const C="/api/v1/clinical/",FORMS={
 "hospital-settings/proxy/workflow-rules":["clinical-workflow-rules-v1.json",C+"workflow-rules/{ruleKey}"],
 "privacy/proxy/care-consents/settings":["m32-privacy-v1.yaml","/api/v1/privacy/care-consents/settings"],"privacy/proxy/consent-followups/settings":["m32-privacy-v1.yaml","/api/v1/privacy/consent-followups/settings"],
 "clinical/triage/arrivals/settings":["m03-arrival-identify-v1.yaml","/consultation-arrivals/settings"],"clinical/triage/consultation/queue/home-settings":["m03-doctor-home-v1.json","/triage/consultation-queue/home-settings"],
 "clinical/triage/queue-calls/display-settings":["consultation-point-places-v1.json","/triage/queue-calls/display-settings"],"referrals/proxy/register-setting-propose":["referrals-registers-v1.yaml","/api/v1/referrals/registers/settings/proposals"],
 "beds/proxy/doctor-desk-settings":["m05-doctor-desk-v1.json",C+"orders/desk-settings"],"beds/proxy/ward-list-settings":["m04-adt-workflow-v1.json",C+"adt/ward-list-settings"],
 "diagnoses/proxy/settings/work-by-job":["m05-practitioner-registry-v1.json",C+"authority-settings"],"restricted-records/proxy/settings":["clinical-restricted-records-v1.json",C+"restricted-records/settings"],
 "medication/proxy/witnessListChange":["m08-medication-v1.json","/api/v1/medication/witness-list"],"medication/proxy/reviewSettingsChange":["m08-medication-v1.json","/api/v1/medication/review-settings"],"medication/proxy/roundTimesChange":["m08-medication-v1.json","/api/v1/medication/round-times"],
 "beds/proxy/ward-observation-settings":["m04-adt-workflow-v1.json",C+"adt/ward-observation-settings"],"clinical/observation-governance/settings":["m06-observation-governance-v1.json",C+"observation-settings"],
 "clinical/observation-governance/device-verification":["m06-observation-governance-v1.json",C+"observation-device-verification"],"clinical/observation-governance/device-verification/mode":["m06-observation-governance-v1.json",C+"observation-device-verification/mode"],
 "incidents/proxy/settings":["incidents-v1.json",C+"incidents/settings"],"imaging/proxy/config":["m12-imaging-v1.json","/api/v1/imaging/config"],"imaging/proxy/settings":["m12-imaging-v1.json","/api/v1/imaging/settings"],
 "operations/proxy/M14/config":["m14-drawn-rules-v1.json","/api/v1/operations/M14/config"],"patient-portal/proxy/admin/settings/changes":["m18-portal-admin-v1.yaml","/settings/changes"],
 "billing-and-cashier/proxy/print/templates":["operations-m19-billing-v1.json","/api/v1/operations/M19/billing/print/templates"],"billing-and-cashier/proxy/config/clearance-policies":["operations-m19-billing-v1.json","/api/v1/operations/M19/billing/config/{kind}"],
 "insurance/proxy/register-setting-propose":["insurance-registers-v1.yaml","/api/v1/insurance/registers/settings/proposals"],"analytics/proxy/feed-settings":["m28-analytics-v1.yaml","/feed-settings"],
 "operations/proxy/M31/signing-settings":["operations-native-signing-v1.json","/api/v1/operations/M31/signing-settings"],"operations/proxy/M31/print-settings":["operations-native-signing-v1.json","/api/v1/operations/M31/print-settings"],"audit/proxy/settings":["m34-audit-v1.yaml","/api/v1/audit/settings"],
 "audit/proxy/review-settings":["m34-audit-v1.yaml","/api/v1/audit/review-settings"],"content/proxy/governance/second-jobs":["m30-content-v1.yaml","/governance/second-jobs"],"offline/proxy/second-jobs":["m38-offline-v1.yaml","/second-jobs"],"programmes/proxy/second-jobs":["programmes-v1.yaml","/second-jobs"],
 "specialty/proxy/cfg-one-person":["specialty-configuration-v1.json","/api/v1/specialty/config/one-person"],"specialty/proxy/cfg-confidential":["specialty-configuration-v1.json","/api/v1/specialty/config/confidential"]};
/** Forms whose contract does not write the request out: the request record of the service. */
const FORM_RECORDS={"operations/proxy/M21/procurement/policy":["operations-core/src/main/java/org/medicuria/operations/ProcurementGovernanceService.java","PolicyRequest"],"patient-portal/proxy/config":["portal-core/src/main/java/org/medicuria/portal/Rules.java","ConfigValue"]};
for(const k of ["issuers","max_validity_days"]){
 FORM_RECORDS["operations/proxy/M27/authority-evidence/settings/"+k]=["operations-core/src/main/java/org/medicuria/operations/AuthorityEvidenceIssuer.java","Proposal"];
 FORM_RECORDS["referrals/proxy/evidence/settings/"+k]=["referrals-core/src/main/java/org/medicuria/referrals/AuthorityEvidenceIssuer.java","Proposal"];
}
/** Two requests that neither a contract nor a record names: what the code that reads them asks for. */
const READ_BY_HAND={
 "clinical/triage/emergency/settings":{file:"services/clinical-core/src/main/java/org/medicuria/triage/EmergencyCaseEventHttpHandler.java",says:'if(!keys.equals(Set.of("commandId","expectedVersion","observationBeds","arrivalModes","commonConcerns","reason")))',required:["commandId","expectedVersion","observationBeds","arrivalModes","commonConcerns","reason"],more:["preAlertMaxMinutes","twoPerson","observationReviewMinutes"]},
 "identity-and-access/workforce/settings/proposals":{file:"apps/web/lib/identity-and-access/workforce-proxy.mjs",says:"const values = body.values;",required:["commandId","values","reason"],more:[]}};
function contractOf(address){
 const p=address.replace(/^\/api\//,"");let m;
 if(FORMS[p])return FORMS[p];
 if((m=p.match(/^nursing\/proxy\/([a-z-]+)$/)))return ["m10-nursing-v1.json",C+"nursing/"+m[1]];
 if((m=p.match(/^lab\/proxy\/([a-z-]+)$/)))return ["m11-laboratory-v1.json",C+"lab/"+m[1]];
 if((m=p.match(/^registry\/proxy\/([a-z-]+)$/)))return ["m01-patient-registry-v1.json",C+"patients/"+m[1]];
 if((m=p.match(/^maternity\/proxy\/([a-z-]+)$/)))return ["maternity-v1.json","/"+m[1]];
 if((m=p.match(/^scheduling\/proxy\/([a-z/-]+)$/)))return ["m02-scheduling-v1.yaml","/api/v1/scheduling/"+m[1]];
 if((m=p.match(/^lab\/proxy\/config\/[A-Z_]+$/)))return ["m11-laboratory-v1.json",C+"lab/config/{kind}"];
 if((m=p.match(/^privacy\/proxy\/evidence\/settings\/[a-z_]+$/)))return ["m32-privacy-v1.yaml","/api/v1/privacy/evidence/settings/{key}"];
 if((m=p.match(/^operations\/proxy\/(connectors\/M37\/.+)$/)))return ["m37-notification-delivery-v1.json","/api/v1/operations/"+m[1]];
 if(/^pharmacy\/proxy\/second-person\/[a-z]+$/.test(p))return ["m13-pharmacy-v1.json","/api/v1/pharmacy/second-person/{rule}"];
 if(/^(?:operations\/proxy\/M\d\d\/facility-settings|billing-and-cashier\/proxy\/settings)\/[a-z0-9_]+$/.test(p))return ["operations-facility-settings-v1.json","/api/v1/operations/{module}/facility-settings/{key}"];
 return null;
}
/** The fields a form's service knows, and those it requires; `ignores`: it leaves an unknown field unread instead of refusing it. */
function accepted(w){
 const p=w.path.replace(/^\/api\//,""),hand=READ_BY_HAND[p];
 if(hand){assert.ok(read(hand.file).includes(hand.says),w.path+": the code that reads this request changed, look at it again");return {fields:[...hand.required,...hand.more],required:hand.required};}
 if(FORM_RECORDS[p]){const fields=record(...FORM_RECORDS[p]);return {fields,required:fields};}
 const at=contractOf(w.path);
 return at&&shape(...at,(w.method??"POST").toLowerCase());
}
function shape(file,at,method){
 const doc=contract(file),follow=x=>{while(x?.$ref)x=x.$ref.slice(2).split("/").reduce((o,k)=>o?.[k.replaceAll("~1","/")],doc);return x;};
 const schema=follow(follow(doc.paths?.[at]?.[method]?.requestBody)?.content?.["application/json"]?.schema);
 assert.ok(schema?.properties,file+" "+at);return {fields:Object.keys(schema.properties),required:schema.required??[],ignores:schema.additionalProperties!==false};
}
/** A value the form itself takes, in place of what a person types. */
const typed=f=>f.type==="boolean"||f.type==="flag"?true:f.options?.length?f.options[0]:f.type==="integer"||f.type==="number"?String(f.min??1):f.type==="json"?f.array?"[]":"{}":f.type==="codes"?"AB | A | B":"x".repeat(Math.max(f.min??1,5)).slice(0,f.max??300);
test("a setting saved through a form of its service: only fields of the contract, and every one it requires",()=>{
 const writes=new Set(),wrong=new Set();
 for(const s of register){
  const w=s.web.write;if(!w)continue;
  const rule=accepted(w);writes.add(w.path);
  if(!rule){wrong.add(w.path+" has no contract in this test");continue;}
  const {fields,required,ignores}=rule;
  // The shape of a typed text is another matter: here only the names of the fields count.
  const loose={...w,fields:w.fields.map(f=>({...f,shape:undefined}))},read={};
  for(const path of Object.values(w.keep??{}))read[path]=[];
  const made=proposal(loose,Object.fromEntries(w.fields.map(f=>[f.name,typed(f)])),ID,read);
  if(!made.body){wrong.add(s.key+": the form takes no value for "+made.bad);continue;}
  // The proxy of the workflow rules takes the key out of the body and into the address.
  const names=Object.keys(made.body).filter(f=>!(f==="key"&&w.path.endsWith("/workflow-rules")));
  for(const f of names)if(!fields.includes(f)&&!(ignores&&f==="commandId"))wrong.add(w.path+" does not know "+f);
  for(const f of required)if(!names.includes(f))wrong.add(w.path+" requires "+f);
 }
 assert.deepEqual([...wrong],[]);
 assert.ok(writes.size>=40,String(writes.size));
});
