// Owner's order of 23 December 2026: everything a hospital can configure has its screen in the administrator's settings pages (M29-S01).
// Fails when a registered setting has none, when a form would send a key the service or the browser proxy refuses, or when a change needs no right.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync,readdirSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
import {presentInput,proposal,switchedOff,unanswered,valueAt} from "../apps/web/lib/facility-configuration/facility-settings.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const settings=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));
const ways=JSON.parse(read("registers/facility-settings-forms.json"));
const J=s=>"services/"+s;
const SERVICE={ // where the settings of each module API are declared, and the file that checks the right before a change
 "/api/blood-bank/proxy/facility-settings":"operations","/api/billing-and-cashier/proxy/settings":"operations",
 "/api/hr/proxy/facility-settings":J("hr-payroll-core/src/main/java/org/medicuria/hr/FacilitySettings.java"),
 "/api/programmes/proxy/facility-settings":J("programmes-core/src/main/java/org/medicuria/programmes/FacilitySettings.java"),
 "/api/reliability/proxy/facility-settings":J("reliability-core/src/main/java/org/medicuria/reliability/FacilitySettings.java"),
 "/api/analytics/proxy/facility-settings":J("analytics-core/src/main/java/org/medicuria/analytics/FacilitySettings.java"),
 "/api/nutrition/proxy/facility-settings":J("nutrition-core/src/main/java/org/medicuria/nutrition/FacilitySettings.java"),
 "/api/offline/proxy/facility-settings":J("offline-sync-core/src/main/java/org/medicuria/offline/FacilitySettings.java"),
 "/api/fleet/proxy/facility-settings":J("cell-lifecycle-core/src/main/java/org/medicuria/fleet/FacilitySettings.java"),
 "/api/privacy/proxy/facility-settings":J("privacy-core/src/main/java/org/medicuria/privacy/PersonRules.java"),
 "/api/integrations/proxy/facility-settings":J("integration-management-core/src/main/java/org/medicuria/integrationmanagement/IntegrationStore.java"),
};
const OPERATIONS=J("operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java");
const sourceOf=base=>{const s=SERVICE[base]??(/^\/api\/operations\/proxy\/M\d\d\/facility-settings$/.test(base)?"operations":null);return s==="operations"?OPERATIONS:s;};

test("every registered setting has a way to be changed, or says where it is set at installation",()=>{
 assert.deepEqual(settings.filter(s=>!["module","form","page","installation","profile","governance"].includes(s.web.screen)).map(s=>s.key),[]);
 assert.deepEqual(settings.filter(s=>s.state==="gap").map(s=>s.key),[]);
 for(const s of settings.filter(x=>x.web.screen==="installation")){assert.ok(s.changedEn&&s.changedFr,s.key);assert.equal(s.web.write,undefined,s.key);}
 for(const s of settings.filter(x=>x.web.screen==="form"))assert.ok(s.web.write?.path&&s.web.write.fields.length,s.key);
});
test("the payment settings added on 23 December have their form too",()=>{
 for(const key of ["workflowRules.maternity.payment_before_visit","workflowRules.maternity.payment_before_planned_birth","specialty_sessions_wait_for_payment"])
  assert.ok(["module","form"].includes(settings.find(s=>s.key===key)?.web.screen),key);
});
// Some services keep a group of their settings in a file beside FacilitySettings.java.
const folders=new Map();
// The job picks of operations are named by a constant of DecisionJobs; only a constant that stands in a SettingSpec counts as declared.
const jobKeys=Object.fromEntries([...read("services/operations-core/src/main/java/org/medicuria/operations/api/DecisionJobs.java").matchAll(/\b([A-Z_]+)="([a-z][a-z0-9_]+_jobs)"/g)].map(m=>[m[1],m[2]]));
const withJobKeys=text=>text.replace(/SettingSpec\.text\(DecisionJobs\.([A-Z_]+)/g,(all,name)=>jobKeys[name]?`SettingSpec.text("${jobKeys[name]}"`:all);
// A key may also be a constant of a class beside it: SettingSpec.number(MedicineSupplyRelay.TELL, ...).
const constantOf=(dir,cls,name)=>{const p=dir+"/"+cls+".java";return existsSync(new URL("../"+p,import.meta.url))?read(p).match(new RegExp("\\b"+name+"\\s*=\\s*\"([a-z][a-z0-9_]+)\""))?.[1]:undefined;};
const withNeighbours=(dir,text)=>text.replace(/(SettingSpec\.[a-zA-Z]+\()([A-Z]\w+)\.([A-Z_]+)/g,(all,call,cls,name)=>{const key=constantOf(dir,cls,name);return key?`${call}"${key}"`:all;});
const declared=file=>{const dir=path.posix.dirname(file);if(!folders.has(dir))folders.set(dir,withJobKeys(readdirSync(new URL("../"+dir,import.meta.url)).filter(f=>f.endsWith(".java")).map(f=>withNeighbours(dir,read(dir+"/"+f))).filter(t=>/SettingSpec\.|new SettingSpec\(|new Spec\(|class PersonRules /.test(t)).join("\n")));return folders.get(dir);};
test("a module setting is one its service knows, under a key its table and the browser proxy accept",()=>{
 for(const s of settings.filter(x=>x.web.screen==="module")){
  const {base,key}=s.web.module,file=sourceOf(base);
  assert.ok(file,base+" has no known service");
  assert.match(key,/^[a-z][a-z0-9_]{2,59}$/,s.key);
  assert.ok(declared(file).includes('"'+key+'"'),`${file} and the files beside it do not know ${key}`);
 }
 const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
 for(const part of ["extraGet.push(/^M31\\/facility-settings$/)","extraPost.push(/^M31\\/facility-settings\\/[a-z][a-z0-9_]{2,59}$/)"])assert.ok(proxy.includes(part),part);
});
test("a setting a service keeps is in the register, so it reaches the settings pages",()=>{
 const registered=new Set(settings.filter(s=>s.web.module).map(s=>s.web.module.key)),missing=[];
 for(const file of new Set([OPERATIONS,...Object.values(SERVICE).filter(x=>x!=="operations")]))
  for(const m of declared(file).matchAll(/(?:(?:SettingSpec\.\w+|new SettingSpec|new Spec)\(\s*|\b[A-Z_]+=)"([a-z][a-z0-9_]{2,59}_second_person|(?<!=")[a-z][a-z0-9_]{2,59})"/g))if(!registered.has(m[1]))missing.push(m[1]+" ("+file.split("/")[1]+")");
 assert.deepEqual(missing,[]);
});
test("a page that owns a setting still sends its change",()=>{
 for(const p of ways.pages){assert.ok(existsSync(new URL("../"+p.file,import.meta.url)),p.file);assert.ok(read(p.file).includes(p.text),p.file+" no longer sends "+p.text);}
});
test("every change is refused by the server without the right",()=>{
 for(const base of new Set(settings.filter(x=>x.web.screen==="module").map(s=>s.web.module.base))){
  const file=sourceOf(base),java=read(file);
  // The privacy rules: whoever changes one and whoever decides on the change need the same right.
  if(file.endsWith("/PersonRules.java")){assert.equal(java.match(/public PrivacyStore\.Reply (?:change|decide)\([^{]*\{\s*a\.requireSetting\("m32:case_review"\);/g)?.length,2,file);continue;}
  assert.match(java,file===OPERATIONS?/a\.requireAny\(editPermission\(module\),settingsPermission\(module\)\)/:/a\.require\((?:Perm\.[A-Z_]*(?:MANAGE|RELEASE)|"m35:[a-z_-]+")\)|a\.requireHrSettings\(\);\r?\n/,file);
 }
 const m37=read(J("operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java"));
 assert.match(m37.slice(m37.indexOf("putDoctorOnDutyRole(")),/^putDoctorOnDutyRole\([^{]*\{\s*a\.requireAny\("m37:approve",SETTINGS\)/);
});
test("a form opens on the values in force, so what is not touched is sent back unchanged",()=>{
 const lab=settings.find(s=>s.key==="lab.qcStopOnFail").web,now={statTurnaroundMinutes:45,qcStopOnFail:true,version:4};
 const input=presentInput(lab,now);
 assert.equal(input.qcStopOnFail,true);assert.equal(input.statTurnaroundMinutes,"45");
 const sent=proposal(lab.write,{...input,reasonCode:"HOSPITAL_POLICY"},"c",now);
 assert.equal(sent.body.qcStopOnFail,true);assert.equal(sent.body.expectedVersion,4);
 // A yes/no whose present value is not in the answer is asked for, never sent as "no".
 assert.equal(unanswered(lab.write,presentInput(lab,{})),"qcStopOnFail");
});
test("switching an automatic safety check off is recognised; other changes are not",()=>{
 const lab=settings.find(s=>s.key==="lab.qcStopOnFail").web.write;
 assert.deepEqual(switchedOff(lab,{qcStopOnFail:true},{qcStopOnFail:false}).map(f=>f.name),["qcStopOnFail"]);
 assert.deepEqual(switchedOff(lab,{qcStopOnFail:false},{qcStopOnFail:false}),[]);
 for(const key of ways.safety){const s=settings.find(x=>x.key===key);assert.equal(s.safety,true,key);if(s.web.screen==="form")assert.ok(s.web.write.fields.some(f=>f.safety),key);}
});
test("nested, text and list values are sent in the shape their service takes",()=>{
 const wards=settings.find(s=>s.key==="m04.wards.roundHours").web;
 const now={values:{roundHours:2,taskLateMinutes:30,feverTenthsC:380,lowSpo2:92,slowPulse:50,fastPulse:120,fastBreathing:24,cleanBeforeReuse:true,isolationWarning:true}};
 assert.deepEqual(proposal(wards.write,{...presentInput(wards,now),reasonCode:"STAFFING"},"c",now).body,{commandId:"c",values:now.values,reasonCode:"STAFFING"});
 const pin=settings.find(s=>s.key==="m33.emergencyAccess.pinRecheck").web,signin={values:{epr:"true"}};
 assert.deepEqual(proposal(pin.write,{...presentInput(pin,signin),reason:"Hospital rule"},"c",signin).body.values,{epr:"true"});
 const rules=settings.find(s=>s.key==="nursingWardRound.worryingAnswers").web,rounds={version:1,diagnosisChecks:{"*":["PAIN"]},worryingRules:[{kind:"PAIN",field:"score",atLeast:4,reason:"x"}]};
 assert.deepEqual(proposal(rules.write,{...presentInput(rules,rounds),reasonCode:"STAFFING"},"c",rounds).body.worryingRules,rounds.worryingRules);
 assert.equal(valueAt({settings:[{key:"m18.portalOpen",value:true}]},"settings.key=m18\\.portalOpen.value"),true,"a key with dots can be picked");
});
// The real card, rendered with the answer of the service: the editor is offered only to a person the service says may change the value.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),app=createRequire(path.join(root,"apps/web/package.json"));
const React=app("react"),{renderToStaticMarkup}=app("react-dom/server"),ts=app("typescript");
const native=new Map();
for(const f of ["app-shell/workforce-routes.mjs","facility-configuration/setting-rights.mjs"])native.set(path.join(root,"apps/web/lib",f),await import(pathToFileURL(path.join(root,"apps/web/lib",f)).href));
let holds=true;
const cache=new Map();
function load(file){
 if(native.has(file))return native.get(file);
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file.replace(/\.mjs$/,".ts"),compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const need=name=>{
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("/viewer-access"))return {useMayChange:()=>holds};
  if(name.endsWith("/dashboards/kit"))return new Proxy({__esModule:true},{get:(o,k)=>k in o?o[k]:k==="useInFrontConfirm"?()=>null:({children,message,open,title})=>open===false?null:React.createElement("div",{"data-kit":String(k)},title,message,children)});
  if(name==="next/link")return {__esModule:true,default:({children,...p})=>React.createElement("a",p,children)};
  if(!name.startsWith("."))return app(name);
  const at=path.resolve(path.dirname(file),name);
  const found=[at,at+".ts",at+".tsx",at+".mjs",at+"/index.ts",at+"/index.tsx"].find(x=>/\.[a-z]+$/.test(x)&&existsSync(x));
  if(found?.endsWith(".json"))return JSON.parse(readFileSync(found,"utf8"));
  return load(found??at);
 };
 new Function("require","module","exports",out)(need,module,module.exports);return module.exports;
}
const {SettingCard}=load(path.join(root,"apps/web/components/facility-configuration/SettingsRegister.tsx"));
const card=(key,answer,locale="en")=>renderToStaticMarkup(React.createElement(SettingCard,{s:settings.find(s=>s.key===key),locale,read:answer&&{state:"ready",data:answer},reload(){}}));
/** Every button, field or list except the "?" that only explains the setting, known by its own mark. */
const CONTROL=/<button(?![^>]*\sdata-explain-button)|<input|<select/;
test("a wrong role sees the value and who changes it, and gets no editor",()=>{
 assert.match("<button type=\"button\">",CONTROL);assert.doesNotMatch("<button data-explain-button=\"true\">",CONTROL);
 const one=canEdit=>({canEdit,settings:[{key:"trips_wait_for_payment",type:"INTEGER",labelEn:"x",labelFr:"x",value:1,default:0,min:0,max:1,locked:[],version:2}]});
 assert.match(card("trips_wait_for_payment",one(true)),/role="switch"/);
 const refused=card("trips_wait_for_payment",one(false));
 assert.doesNotMatch(refused,CONTROL);assert.match(refused,/Your job can see (?:it|this value), not change it\./);
 holds=false;
 try{assert.doesNotMatch(card("workflowRules.medication.manual_dose_second_person",{medication_manual_dose_second_person:true}),CONTROL);}finally{holds=true;}
});
test("a value set at installation is read-only and says where it is changed, in both languages",()=>{
 for(const [locale,words] of [["en","Where it is changed"],["fr","Où elle se modifie"]]){
  const html=card("m37.callbackKeys",undefined,locale);
  assert.doesNotMatch(html,CONTROL);assert.ok(html.includes(words),locale);
 }
});
test("a form waits for the values in force before it can be opened",()=>{
 assert.doesNotMatch(card("lab.qcStopOnFail",undefined),CONTROL);
 assert.match(card("lab.qcStopOnFail",{statTurnaroundMinutes:45,qcStopOnFail:true,version:4}),/role="switch"[^>]*checked=""/);
});
test("no secret and no safety rule of the platform becomes a value on the page",()=>{
 for(const s of settings.filter(x=>x.type==="secret")){assert.equal(s.web.write,undefined,s.key);assert.notEqual(s.web.screen,"module",s.key);}
});
