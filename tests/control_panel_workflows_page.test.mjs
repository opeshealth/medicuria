// Control panel, section Workflows (drawing 23): each journey step by step, with the settings that decide a step on that step.
import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {existsSync,readFileSync} from "node:fs";
import ts from "typescript";
import {WORKFLOWS} from "../apps/web/lib/facility-configuration/workflows.ts";
import {valueAt} from "../apps/web/lib/facility-configuration/facility-settings.ts";
import {differs,nameAndWords} from "../apps/web/lib/facility-configuration/setting-view.ts";
const url=p=>new URL("../"+p,import.meta.url),read=p=>readFileSync(url(p),"utf8"),dir="apps/web/components/facility-configuration/control-panel/";
const app=createRequire(url("apps/web/package.json")),{createElement:h,createContext}=app("react"),{renderToStaticMarkup}=app("react-dom/server");
const register=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")),byKey=new Map(register.map(s=>[s.key,s]));
const source=read(dir+"Workflows.tsx");
const css=new Proxy({},{get:(_,k)=>k==="__esModule"?false:String(k)});
let reads={},asked=[];
// The page itself, drawn on the server with stand-ins for the parts that have their own tests.
const page=(()=>{
 const out=ts.transpileModule(source,{fileName:"Workflows.tsx",compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,module={exports:{}};
 const parts={
  "next/link":{__esModule:true,default:({children,...p})=>h("a",p,children)},
  "../../dashboards/kit":{StateMessage:({kind,message,action})=>h("div",{"data-state":kind},message,action),ConfirmDialog:()=>null},
  "../SettingsRegister":{SettingCard:({s})=>h("article",{"data-setting-key":s.key},s.labelEn),useReads:urls=>{asked=urls;return {reads,load:async()=>{},reload(){}};}},
  "../text":{AREA:{en:{clearSearch:"Clear",different:"Not standard"},fr:{clearSearch:"Effacer",different:"Hors standard"}}},
  "../under-settings":{Unsaved:createContext(null)},
  "../Explain":{Explain:({name,lead,children})=>h("div",{"data-explain":name},lead,children),Facts:({rows})=>h("dl",null,rows.filter(([,v])=>v).map(([k,v])=>h("div",{key:k},k,": ",v)))},"../../../lib/programmes/pages":{programmeDisplayText:t=>t},
  "./parts":{styles:css,words:l=>(en,fr)=>l==="fr"?fr:en,Head:({title,note})=>h("div",null,h("h2",null,title),note)},
  "../../../lib/facility-configuration/facility-settings.json":register,
  "../../../lib/facility-configuration/facility-settings":{valueAt},"../../../lib/facility-configuration/setting-view":{differs,nameAndWords},"../../../lib/facility-configuration/workflows":{WORKFLOWS}};
 new Function("require","module","exports",out)(n=>n.endsWith(".css")?{__esModule:true,default:css}:n in parts?parts[n]:n.startsWith("react")||n==="lucide-react"?app(n):assert.fail("unknown import "+n),module,module.exports);
 return module.exports;
})();
const draw=locale=>renderToStaticMarkup(h(page.Workflows,{locale,go(){}}));
const settings=w=>w.steps.flatMap(s=>s.settings).map(k=>byKey.get(k));

test("every journey stands in one group of the list, and has its icon",()=>{
 const listed=page.GROUPS.flatMap(g=>g.ids);
 assert.deepEqual([...listed].sort(),WORKFLOWS.map(w=>w.id).sort());
 const icons=/const ICONS[^=]*=\{(.*)\};/.exec(source)[1];
 for(const w of WORKFLOWS)assert.match(icons,new RegExp(`(^|,)"?${w.icon}"?:`),w.icon);
});
test("the page draws the journeys, and the numbered steps of the first one with their settings and pages, in both languages",()=>{
 reads={};
 for(const l of ["en","fr"]){
  const html=draw(l),w=WORKFLOWS[0];
  assert.equal(html.match(/<nav.*<\/nav>/s)[0].match(/<li>/g).length,WORKFLOWS.length);
  for(const s of w.steps){assert.ok(html.includes(s[l]),s[l]);assert.ok(html.includes(`href="${s.route.replaceAll("&","&amp;")}"`),s.route);}
  assert.ok(html.includes(l==="fr"?"lecture des valeurs":"reading the values"));
  assert.doesNotMatch(html,/undefined|\[object/);
 }
 assert.deepEqual([...new Set(asked)].sort(),[...new Set(settings(WORKFLOWS[0]).map(s=>s.web.read).filter(Boolean))].sort());
});
test("a refused value and a failed one are told apart",()=>{
 const urls=[...new Set(settings(WORKFLOWS[0]).map(s=>s.web.read).filter(Boolean))];
 reads=Object.fromEntries(urls.map((u,i)=>[u,{state:i?"denied":"failed"}]));
 const html=draw("en");
 assert.match(html,/data-state="error"/);if(urls.length>1)assert.match(html,/data-state="denied"/);
 assert.doesNotMatch(html,/from the standard/);reads={};
});
test("the line of a journey says how many settings differ only when every value was read",()=>{
 const a={key:"a",type:"integer",default:1,web:{read:"/a",valuePath:"x.y"}},b={key:"b",type:"integer",default:30,web:{read:"/b",module:{base:"/b",key:"k"}}},list={key:"c",type:"json",default:[],web:{read:"/a",valuePath:"l"}},elsewhere={key:"d",type:"integer",default:1,web:{read:""}};
 const all=[a,b,list,elsewhere],ready={"/a":{state:"ready",data:{x:{y:true},l:[1]}},"/b":{state:"ready",data:{settings:[{key:"k",value:45}]}}};
 assert.deepEqual(page.tally(all,ready),{waiting:0,denied:0,failed:0,compared:2,different:1});
 assert.equal(page.summary(8,4,page.tally(all,ready),false),"8 steps · 4 settings · 1 differs from the standard");
 assert.equal(page.summary(8,24,{waiting:0,denied:0,failed:0,compared:9,different:3},false),"8 steps · 24 settings · 3 differ from the standard");
 assert.equal(page.summary(8,24,{waiting:0,denied:0,failed:0,compared:9,different:3},true),"8 étapes · 24 paramètres · 3 diffèrent du standard");
 for(const partly of [{},{"/a":ready["/a"]},{...ready,"/b":{state:"failed"}},{...ready,"/b":{state:"denied"}}])assert.equal(page.summary(8,4,page.tally(all,partly),false),"8 steps · 4 settings");
 assert.equal(page.summary(4,1,page.tally([elsewhere],{}),false),"4 steps · 1 setting");
});
test("the search finds a journey by its name, a step or a setting, without accents and in both languages",()=>{
 const ids=q=>WORKFLOWS.filter(w=>page.found(w,q,byKey)).map(w=>w.id);
 assert.ok(ids("pharmacy").includes("pharmacy"));assert.ok(ids("resultat critique").includes("laboratory"));assert.ok(ids("bedside").includes("blood"));
 assert.ok(ids(byKey.get("privacy.guardianUnderAge").labelFr).includes("registration"));assert.deepEqual(ids("zzzz"),[]);
});
test("a long step shows its first settings, and never hides a single one",()=>{
 const n=k=>Array.from({length:k},(_,i)=>i);
 assert.equal(page.shownFirst(n(6),false).length,6);assert.equal(page.shownFirst(n(16),false).length,5);assert.equal(page.shownFirst(n(16),true).length,16);
});
test("a setting kept in a form of the panel leads to that form",()=>{
 assert.deepEqual(page.formOf({web:{screen:"governance"}}),["clinical","areaGovernance"]);assert.equal(page.formOf({web:{screen:"form"}}),null);
});
test("the safety rules that are never a setting are written on their step, in both languages",()=>{
 const fixed=WORKFLOWS.flatMap(w=>w.steps.filter(s=>s.fixedEn||s.fixedFr).map(s=>({at:w.id+"/"+s.id,...s})));
 for(const at of ["blood/bedside","ward/medicines","pharmacy/handover","accounts/approve","roster/decide-leave","payroll/approve","privacy/review","cashier/payment"])assert.ok(fixed.some(f=>f.at===at),at);
 for(const f of fixed){assert.ok(f.fixedEn&&f.fixedFr&&f.fixedEn!==f.fixedFr,f.at);for(const t of [f.fixedEn,f.fixedFr])assert.doesNotMatch(t,/\bM\d\d\b|_|'/,t);}
 assert.match(source,/Always on, never a setting/);
});
test("the drawing shows the same journeys with the same words, and opens every one in both languages",()=>{
 assert.ok(existsSync(url(dir+"Workflows.module.css")));
 const html=read("docs/drawings/23-control-panel.html"),script=html.slice(html.indexOf("<script>")+8,html.lastIndexOf("</script>"));
 const el=()=>({textContent:"",innerHTML:"",setAttribute(){},focus(){},querySelector:()=>null});
 const boxes={},document={documentElement:{},addEventListener(){},querySelector:q=>q==="#dlg dialog"?null:boxes[q]??=el()};
 const d=new Function("document","scrollTo",script+"\nreturn {WF,WG,byKey,open(id,l){L=l;at='workflows';wj=id;draw();return document.querySelector('#main').innerHTML;}};")(document,()=>{});
 assert.deepEqual(d.WF.map(w=>[w.id,w.icon,w.en,w.fr,w.ie,w.if,w.st.map(s=>[s.en,s.fr,s.we,s.wf,s.k,s.xe,s.xf])]),WORKFLOWS.map(w=>[w.id,w.icon,w.en,w.fr,w.introEn,w.introFr,w.steps.map(s=>[s.en,s.fr,s.whoEn,s.whoFr,s.settings,s.fixedEn,s.fixedFr])]));
 assert.deepEqual(d.WG,page.GROUPS);
 for(const w of WORKFLOWS){assert.ok(html.includes(`id="i-${w.icon}"`),w.icon);for(const l of ["en","fr"]){const out=d.open(w.id,l);assert.doesNotMatch(out,/undefined|\[object|NaN/,w.id);for(const s of w.steps)assert.ok(out.includes(s[l]),w.id+": "+s[l]);}}
});
