// The "?" of the control panel (owner, 27 December 2026: "explain rules in settings with ? and when hovered explain what it does").
import test,{after} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {nameAndWords,placeOf,switchHelp} from "../apps/web/lib/facility-configuration/setting-view.ts";
import {SECTION_HELP,firstSentence,plainBasis,riskOf,rowLine,told} from "../apps/web/lib/facility-configuration/setting-help.ts";
import {FORM_HELP,formHelp} from "../apps/web/lib/facility-configuration/form-help.ts";
const at=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const all=JSON.parse(at("apps/web/lib/facility-configuration/facility-settings.json"));
const LANGS=[["en","En","On","Off"],["fr","Fr","Activé","Désactivé"]];
const plain=v=>v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
/** What is wrong with the explanation of a setting; empty when it is good. The sentence tells its author what to write in the register. */
function wrong(s){
 return LANGS.flatMap(([,L,on,off])=>{
  const help=s["help"+L]?.trim()??"",say=w=>`${s.key}: help${L} ${w}`;
  if(!help)return [say("is missing: say in plain words what the setting does")];
  if(!/^\S.*[.!?)]$/s.test(help)||help.split(/\s+/).length<8)return [say("is not a full sentence: "+help)];
  if(plain(help)===plain(nameAndWords(s["label"+L]).name))return [say("only repeats the name")];
  if(/\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b|\bM\d\d\b/.test(help))return [say("shows a code: "+help)];
  if(placeOf(s)!=="switches")return [];
  const t=told(switchHelp(help,on,off));
  return t.on&&t.off?[]:[say(`must say both "${on}: …" and "${off}: …"`)];
 });
}
test("every setting is explained in both languages, and a switch says what on and what off means",()=>{
 assert.ok(all.length>800);
 assert.deepEqual(all.flatMap(wrong),[]);
});
test("a rule whose explanation names a risk for patients warns before it is switched off",()=>{
 const harms=/patient|blood|bleeding|bedside|vaccine|\bmeal\b/i;
 const risky=all.filter(s=>harms.test(told(s.helpEn).risk));
 assert.ok(risky.length>=12);
 assert.deepEqual(risky.filter(s=>!s.safety).map(s=>s.key+": add it to \"safety\" in registers/facility-settings-forms.json"),[]);
 assert.equal(told("On: two. Off: one. The risk: a meal leaves.").risk,"A meal leaves.");
 assert.equal(told("Activé : deux. Désactivé : un. Risque si désactivé : une erreur passe.").risk,"Une erreur passe.");
});
test("a rule that takes a check away when it is switched on warns the right way round",async()=>{
 const {safety,safetyWhenOn}=JSON.parse(at("registers/facility-settings-forms.json"));
 const {checkTakenAway,switchedOff}=await import("../apps/web/lib/facility-configuration/facility-settings.ts");
 assert.deepEqual(safetyWhenOn.filter(k=>safety.includes(k)),[]);
 for(const key of safetyWhenOn){
  const s=all.find(x=>x.key===key);
  assert.equal(s?.safetyWhenOn,true,key);assert.match(riskOf(s,"en"),/When it is on, work goes on without a check/);assert.match(riskOf(s,"fr"),/Activé, le travail continue/);
  if(s.web.module||s.web.screen==="page")continue; // Changed in a form of its own, without these marks.
  const w=s.web.write,f=w.fields.filter(x=>x.safetyWhenOn).map(x=>x.name);assert.ok(f.length,key);
  const set=v=>Object.fromEntries(f.map(n=>[n,v]));
  assert.equal(checkTakenAway(w,set(false),set(true)).length,f.length,key);assert.equal(checkTakenAway(w,set(true),set(false)).length,0,key);assert.equal(switchedOff(w,set(false),set(true)).length,0,key);
 }
 // Three rules are changed in a form of the pharmacy or of the dose rules, which says the same in its own words.
 const {PHARMACY_RULES:own,weakerPolicy}=await import("../apps/web/lib/facility-configuration/medicine-settings.ts");
 const technician=own["m13.dispensing.technicianMayDispense"].weaker,advice=own["m13.counselling.blocksHandover"].weaker;
 assert.ok(technician.when(true)&&!technician.when(false)&&advice.when(false)&&!advice.when(true));
 assert.equal(weakerPolicy({bedsideWitnessPin:true},{bedsideWitnessPin:false}).length,1);assert.equal(weakerPolicy({bedsideWitnessPin:false},{bedsideWitnessPin:true}).length,0);
 // One person validating, receiving or signing alone is always such a rule where patients are concerned.
 const alone=/(ownResult|samePerson|onePerson|one_person|single_person|same_person)/i,care=/^M(0[1-9]|1[0-8]|22|25|26)$/;
 assert.deepEqual(all.filter(s=>care.test(s.module)&&alone.test(s.key)&&!s.safety&&!s.safetyWhenOn).map(s=>s.key),[]);
});
test("the fields with a form of their own are explained by the same rules, and every sign-in row has its words",async()=>{
 const as=(id,[en,fr])=>({key:id,labelEn:id,labelFr:id,helpEn:en,helpFr:fr,type:/^On: /.test(en)||/^Activé/.test(fr)?"INTEGER":"text",min:0,max:1,web:{module:{base:"/x",key:id}}});
 assert.deepEqual(Object.entries(FORM_HELP).flatMap(([id,w])=>wrong(as(id,w))),[]);
 const {SPEC}=await import("../apps/web/lib/identity-and-access/admin-it/spec.ts");
 for(const r of SPEC.settings.flatMap(x=>x.rows))assert.ok(formHelp(r.k,"en"),r.k);
 const used=["ProfileSection.tsx","GovernanceSettingsForm.tsx","control-panel/DirectorExtras.tsx","control-panel/Backups.tsx"].map(f=>at("apps/web/components/facility-configuration/"+f)).join("\n");
 for(const [,id] of used.matchAll(/<FieldHelp id="(\w+)"|help="(\w+)"/g).map(m=>[m[0],m[1]??m[2]]))assert.ok(formHelp(id,"fr"),id);
 for(const f of ["defaultLanguage","dateFormat","timeFormat","defaultCurrency"])assert.ok(formHelp(f,"en"),f);
 assert.equal(formHelp("address","en"),"");
});
test("a missing, copied or half explanation is found",()=>{
 const s={key:"k",labelEn:"Discounts need approval",labelFr:"Remises à approuver",type:"INTEGER",min:0,max:1,web:{module:{base:"/x",key:"k"}}};
 assert.equal(wrong(s).length,2);
 assert.match(wrong({...s,helpEn:"On: the finance manager approves each discount first.",helpFr:"Activé : le responsable approuve chaque remise. Désactivé : le caissier décide seul."})[0],/helpEn must say both/);
});
test("the text is cut into what it does, on and off, and the row shows one sentence of it",()=>{
 const help="It counts at the desk. On (default): the patient waits. It is safer. Off: the patient goes on.";
 assert.deepEqual(told(help),{what:"It counts at the desk.",on:"The patient waits. It is safer.",off:"The patient goes on.",risk:""});
 assert.deepEqual(told("Activé (défaut) : il attend. Désactivé : il continue."),{what:"",on:"Il attend.",off:"Il continue.",risk:""});
 assert.equal(rowLine(help,false),"The patient goes on.");assert.equal(rowLine(help,null),"It counts at the desk.");
 assert.equal(firstSentence("Fever from 38.5 °C is marked. The nurse is told."),"Fever from 38.5 °C is marked.");
 assert.equal(plainBasis("The drawing hides it (V1156)."),"The drawing hides it.");
});
test("the risk names a safety check, a clinical value and what stops",()=>{
 const s={module:"M19",web:{write:{fields:[{name:"a",offEn:"Patients can no longer pay.",offFr:"Les patients ne peuvent plus payer."}]}}};
 assert.match(riskOf({...s,safety:true},"en"),/^Patients can no longer pay\. .*protects patients/);assert.match(riskOf(s,"fr"),/plus payer\. .*argent/);
 assert.match(riskOf({module:"M15",helpEn:"On: two people. Off: one person. Risk: a wrong bag leaves.",web:{}},"en"),/^A wrong bag leaves\. /);
 assert.match(riskOf({module:"M11",clinical:true,web:{}},"en"),/harm patients/);
});
test("every section heading has its words in both languages",()=>{
 for(const [id,[en,fr]] of Object.entries(SECTION_HELP))assert.ok(en.length>60&&fr.length>60&&en!==fr,id);
 for(const f of ["Overview","Modules","Server","Backups","Links","Workflows","History"])assert.ok(SECTION_HELP[/<Head about="(\w+)"/.exec(at(`apps/web/components/facility-configuration/control-panel/${f}.tsx`))[1]],f);
});

// The component itself, on a real page tree.
const app=createRequire(new URL("../apps/web/package.json",import.meta.url)),ts=app("typescript"),{JSDOM}=app("jsdom");
const dom=new JSDOM("<!doctype html><div id=root></div><button id=other>x</button>",{url:"https://hospital.test/"});
for(const k of ["window","document","HTMLElement","Element","Node","Event"])Object.defineProperty(globalThis,k,{value:k==="window"?dom.window:dom.window[k],configurable:true,writable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=app("react"),{createRoot}=app("react-dom/client"),h=React.createElement,act=React.act;
const m={exports:{}};
new Function("require","module","exports",ts.transpileModule(at("apps/web/components/facility-configuration/Explain.tsx"),{fileName:"Explain.tsx",compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)
 (id=>id.endsWith(".css")?{__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})}:id.endsWith("/form-help")?{formHelp}:id.endsWith("/setting-help")?{told}:app(id),m,m.exports);
const {Explain,Facts}=m.exports,root=createRoot(document.getElementById("root"));
await act(async()=>root.render(h("div",null,h(Explain,{name:"First",lead:"It does this.",locale:"en"},h(Facts,{rows:[["Standard value","On"],["Allowed",""]]}),h("a",{href:"#x"},"page")),h(Explain,{name:"Seconde",lead:"Elle fait cela.",locale:"fr"}))));
after(()=>{dom.window.close();});
const [one,two]=[...document.querySelectorAll("[data-explain-button]")],isOpen=b=>b.getAttribute("aria-expanded")==="true",box=b=>document.getElementById(b.getAttribute("aria-controls"));
const fire=(el,type,more={})=>act(async()=>{const e=new dom.window.MouseEvent(type,{bubbles:true,cancelable:true,...more});Object.defineProperty(e,"pointerType",{value:more.pointerType??"mouse"});el.dispatchEvent(e);});
const tap=async el=>{await fire(el,"pointerdown",{pointerType:"touch"});await act(async()=>el.focus());await fire(el,"click");};
const pause=ms=>act(()=>new Promise(r=>setTimeout(r,ms)));
test("the button is named and described for a screen reader, and an empty fact is left out",()=>{
 assert.equal(one.getAttribute("aria-label"),"What does “First” do?");assert.equal(two.getAttribute("aria-label"),"À quoi sert « Seconde » ?");
 assert.equal(document.getElementById(one.getAttribute("aria-describedby")).textContent,"It does this.");
 assert.equal(box(one).querySelectorAll("dt").length,1);assert.equal(isOpen(one),false);
});
test("the pointer opens it, may rest on the box, and closes it by leaving",async()=>{
 await fire(one,"pointerover",{relatedTarget:document.body});await pause(180);assert.equal(isOpen(one),true);
 await fire(one,"pointerout",{relatedTarget:box(one)});await fire(box(one),"pointerover",{relatedTarget:one});await pause(380);assert.equal(isOpen(one),true,"it stays while the pointer is on it");
 await fire(box(one),"pointerout",{relatedTarget:document.body});await pause(380);assert.equal(isOpen(one),false);
});
test("the keyboard opens it, Escape closes it and nothing behind it",async()=>{
 let behind=0;const seen=()=>{behind++;};document.addEventListener("keydown",seen);
 await act(async()=>one.focus());assert.equal(isOpen(one),true);
 await act(async()=>box(one).querySelector("a").focus());assert.equal(isOpen(one),true,"its link can be reached");
 await act(async()=>{document.activeElement.dispatchEvent(new dom.window.KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}));});
 assert.equal(isOpen(one),false);assert.equal(document.activeElement,one);assert.equal(behind,0);
 document.removeEventListener("keydown",seen);
 await act(async()=>one.blur());
});
test("a tap opens it, a second tap closes it, a tap outside closes it, and only one is open",async()=>{
 await tap(one);assert.equal(isOpen(one),true);await tap(one);assert.equal(isOpen(one),false);
 await tap(one);await tap(two);assert.deepEqual([isOpen(one),isOpen(two)],[false,true]);
 await fire(document.getElementById("other"),"pointerdown",{pointerType:"touch"});assert.equal(isOpen(two),false);
});
