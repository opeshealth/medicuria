// "Links between services" of the control panel: the state of every hand-over, problems first, and nothing said that a service did not report.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {createRequire} from "node:module";
import * as serviceLinks from "../apps/web/lib/service-links.mjs";
const url=p=>new URL("../"+p,import.meta.url),read=p=>readFileSync(url(p),"utf8");
const app=createRequire(url("apps/web/package.json")),ts=app("typescript"),DIR="apps/web/components/facility-configuration/control-panel/";
const React=app("react"),{renderToStaticMarkup}=app("react-dom/server");
const source=read(DIR+"Links.tsx");
/** The section with its services and its buttons left out; the rest is the real code. seen: the reads the page starts with. may: the job may send a message again. */
function load(seen=null,may=true){
 const out=ts.transpileModule(source,{fileName:"Links.tsx",compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const css=new Proxy({},{get:(_,k)=>k==="__esModule"?false:String(k)}),box=({children})=>React.createElement("div",null,children);let states=0;
 const stubs={"next/link":{__esModule:true,default:({href,children})=>React.createElement("a",{href},children)},
  "../../dashboards/kit":{StateMessage:({kind,message})=>React.createElement("p",{"data-kind":kind},message)},"../../../lib/app-shell/auto-refresh":{useAutoRefresh(){}},
  "../../../lib/clinical/server-message":{serverMessage:c=>c},"../../../lib/clinical-bff":{csrfHeader:()=>({})},"../../../lib/facility-profile":{showTime:v=>"T"+v,useFacilityProfile(){}},
  "../../identity-and-access/admin-it/use-work":{useMayWork:()=>()=>may},"../../../lib/service-links.mjs":serviceLinks,"../../../lib/uuid":{intentIds:()=>({id:()=>"k",settle(){}})},"./Links.module.css":css,
  "./parts":{styles:css,words:l=>(en,fr)=>l==="fr"?fr:en,WhyDialog:()=>null,Pill:box,Head:({title,children})=>React.createElement("div",null,title,children),
   Chips:({choices})=>React.createElement("div",{"data-chips":choices.map(c=>c.id+"="+c.count).join(" ")})},
  // The first state of the section is its reads.
  react:{...React,useState:i=>React.useState(states++===0&&seen?seen:i)}};
 const module={exports:{}};
 new Function("require","module","exports",out)(n=>stubs[n]??app(n),module,module.exports);
 return module.exports;
}
const {linkRows,lostRows}=load();
const NOW=Date.parse("2026-12-26T12:00:00Z"),ago=m=>new Date(NOW-m*60000).toISOString();
const all=v=>({clinical:v,pharmacy:v,messages:v,exchange:v,insurers:v,images:v,figures:v});
const link=(aggregates,o={})=>({aggregates,events:[],running:true,late:false,waiting:0,oldestWaitingAt:null,lastDeliveredAt:ago(3),...o});
const clinical=(o={})=>({lateAfterMinutes:15,links:[],notConnected:[],timers:[],undeliveredTotal:0,undelivered:[],...o});
const lostOne=(eventType,aggregateType)=>({eventId:"e-"+eventType,eventType,aggregateType,givenUpAt:ago(9),reason:"SINK_ERROR"});
const pharmacy=(o={})=>({lateAfterMinutes:15,lastCheckedAt:ago(1),checkError:null,lastDeliveredAt:ago(2),waiting:0,oldestWaitingAt:null,refused:0,items:[],...o});
const job=(o={})=>({item_id:"j1",channel:"internal",state:"QUEUED",delivery_attempts:0,next_attempt_at:null,last_error_class:null,created_at:ago(5),dead_lettered_at:null,...o});
const messages=(o={})=>({undeliveredSince:null,lateAfterMinutes:15,queue:[],more:false,dead:[],told:[],sms:{sms:true},provider:{provider:"x"},...o});
const exchange=(o={})=>({connection:"CONFIGURED",counts:[],pausedUntil:null,oldest:null,last:ago(4),errors:{total:0},...o});
const rows=(o,lang="en")=>linkRows({...all("hidden"),...o},lang,NOW),one=(o,key)=>rows(o).find(r=>r.key.includes(key));

test("problems come first: stopped, late, not set up, then what works",()=>{
 const r=rows({clinical:clinical({links:[link(["bed"]),link(["lab_critical"],{late:true,waiting:2,oldestWaitingAt:ago(40)}),link(["imaging_critical"],{running:false,late:true})],notConnected:[{aggregates:["lab_result"],events:[]}]})});
 assert.deepEqual(r.map(x=>x.state),["stopped","late","off","working"]);
 assert.equal(r[1].waiting,2);assert.equal(r[1].oldest,ago(40));assert.match(r[2].note,/do not reach the health programmes/);
});
test("a message nobody received makes its own link late, and only that one",()=>{
 const r=rows({clinical:clinical({links:[link(["patient"],{events:["patient.merged"]}),link(["patient"],{events:["patient.updated"]}),link(["lab_critical"])],undelivered:[lostOne("patient.merged","patient")]})});
 assert.deepEqual(r.map(x=>x.lost),[1,0,0]);assert.equal(r[0].state,"late");
});
test("what waits on purpose is not late",()=>{
 const r=one({clinical:clinical({links:[link(["consultation_intent"],{waiting:4})]})},"consultation_intent");
 assert.equal(r.state,"working");assert.match(r.note,/on purpose/);
});
test("the pharmacy link: stopped without a check, late with an old or refused prescription",()=>{
 const state=o=>one({pharmacy:pharmacy(o)},"pharmacy").state;
 assert.equal(state({}),"working");assert.equal(state({lastCheckedAt:null}),"stopped");assert.equal(state({lastCheckedAt:ago(16)}),"stopped");
 assert.equal(state({waiting:1,oldestWaitingAt:ago(16)}),"late");assert.equal(state({refused:1}),"late");assert.equal(state({checkError:"M13_UNREACHABLE"}),"late");
 assert.equal(one({pharmacy:"off"},"pharmacy").state,"off");
});
test("messages to staff: a later one and one without receivers do not wait; one told by hand is no longer lost",()=>{
 const queue=[job(),job({next_attempt_at:ago(-60)}),job({last_error_class:"CONFIG",created_at:ago(900)}),job({channel:"sms"})];
 const r=one({messages:messages({queue})},"staff");assert.equal(r.waiting,1);assert.equal(r.state,"working");
 assert.equal(one({messages:messages({undeliveredSince:ago(60)})},"staff").state,"stopped");
 const dead=[job({item_id:"a",dead_lettered_at:ago(1)}),job({item_id:"b",dead_lettered_at:ago(1)})];
 assert.equal(one({messages:messages({dead,told:[{item_id:"a"}]})},"staff").lost,1);
 const unknown=one({messages:messages({dead,told:"hidden",queue:"failed"})},"staff");
 assert.equal(unknown.lost,0);assert.equal(unknown.waiting,null);assert.match(unknown.note,/could not be counted/);
 assert.deepEqual(lostRows({...all("hidden"),messages:messages({dead,told:"hidden"})},"en"),[]);
});
test("SMS, insurers and images are never called working: nothing reports their arrivals",()=>{
 assert.equal(one({messages:messages()},"sms").state,"ready");
 assert.match(one({messages:messages({provider:{provider:"unconfigured"}})},"sms").note,/no SMS company/);
 assert.equal(one({messages:messages({sms:{sms:false}})},"sms").state,"off");
 assert.equal(one({insurers:{kinds:[{kind:"TARIFF",on:true,active:1}]}},"cover").state,"ready");
 const half=one({insurers:{kinds:[{kind:"TARIFF",on:true,active:0}]}},"cover");assert.equal(half.state,"off");assert.match(half.note,/without an approved connection: tariffs/);
 assert.equal(one({images:{items:[{status:"DRAFT",content:{viewerUrl:"https://x"}}]}},"images").state,"off");
 assert.equal(one({images:{items:[{status:"ACTIVE",content:{viewerUrl:"https://x",worklistUrl:"https://y"}}]}},"images").state,"ready");
});
test("the national exchange: not set up, paused, late, with its errors",()=>{
 const state=o=>one({exchange:exchange(o)},"ohn").state;
 assert.equal(state({connection:"NOT_CONFIGURED"}),"off");assert.equal(state({pausedUntil:ago(-5)}),"stopped");assert.equal(state({pausedUntil:ago(5)}),"working");
 assert.equal(state({oldest:ago(16)}),"late");assert.equal(state({errors:{total:2}}),"late");assert.equal(state({last:null}),"ready");
 assert.equal(one({exchange:exchange({counts:[{state:"queued",n:3},{state:"applied",n:9},{state:"unknown",n:1}]})},"ohn").waiting,4);
});
test("the statistics count approved sources only",()=>{
 const f=(o={})=>({status:"VERIFIED",watermark:ago(5),stale:false,quarantined:0,...o});
 assert.equal(one({figures:[f({status:"SUSPENDED"})]},"figures").state,"off");assert.equal(one({figures:[f()]},"figures").state,"working");
 assert.match(one({figures:[f(),f({stale:true})]},"figures").note,/1 of 2/);
});
const full={clinical:clinical({links:[link(["bed"]),link(["lab_critical"])],notConnected:[["patient",["patient.merged"]],["lab_result",[]],["patient_death",[]],["consultation_call",[]],["nursing_task",[]]].map(([a,e])=>({aggregates:[a],events:e})),
 timers:[{kind:"LAB_CRITICAL",lastRunAt:ago(1),late:true}],undeliveredTotal:3,undelivered:[lostOne("lab.critical.created","lab_critical")]}),
 pharmacy:pharmacy({refused:1,items:[{deliveryId:"D1",orderRef:"abcdef0123",occurredAt:ago(4),reason:"M13_UNREACHABLE",canSendAgain:false}]}),messages:messages({dead:[job({delivery_attempts:5})]}),exchange:exchange({connection:"NOT_CONFIGURED"}),insurers:{kinds:[]},images:{items:[]},figures:[]};
test("both languages have their own plain words, without a code",()=>{
 const en=linkRows(full,"en",NOW),fr=linkRows(full,"fr",NOW);
 assert.equal(en.length,fr.length);
 for(const r of [...en,...fr])for(const t of [r.name,r.note??""])assert.doesNotMatch(t,/\bM\d\d\b|[a-z0-9]_[a-z0-9]/,t);
 for(const r of en){const f=fr.find(x=>x.key===r.key);assert.notEqual(r.name,f.name);if(r.note)assert.notEqual(r.note,f.note);}
});
test("the page draws the links, the counts and the lost messages; a line tried by itself has no button",()=>{
 for(const locale of ["en","fr"]){
  const html=renderToStaticMarkup(React.createElement(load(full).Links,{locale,go(){}}));
  assert.match(html,/data-chips="all=\d+ stopped=\d+ late=\d+ off=\d+/);
  assert.equal(html.split(locale==="fr"?"Renvoyer":"Send again").length-1,2);
  assert.match(html,locale==="fr"?/Nouvel essai automatique/:/Tried again by itself/);assert.match(html,locale==="fr"?/2 plus anciens/:/2 older ones/);
 }
});
test("loading, refused, signed out, offline and failed are different messages",()=>{
 const html=seen=>renderToStaticMarkup(React.createElement(load(seen).Links,{locale:"en",go(){}})),kind=seen=>html(seen).match(/data-kind="(\w+)">([^<]+)/).slice(1).join(": ");
 const told=[null,all("hidden"),all("login"),all("offline"),all("failed")].map(kind);
 assert.equal(new Set(told).size,5);assert.match(told[1],/^denied/);assert.match(told[4],/^error/);
 assert.match(html({...full,pharmacy:"failed"}),/Could not be read: pharmacy/);assert.match(html({...full,images:"hidden"}),/may not see: images/);
});
test("every page it opens exists, and every proxy lets its reads and commands pass",()=>{
 const catalog=read("apps/web/lib/app-shell/catalog.json");
 assert.ok(catalog.includes('"/workforce/notifications/delivery-failures-and-escalation"')&&source.includes('"/workforce/notifications/delivery-failures-and-escalation"'));
 assert.ok(existsSync(url("apps/web/app/workforce/radiology/settings/page.tsx")));
 const slugs=read("apps/web/lib/programmes/pages.ts");for(const s of ["connection","exceptions","outbox"])assert.ok(slugs.includes(`slug:"${s}"`),s);
 for(const [p,file] of [["order-deliveries","pharmacy"],["pacs-connections","imaging"],['"freshness"',"analytics"],['"uhc/adapters"',"programmes"]])assert.ok(read(`apps/web/lib/${file}/proxy-policy.ts`).includes(p),p);
});
