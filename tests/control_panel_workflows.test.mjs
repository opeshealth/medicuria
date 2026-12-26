// The control panel shows each journey of the hospital step by step, with the settings that govern each step.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync,readdirSync} from "node:fs";
import {WORKFLOWS,workflowsOf} from "../apps/web/lib/facility-configuration/workflows.ts";
const url=p=>new URL("../"+p,import.meta.url),read=p=>readFileSync(url(p),"utf8");
const register=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));
const known=new Set(register.map(s=>s.key)),steps=WORKFLOWS.flatMap(w=>w.steps.map(s=>({w,s,at:w.id+"/"+s.id})));
const unique=(list,what)=>assert.deepEqual(list.filter((x,i)=>list.indexOf(x)!==i),[],what);
// Every address the application knows: the catalogue and the menus, read as data.
const addresses=new Set();
const collect=v=>{if(typeof v==="string"){if(v.startsWith("/workforce"))addresses.add(v);}else if(v&&typeof v==="object")Object.values(v).forEach(collect);};
for(const f of ["catalog","job-nav","role-nav"])collect(JSON.parse(read(`apps/web/lib/app-shell/${f}.json`)));
const paths=new Set([...addresses].map(a=>a.split("?")[0]));
// A folder such as [screen] answers any address, so it proves nothing: only a page with its own folder counts.
const pages=new Set(readdirSync(url("apps/web/app/workforce"),{recursive:true}).map(f=>String(f).replaceAll("\\","/")).filter(f=>/(^|\/)page\.tsx$/.test(f)&&!f.includes("[")).map(f=>"/workforce"+("/"+f).replace(/\/page\.tsx$/,"")));

test("every setting named by a step is in the register, and no key stands twice in a journey",()=>{
 assert.deepEqual(steps.flatMap(({s,at})=>s.settings.filter(k=>!known.has(k)).map(k=>at+": "+k)),[]);
 for(const w of WORKFLOWS)unique(w.steps.flatMap(s=>s.settings),w.id);
});
test("the journeys and the steps have their own names, and a journey has 4 to 9 steps",()=>{
 unique(WORKFLOWS.map(w=>w.id),"journeys");
 for(const w of WORKFLOWS){unique(w.steps.map(s=>s.id),w.id);unique(w.steps.map(s=>s.en),w.id);unique(w.steps.map(s=>s.fr),w.id);assert.ok(w.steps.length>=4&&w.steps.length<=9,w.id);}
 for(const id of [...WORKFLOWS.map(w=>w.id),...steps.map(x=>x.s.id)])assert.match(id,/^[a-z]+(-[a-z]+)*$/);
});
test("both languages are filled, in plain words without a code",()=>{
 const same=new Set(["Consultation","Transport","Patient","Incidents"]); // the same word in English and French
 const pairs=[...WORKFLOWS.flatMap(w=>[[w.en,w.fr],[w.introEn,w.introFr]]),...steps.flatMap(({s})=>[[s.en,s.fr],[s.whoEn,s.whoFr]])];
 for(const [en,fr] of pairs){
  for(const t of [en,fr]){assert.ok(t?.trim(),"empty beside "+(en||fr));assert.doesNotMatch(t,/\bM\d\d\b|[a-z0-9]_[a-z0-9]|[a-z]\.[a-zA-Z]|'/,t);}
  if(!same.has(en))assert.notEqual(en,fr);
 }
});
test("every icon exists, and every step leads to a page of the application",()=>{
 for(const w of WORKFLOWS)assert.ok(existsSync(url(`node_modules/lucide-react/dist/esm/icons/${w.icon}.js`)),w.id+": "+w.icon);
 const lost=steps.filter(({s})=>s.route.includes("?")?!addresses.has(s.route):!paths.has(s.route)&&!pages.has(s.route)).map(({s,at})=>at+": "+s.route);
 assert.deepEqual(lost,[]);
});
test("the modules of a journey are those of its steps",()=>{
 const modules=new Set([...register.map(s=>s.module)]);
 for(const w of WORKFLOWS){assert.deepEqual([...w.modules].sort(),[...new Set(w.steps.map(s=>s.module))].sort(),w.id);for(const m of w.modules)assert.ok(modules.has(m),w.id+": "+m);}
});
test("every workflow rule and every order rule is in a journey",()=>{
 assert.deepEqual(register.filter(s=>/^(workflowRules|orderFlow)\./.test(s.key)&&!workflowsOf(s.key).length).map(s=>s.key),[]);
});
test("a setting knows its journeys",()=>{
 assert.deepEqual(workflowsOf("workflowRules.lab.payment_before_collection"),["laboratory","pay-first"]);
 assert.deepEqual(workflowsOf("no.such.setting"),[]);
 workflowsOf("orderFlow.labAutoAccept").push("changed");assert.deepEqual(workflowsOf("orderFlow.labAutoAccept"),["laboratory"]);
});
