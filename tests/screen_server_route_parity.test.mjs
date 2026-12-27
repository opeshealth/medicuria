/**
 * Screen ↔ proxy ↔ server route parity guard (audit v2 backlog item 6, section 6 parity register).
 *
 * Two directions, both fail closed:
 *  A. PROXY → SERVER: every route a web proxy allow-list lets through must be served by the module's server. The served routes come from the
 *     module's OpenAPI contract, which its own contract test keeps equal to the Java HttpHandler route table (M07–M13 are generated from or pinned
 *     to the handler). Allowed browser routes are enumerated from the allow-list itself: every RegExp the policy builds at load time, every
 *     regex literal and every plain route string in the policy file is expanded into concrete sample routes, each sample is classified by the
 *     policy's OWN predicate (GET and POST), and mapped upstream by the policy's own mapper or the proxy's fixed base.
 *     The operations proxy keeps its allow-list inside its route file: it is judged by running that file (tests/helpers/web_proxy_routes.mjs).
 *  B. SCREEN → PROXY: every proxy address a screen or client builds from literals ("/api/<proxy>/proxy/…" with string pieces and holes) must be
 *     allowed by that proxy for GET or POST. Fully dynamic addresses ("/api/x/proxy/"+path) cannot be judged here and are left to the module tests.
 *
 *  C. SCREEN → PROXY → SERVER through helper functions: most screens call a small function with the end of the address (call("theatre-requests")),
 *     so B never saw them; it also skipped the operations proxy, took GET or POST as equal and ignored the query. That is how a surgeon came to be
 *     refused GET /api/operations/proxy/M14/theatre-requests while every check was green. C follows those functions with the TypeScript parser
 *     (tests/helpers/web_proxy_calls.mjs) and runs the real handler of every proxy with the method, the address and the query keys of the call.
 *     Addresses kept in tables and handed over at run time are checked too: written in a screen, served by the module, yet refused.
 *
 * KNOWN_GAPS is a temporary ledger of gaps that are open in the audit (each entry carries its audit ID). It can only shrink: an entry that is no
 * longer a gap fails the test until it is removed, and a new gap fails the test until it is fixed. Never add an entry without an audit ID.
 *
 * Served routes = the module's OpenAPI contract(s) + Spring @RequestMapping/@XxxMapping controllers of its service + fixed paths and route
 * Patterns of clinical-core HttpHandlers (where the proxy needs them). Every proxy under app/api/<x>/proxy is guarded except those in UNCOVERED.
 * SCHED-PROXY-01 is a gap this guard found that the audit v2 register did not list (the audit matched server → proxy only).
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,statSync} from "node:fs";
import {join,relative} from "node:path";
import {pathToFileURL} from "node:url";
import {readProxyCalls} from "./helpers/web_proxy_calls.mjs";
import {loadProxies,refusedCalls,spoken} from "./helpers/web_proxy_routes.mjs";

const ROOT=new URL("..",import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,"$1");
const WEB=join(ROOT,"apps/web");
const ID="0f8fad5b-d9cb-469f-a165-70867728950e";

/* ---------- served routes from contracts ---------- */
function contractRoutes(file){
 const text=readFileSync(join(ROOT,"contracts/openapi",file),"utf8");
 const out=[];
 if(file.endsWith(".json")){
  const doc=JSON.parse(text);
  const base=/^\/[^/]/.test(doc.servers?.[0]?.url??"")?doc.servers[0].url.replace(/\/$/,""):""; // a relative server URL is the base of every path
  for(const [path,ops] of Object.entries(doc.paths??{}))for(const m of Object.keys(ops))if(/^(get|post|put|patch|delete)$/.test(m))out.push([m.toUpperCase(),path.startsWith("/api/")?path:base+path]);
  return out;
 }
 // Minimal OpenAPI YAML reader: the path keys sit two spaces in under "paths:", the operations four spaces in.
 // A relative server URL ("url: /api/v1/hr") is the base of every path.
 const base=(text.match(/^servers:\s*-\s*url:\s*(\/\S*)/m)?.[1]??"").replace(/\/$/,"");
 let inPaths=false,current=null;
 for(const line of text.split(/\r?\n/)){
  if(/^paths:\s*$/.test(line)){inPaths=true;continue;}
  if(inPaths&&/^\S/.test(line)){inPaths=false;current=null;continue;}
  if(!inPaths)continue;
  const p=line.match(/^  (?:'|")?(\/[^'":]*)(?:'|")?:\s*$/);if(p){current=p[1];continue;}
  const m=line.match(/^    (get|post|put|patch|delete):/);if(m&&current)out.push([m[1].toUpperCase(),base+current]);
 }
 return out;
}
/** Spring controllers of a service: class-level @RequestMapping prefix plus each @Get/Post/Put/Patch/DeleteMapping path. */
function springRoutes(service){
 const out=[];
 const walk=dir=>{for(const name of readdirSync(dir)){const p=join(dir,name);if(statSync(p).isDirectory())walk(p);else if(name.endsWith(".java")){
  let text=readFileSync(p,"utf8");
  // @GetMapping(BASE+"/attachments") with BASE a constant of the class reads as the whole path.
  for(const [,name,value] of text.matchAll(/static final String\s+([A-Z_]+)\s*=\s*"(\/[^"]*)"\s*;/g))
   text=text.replace(new RegExp("(Mapping\\()"+name+"(?:\\s*\\+\\s*\"([^\"]*)\")?","g"),(_,m,rest)=>m+'"'+value+(rest??"")+'"');
  const cls=text.match(/@RequestMapping\(\s*(?:(?:value|path)\s*=\s*)?"([^"]*)"/);
  const prefix=cls&&text.indexOf(cls[0])<text.search(/@(Get|Post|Put|Patch|Delete)Mapping/)?cls[1]:"";
  for(const m of text.matchAll(/@(Get|Post|Put|Patch|Delete)Mapping(?:\(\s*(?:(?:value|path)\s*=\s*)?(\{[^}]*\}|"[^"]*")[^)]*\))?/g)){
   const paths=m[2]?[...m[2].matchAll(/"([^"]*)"/g)].map(x=>x[1]):[""];
   for(const path of paths)out.push([m[1].toUpperCase(),(prefix+path).replace(/\{([^}:]+):[^}]*\}/g,"{$1}")]);
  }
 }}};
 walk(join(ROOT,"services",service,"src/main/java"));
 return out;
}
/**
 * Paths that hand-written HttpHandlers serve, for either method: fixed PATH constants ("/api/v1/clinical/encounters/worklist") and the route
 * Patterns (Pattern.compile("^/api/v1/clinical/(?:wards/("+U+")/(rounds)|beds/("+U+")/(meta))$")), whose identifier pieces are id patterns.
 */
function handlerPaths(service){
 const out=[];
 const walk=dir=>{for(const name of readdirSync(dir)){const p=join(dir,name);if(statSync(p).isDirectory())walk(p);else if(name.endsWith("HttpHandler.java")){
  const text=readFileSync(p,"utf8");
  for(const m of text.matchAll(/"(\/api\/v1\/[a-z0-9\/-]+)"/g))out.push(["GET",m[1]],["POST",m[1]]);
  // A constant built on another one: TO_MORTUARY=PATH+"/sent-to-mortuary".
  for(const m of text.matchAll(/\bString\s+[A-Z_]+\s*=\s*([A-Z_]+)\s*\+\s*"(\/[a-z0-9\/-]+)"\s*;/g)){
   const base=text.match(new RegExp("\\bString\\s+"+m[1]+"\\s*=\\s*\"(/api/v1/[a-z0-9/-]+)\"\\s*;"));
   if(base)out.push(["GET",base[1]+m[2]],["POST",base[1]+m[2]]);
  }
  for(const m of text.matchAll(/Pattern\.compile\(\s*("\^?\/api\/v1\/.*?")\s*(?:,[^)]*)?\);/g)){
   const joined=m[1].replace(/"\s*\+\s*[A-Za-z_]+\s*\+\s*"/g,"[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}");
   if(!/^"[^"]*"$/.test(joined))continue;
   for(const path of expand(joined.slice(1,-1)))out.push(["GET",path],["POST",path]);
  }
 }}};
 walk(join(ROOT,"services",service,"src/main/java"));
 return out;
}
const served=(routes,method,path)=>routes.some(([m,p])=>m===method&&new RegExp("^"+p.replace(/[.*+?^$()|[\]\\]/g,"\\$&").replace(/\\?\{[^}/]+\\?\}/g,"[^/]+")+"$").test(path));

/* ---------- allowed browser routes from the allow-list ---------- */
const UUID_SHAPE=/[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89abAB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}/g;
function classSample(cls){
 if(cls.startsWith("^"))return "x";
 if(/a-z|a-f/.test(cls))return "a";
 if(/A-Z/.test(cls))return "A";
 if(/[0-9]-9/.test(cls))return "1";
 return cls.replace(/\\/g,"").charAt(0)||"x";
}
/** Expands a simple regex source (literals, classes, groups, alternation, ?, quantifiers) into concrete sample strings. */
function expand(source,limit=400){
 const src=source;
 let i=0,steps=0;
 function seq(){
  let outs=[""];
  while(i<src.length&&src[i]!=="|"&&src[i]!==")"){
   if(++steps>5000)throw new Error("route pattern too complex to expand: "+source);
   let atom;
   const c=src[i];
   if(c==="^"||c==="$"){i++;continue;}
   else if(c==="("){i++;if(src.startsWith("?:",i))i+=2;atom=alt();i++;}
   else if(c==="["&&src.indexOf("]",i+2)>0){const end=src.indexOf("]",i+2);const cls=src.slice(i+1,end);i=end+1;atom=["\u0002"+classSample(cls)];}
   else if(c==="\\"){const n=src[i+1];i+=2;atom=[n==="d"?"\u00021":n==="w"?"\u0002a":n];}
   else if(c==="."){i++;atom=["\u0002x"];}
   else{i++;atom=[c];}
   let min=1;
   const q=src.slice(i).match(/^(\{(\d+)(?:,(\d*))?\}|\?|\*|\+)/);
   if(q){i+=q[0].length;min=q[1]==="?"||q[1]==="*"?0:q[2]!==undefined?Number(q[2]):1;}
   const opts=q&&(q[1]==="?"||q[1]==="*")?["",...atom]:atom;
   const reps=opts.map(o=>o.startsWith("\u0002")?o.slice(1).repeat(Math.max(min,1)):o);
   const next=[];for(const a of outs)for(const b of reps){if(next.length<limit)next.push(a+b);}
   outs=next;
  }
  return outs;
 }
 function alt(){const all=[...seq()];while(src[i]==="|"){i++;all.push(...seq());}return all.slice(0,limit);}
 const out=alt();
 if(i<src.length)return []; // a lookaround or an unbalanced group: not a route pattern
 return [...new Set(out.map(x=>x.replace(UUID_SHAPE,ID)))];
}
/** Loads a policy module while recording every RegExp it builds; also returns its regex literals and plain route strings. */
let loads=0;
async function loadPolicy(file){
 const sources=[];
 const Native=RegExp;
 globalThis.RegExp=new Proxy(Native,{construct(t,args){if(typeof args[0]==="string")sources.push(args[0]);return Reflect.construct(t,args);}});
 let mod;
 try{mod=await import("file:///"+join(WEB,file).replace(/\\/g,"/")+"?parity="+(++loads));}finally{globalThis.RegExp=Native;}
 const text=readFileSync(join(WEB,file),"utf8");
 for(const m of text.matchAll(/(?<![\w)\]])\/(\^(?:\\\/|[^/\n])+)\/[a-z]*/g))sources.push(m[1]);
 const strings=[...text.matchAll(/"([a-z][a-z0-9-]*(?:\/[a-z0-9-]+)*)"/g)].map(m=>m[1]);
 return {mod,sources,strings};
}
function candidates({sources,strings}){
 const all=new Set(strings);
 for(const s of sources)for(const c of expand(s))if(c&&!/[\s^$]/.test(c))all.add(c.replace(/^\//,""));
 return [...all].filter(c=>c.length<=300);
}
const template=r=>r.replaceAll(ID,"{id}");

/* ---------- the proxies under guard ---------- */
const MODULES=[
 {proxy:"lab",policy:"lib/lab/proxy-policy.ts",allow:m=>m.policy,up:(m,_,r)=>m.upstreamRoute(r),contracts:["medicuria-m11-laboratory-v1.json"]},
 {proxy:"pharmacy",policy:"lib/pharmacy/proxy-policy.ts",allow:m=>m.policy,up:(m,_,r)=>m.upstreamRoute(r),service:"pharmacy-core",contracts:["medicuria-m13-pharmacy-v1.json"]},
 {proxy:"nursing",policy:"lib/nursing/proxy-policy.ts",allow:m=>m.policy,up:(m,_,r)=>m.upstreamRoute(r),contracts:["medicuria-m10-nursing-v1.json"]},
{proxy:"incidents",policy:"lib/incidents/proxy-policy.ts",allow:m=>m.policy,up:(m,_,r)=>m.upstreamRoute(r),contracts:["medicuria-incidents-v1.json"]},
 {proxy:"imaging",policy:"lib/imaging/proxy-policy.ts",allow:m=>m.policy,up:(m,meth,r)=>m.upstreamRoute(meth,r),contracts:["medicuria-m12-imaging-v1.json"]},
 {proxy:"insurance",policy:"lib/insurance/proxy-policy.ts",allow:m=>m.policy,up:(m,_,r)=>m.upstreamRoute(r),service:"insurance-core",contracts:["medicuria-m20-insurance-v1.json"]},
 {proxy:"diagnoses",policy:"lib/diagnoses/proxy-policy.ts",allow:m=>m.policy,up:(m,_,r)=>m.upstreamRoute(r),contracts:["medicuria-m05-diagnoses-v1.json","medicuria-m05-practitioner-registry-v1.json","medicuria-m05-attachments-authority-v1.json"]},
 {proxy:"hr",policy:"lib/hr/proxy-policy.ts",allow:m=>m.isAllowed,up:(_,__,r)=>"/api/v1/hr/"+r,service:"hr-payroll-core",contracts:["medicuria-m24-hr-v1.yaml"]},
 {proxy:"nutrition",policy:"lib/nutrition/proxy-policy.ts",allow:m=>m.isAllowed,up:(_,__,r)=>"/api/v1/nutrition/"+r,service:"nutrition-core",contracts:["medicuria-m26-nutrition-v1.yaml"]},
 {proxy:"offline",policy:"lib/offline/proxy-policy.ts",allow:m=>m.isAllowed,up:(_,__,r)=>"/api/v1/offline/"+r,service:"offline-sync-core",contracts:["medicuria-m38-offline-v1.yaml"]},
 {proxy:"reliability",policy:"lib/reliability/proxy-policy.ts",allow:m=>m.isAllowed,up:(_,__,r)=>"/api/v1/reliability/"+r,service:"reliability-core",contracts:["medicuria-m40-reliability-v1.yaml"]},
 {proxy:"fleet",policy:"lib/fleet/proxy-policy.ts",allow:m=>m.isAllowed,up:(_,__,r)=>"/api/v1/fleet/"+r,service:"cell-lifecycle-core",contracts:["medicuria-m39-fleet-v1.yaml"]},
 {proxy:"audit",policy:"lib/audit/proxy-policy.ts",allow:m=>m.allowed,up:(_,__,r)=>"/api/v1/audit/"+r,service:"audit-core",contracts:["medicuria-m34-audit-v1.yaml"]},
 {proxy:"integrations",policy:"lib/integrations/proxy-policy.ts",allow:m=>m.allowed,up:(_,__,r)=>"/api/v1/integrations/"+r,service:"integration-management-core",contracts:["medicuria-m35-integrations-v1.yaml"]},
 {proxy:"privacy",policy:"lib/privacy/proxy-policy.ts",allow:m=>m.isAllowed,up:(_,__,r)=>"/api/v1/privacy/"+r,service:"privacy-core",contracts:["medicuria-m32-privacy-v1.yaml"]},
 {proxy:"analytics",policy:"lib/analytics/proxy-policy.ts",allow:m=>m.isAllowed,up:(_,__,r)=>"/api/v1/analytics/"+r,service:"analytics-core",contracts:["medicuria-m28-analytics-v1.yaml"]},
 {proxy:"content",policy:"lib/content/proxy-policy.ts",allow:m=>m.isAllowed,up:(_,__,r)=>"/api/v1/content/"+r,service:"clinical-content-core",contracts:["medicuria-m30-content-v1.yaml"]},
 {proxy:"patient-portal",policy:"lib/patient-portal/proxy-policy.ts",allow:m=>m.isAllowed,up:(_,__,r)=>"/api/v1/portal/"+r,service:"portal-core",contracts:[]},
 {proxy:"programmes",policy:"lib/programmes/proxy-policy.ts",allow:m=>m.allowed,up:(_,__,r)=>"/api/v1/programmes/"+r,service:"programmes-core",contracts:["medicuria-programmes-v1.yaml"]},
 {proxy:"referrals",policy:"lib/referrals/proxy-policy.ts",allow:m=>m.policy,up:(m,_,r)=>m.upstreamRoute(r),service:"referrals-core",contracts:["medicuria-m16-referrals-v1.yaml"]},
 {proxy:"scheduling",policy:"lib/scheduling/proxy-policy.ts",allow:m=>m.policy,up:(m,_,r)=>m.upstreamRoute(r),service:"scheduling-core",contracts:["medicuria-m02-scheduling-v1.yaml"]},
 {proxy:"specialty",policy:"lib/specialty/proxy-policy.ts",allow:m=>m.policy,up:(m,_,r)=>m.upstreamRoute(r),service:"specialty-core",contracts:[]},
 {proxy:"billing-and-cashier",policy:"lib/billing-and-cashier/proxy-policy.ts",allow:m=>m.isAllowed,up:(m,_,r)=>m.upstreamPath(r),service:"operations-core",contracts:["medicuria-operations-m19-billing-v1.json"]},
 {proxy:"hospital-settings",policy:"lib/hospital-settings/proxy-policy.ts",allow:m=>m.policy,up:(m,meth,r)=>m.upstreamRoute(meth,r,r==="hand-offs"?"3f1d2c4b-5a69-4e7f-8a1b-2c3d4e5f6a7b":"triage.payment_before_consultation"),contracts:["medicuria-clinical-workflow-rules-v1.json","medicuria-clinical-hand-offs-v1.json"],routes:6}, // three paths, each with GET and POST
 {proxy:"restricted-records",policy:"lib/restricted-records/proxy-policy.ts",allow:m=>m.policy,up:(m,_,r)=>m.upstreamRoute(r),contracts:["medicuria-clinical-restricted-records-v1.json"],routes:6},
 {proxy:"blood-bank",policy:"lib/blood-bank/proxy-policy.ts",allow:m=>m.policy,up:(m,_,r)=>m.upstreamRoute(r),service:"operations-core",contracts:[]},
 {proxy:"devices-and-gateways",policy:"lib/devices-and-gateways/proxy-policy.mjs",allow:m=>m.allowed,up:(_,__,r)=>"/api/v1/operations/M36/"+r,service:"operations-core",contracts:[]},
 {proxy:"beds",policy:"lib/beds/proxy-policy.ts",allow:m=>m.policy,up:(m,_,r)=>m.upstreamRoute(r),handlers:"clinical-core",contracts:["medicuria-m04-bed-occupancy-v1.json","medicuria-m04-adt-workflow-v1.json","medicuria-m040506-restricted-v1.json"]},
 {proxy:"registry",policy:"lib/registry/proxy-policy.ts",allow:m=>m.policy,up:(m,_,r)=>m.upstreamRoute(r),handlers:"clinical-core",contracts:["medicuria-m01-patient-registry-v1.json","medicuria-m01-patient-attributes-v1.json","medicuria-m01-identity-extensions-fail-closed-v1.json"]},
 {proxy:"maternity",policy:"lib/maternity/proxy-policy.ts",allow:m=>(meth,r)=>m.validSegments(r.split("/"))&&m.policy(meth,r.split("/")),up:(m,_,r)=>m.upstreamRoute(r.split("/")),contracts:["medicuria-maternity-v1.json"]}, // segment-array policy
 {proxy:"attachments",policy:"lib/attachments/proxy-policy.ts",allow:m=>m.policy,up:(m,meth,r)=>m.upstreamRoute(meth,r),contracts:["medicuria-m05-attachments-authority-v1.json"]},
];
/** Verb-table BFFs: the browser route is "<verb>[/<subject id>]"; the verb names its upstream method and path. */
const VERB_MODULES=[
 {proxy:"allergies",bff:"lib/allergies/allergy-bff.mjs",contracts:["medicuria-m07-allergies-v1.json"]},
 {proxy:"medication",bff:"lib/medication/medication-bff.mjs",contracts:["medicuria-m08-medication-v1.json"]},
 {proxy:"dose-administration",bff:"lib/dose-administration/dose-administration-bff.mjs",contracts:["medicuria-m09-medication-administration-v1.json"]},
];
/** Judged by running the route file itself: its allow-list lives inside app/api/operations/proxy/[...segments]/route.ts. */
const ROUTE_MODULES=[{proxy:"operations",route:"app/api/operations/proxy/[...segments]/route.ts",service:"operations-core"}];

/**
 * Open gaps from the audit v2 parity register (section 6) and its backlog. Key: "<proxy> <METHOD> <browser route>" (direction A) or
 * "screen <proxy> <route template> @ <file>" (direction B). Remove an entry in the same change that fixes it.
 */
const KNOWN_GAPS={
};

/**
 * Calls the proxy refuses because the service does not serve them either: nothing is opened for them. Key: as test C prints it, without the file.
 * The value says what the screen does then. Remove an entry when the service gets the route (and the proxy with it) or the screen stops calling it.
 */
const REFUSED_AND_NOT_SERVED={
 "address billing-and-cashier GET ledger/opening-balances":"asked only when the setting ledger_opening_balance_approval exists (Books.tsx)",
 "address billing-and-cashier POST ledger/opening-balances":"offered only when the setting ledger_opening_balance_approval exists (Books.tsx)",
 "address billing-and-cashier POST ledger/opening-balances/{}/decision":"offered only for a waiting opening balance, which the service does not have (Books.tsx)",
};
/** Texts the reader puts together that the screen never sends: two choices that exclude each other are read one by one. Same key. */
const NEVER_SENT={
 "address billing-and-cashier GET print/templates/page":"only the charge codes are read by page (Setup.tsx, long)",
 "address hr GET runs/none":"the read is switched off when there is no pay run (director/data.tsx)",
 "address nursing POST my-department-tasks":"only the head of a department can add a task, at departments/{id}/tasks (DepartmentTasks.tsx, leads)",
 ...Object.fromEntries(["appointments","resources","slots"].flatMap(t=>["accept","expire","offer"].map(a=>
  ["address scheduling POST "+t+"/{}/"+a,"these three steps are shown on the waiting list only (SchedulingWorkbench.tsx)"]))),
};

const ENUMERATED={};
async function proxyGaps(){
 const gaps=[];
 for(const spec of MODULES){
  const loaded=await loadPolicy(spec.policy);
  const allow=spec.allow(loaded.mod);
  // Served = the contract plus, for Spring services, the controllers themselves (a route the contract has not caught up with is still served).
  const routes=[...spec.contracts.flatMap(contractRoutes),...(spec.service?springRoutes(spec.service):[]),...(spec.handlers?handlerPaths(spec.handlers):[])];
  assert.ok(routes.length>0,spec.proxy+": contract has no routes");
  for(const route of candidates(loaded)){
   for(const method of ["GET","POST"]){
    let ok=false;try{ok=allow(method,route)===true;}catch{ok=false;}
    if(!ok)continue;
    ENUMERATED[spec.proxy]=(ENUMERATED[spec.proxy]??0)+1;
    const up=String(spec.up(loaded.mod,method,route)??"").split("?")[0];
    if(!up||!served(routes,method,up))gaps.push(spec.proxy+" "+method+" "+template(route));
   }
  }
 }
 for(const spec of VERB_MODULES){
  const {VERBS}=await import("file:///"+join(WEB,spec.bff).replace(/\\/g,"/"));
  const routes=spec.contracts.flatMap(contractRoutes);
  for(const [verb,v] of Object.entries(VERBS)){
   const method=v.upstreamMethod??v.method;
   const subject=v.subject==="configVersion"?"rules-1":v.subject==="entryVersion"?ID+"-1":ID;
   if(!served(routes,method,v.path(subject)))gaps.push(spec.proxy+" "+v.method+" "+verb);
  }
 }
 for(const spec of ROUTE_MODULES){
  const judge=(await proxies())[spec.proxy],routes=springRoutes(spec.service);
  const sources=[],Native=RegExp;
  globalThis.RegExp=new Proxy(Native,{construct(t,args){if(typeof args[0]==="string")sources.push(args[0]);return Reflect.construct(t,args);}});
  try{await import(pathToFileURL(join(WEB,spec.route)).href+"?parity="+(++loads));}finally{globalThis.RegExp=Native;}
  const text=readFileSync(join(WEB,spec.route),"utf8");
  for(const m of text.matchAll(/(?<![\w)\]])\/(\^(?:\\\/|[^/\n])+)\/[a-z]*/g))sources.push(m[1].replaceAll("\\/","/"));
  for(const route of candidates({sources,strings:[]}))for(const method of ["GET","POST","PUT"]){
   const {upstream}=await judge(method,route);
   if(!upstream)continue;
   ENUMERATED[spec.proxy]=(ENUMERATED[spec.proxy]??0)+1;
   if(!served(routes,method,upstream))gaps.push(spec.proxy+" "+method+" "+template(route));
  }
 }
 return [...new Set(gaps)].sort();
}
let loaded=null;
const proxies=()=>loaded??=loadProxies(WEB);

/* ---------- direction B: what screens build ---------- */
function files(dir,out=[]){
 for(const name of readdirSync(dir)){
  if(name==="node_modules"||name===".next"||name.startsWith("."))continue;
  const p=join(dir,name);
  if(statSync(p).isDirectory())files(p,out);
  else if(/\.(tsx|ts|mjs)$/.test(name)&&!/\.test\.|\.spec\./.test(name)&&!p.includes(join("app","api")))out.push(p);
 }
 return out;
}
/** Reads "/api/x/proxy/..." + expr + "..." (or a template literal) starting at index i into a route template with \u0002 holes. */
function readCall(text,i){
 const q=text[i];
 if(q==="`"){
  let j=i+1,out="";
  while(j<text.length&&text[j]!=="`"){if(text[j]==="$"&&text[j+1]==="{"){let d=1;j+=2;while(j<text.length&&d){if(text[j]==="{")d++;else if(text[j]==="}")d--;j++;}out+="\u0002";continue;}out+=text[j++];}
  return out;
 }
 let j=text.indexOf(q,i+1);let out=text.slice(i+1,j);j++;
 for(;;){
  const m=text.slice(j).match(/^\s*\+\s*/);if(!m)break;j+=m[0].length;
  if(text[j]==='"'||text[j]==="'"){const e=text.indexOf(text[j],j+1);out+=text.slice(j+1,e);j=e+1;continue;}
  let d=0;while(j<text.length){const c=text[j];if("([{".includes(c))d++;else if(")]}".includes(c)){if(d===0)break;d--;}else if((c==="+"||c===","||c===";"||c==="?"||c===":")&&d===0)break;j++;}
  out+="\u0002";
 }
 return out;
}
let CHECKED=0;
async function screenGaps(){
 const verbs={};
 for(const spec of VERB_MODULES)verbs[spec.proxy]=(await import("file:///"+join(WEB,spec.bff).replace(/\\/g,"/"))).VERBS;
 const allow={};
 for(const spec of MODULES)allow[spec.proxy]=spec.allow((await loadPolicy(spec.policy)).mod);
 const samples=[ID,"ABCD","abcd","1"];
 const gaps=[];
 for(const file of files(join(WEB,"components")).concat(files(join(WEB,"lib")),files(join(WEB,"app")))){
  const text=readFileSync(file,"utf8");
  for(const m of text.matchAll(/["'`]\/api\/([a-z0-9-]+)\/proxy\//g)){
   const proxy=m[1];
   if(!allow[proxy]&&!verbs[proxy])continue;
   if(/(base|prefix|root)s*[:=]s*$/i.test(text.slice(Math.max(0,m.index-24),m.index)))continue; // a client base, not a call
   const raw=readCall(text,m.index).slice(("/api/"+proxy+"/proxy/").length).split("?")[0];
   if(raw.endsWith("/"))continue; // a prefix constant ("/api/x/proxy/read/"): its uses are dynamic
   const route=raw.replace(/([^/])\u0002$/,"$1"); // a trailing piece glued to a word is a query string ("appointments/day"+query(now))
   if(!route||route==="\u0002"||/^\u0002/.test(route))continue; // dynamic: judged by the module's own tests
   const holes=(route.match(/\u0002/g)??[]).length;
   if(holes>3)continue;
   const tries=[];
   const fill=(r,k)=>{if(k===holes){tries.push(r);return;}for(const s of samples)fill(r.replace("\u0002",s),k+1);};
   fill(route,0);
   const ok=tries.some(r=>{
    if(verbs[proxy]){const [verb,...rest]=r.split("/");return Object.hasOwn(verbs[proxy],verb)&&rest.length<=1;}
    return ["GET","POST"].some(meth=>{try{return allow[proxy](meth,r)===true;}catch{return false;}});
   });
   CHECKED++;
   if(!ok)gaps.push("screen "+proxy+" "+route.replaceAll("\u0002","{}")+" @ "+relative(WEB,file).replace(/\\/g,"/"));
  }
 }
 return [...new Set(gaps)].sort();
}

test("every guarded proxy has a contract and an importable allow-list; no proxy is left out",async()=>{
 const proxies=readdirSync(join(WEB,"app/api")).filter(d=>{try{return statSync(join(WEB,"app/api",d,"proxy")).isDirectory();}catch{return false;}});
 const guarded=[...MODULES.map(m=>m.proxy),...VERB_MODULES.map(m=>m.proxy),...ROUTE_MODULES.map(m=>m.proxy)];
 assert.deepEqual([...guarded].sort(),[...proxies].sort(),"each proxy is guarded");
 for(const spec of MODULES){const {mod,sources}=await loadPolicy(spec.policy);assert.equal(typeof spec.allow(mod),"function",spec.proxy);assert.ok(sources.length>0,spec.proxy+": no routes found");}
});
test("the address reader turns concatenations and template literals into route templates",()=>{
 assert.equal(readCall("x(\"/api/lab/proxy/orders/\"+id+\"/accept\",{})",2),"/api/lab/proxy/orders//accept");
 assert.equal(readCall("`/api/lab/proxy/orders/${encodeURIComponent(a.b)}/results`",0),"/api/lab/proxy/orders//results");
 assert.equal(readCall("\"/api/hr/proxy/runs\"+(q?\"?\"+q:\"\"),",0),"/api/hr/proxy/runs");
});
test("the served-route sources see real routes and refuse an invented one",()=>{
 const spring=springRoutes("pharmacy-core");
 assert.ok(served(spring,"GET","/api/v1/pharmacy/dispenses/"+ID),"a real pharmacy read");
 assert.ok(!served(spring,"GET","/api/v1/pharmacy/invented-route"),"an invented route is not served");
 assert.ok(!served(spring,"POST","/api/v1/pharmacy/queue"),"the method counts");
 assert.ok(served(handlerPaths("clinical-core"),"GET","/api/v1/clinical/encounters/worklist"),"a handler PATH constant");
});
test("the regex expander produces concrete routes the policy itself accepts",async()=>{
 assert.deepEqual(expand("^orders/[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}/(accept|cancel)$").sort(),["orders/"+ID+"/accept","orders/"+ID+"/cancel"]);
 assert.deepEqual(expand("^expected-results(?:/(?:overdue|assigned))?$").sort(),["expected-results","expected-results/assigned","expected-results/overdue"]);
 const {mod}=await loadPolicy("lib/pharmacy/proxy-policy.ts");
 assert.equal(mod.policy("GET","dispenses/"+ID),true);
});
test("A. every route a proxy allows is served by the module (known gaps can only shrink)",async()=>{
 const gaps=(await proxyGaps()).filter(g=>!g.startsWith("screen "));
 const known=Object.keys(KNOWN_GAPS).filter(k=>!k.startsWith("screen "));
 for(const spec of MODULES)assert.ok((ENUMERATED[spec.proxy]??0)>=(spec.routes??3),spec.proxy+": the allow-list was not enumerated ("+(ENUMERATED[spec.proxy]??0)+" routes)");
 if(process.env.PARITY_REPORT)console.log(JSON.stringify(ENUMERATED));
 assert.deepEqual(gaps.filter(g=>!known.includes(g)),[],"new proxy routes with no server route");
 assert.deepEqual(known.filter(k=>!gaps.includes(k)),[],"fixed: remove these from KNOWN_GAPS");
});
test("B. every proxy address a screen builds is inside that proxy's allow-list (known gaps can only shrink)",async()=>{
 const gaps=await screenGaps();
 const known=Object.keys(KNOWN_GAPS).filter(k=>k.startsWith("screen "));
 assert.ok(CHECKED>=40,"too few screen addresses were read ("+CHECKED+"): the scanner is broken");
 if(process.env.PARITY_REPORT)console.log("screen addresses checked: "+CHECKED);
 assert.deepEqual(gaps.filter(g=>!known.includes(g)),[],"screens calling routes their proxy refuses");
 assert.deepEqual(known.filter(k=>!gaps.includes(k)),[],"fixed: remove these from KNOWN_GAPS");
});
/* ---------- direction C: what screens call through their helper functions ---------- */
let read=null;
const calls=()=>read??=readProxyCalls(WEB);
test("C. the call reader follows helper functions, other files, components, defaults and constants",()=>{
 const {records}=readProxyCalls(WEB,{
  "components/x/api.ts":`const BASE="/api/operations/proxy/M14/";
   export async function call<T>(path:string,init?:{method?:string}){return fetch(BASE+path,{method:init?.method??"GET"});}
   export const send=(path:string,body?:unknown)=>fetch("/api/hr/proxy/"+path,{method:body?"POST":"GET"});
   export async function save(path:string,body?:unknown){const method=body===undefined?"GET":"POST",sent=1;return fetch("/api/nursing/proxy/"+path,{method});}`,
  "components/x/Screen.tsx":`import {call,send,save} from "./api";
   function List({path}:{path:string}){void fetch(\`/api/lab/proxy/${"${path}"}?state=open\`);return null;}
   export function Screen({id}:{id:string}){const act=(p:string)=>call(p,{method:"POST"});
    void call("theatre-requests");void act("theatre-requests/"+id+"/close");void send("a/b");void send("a/c",{});void save("n/r");void save("n/w",{});return <List path="orders"/>;}`});
 assert.deepEqual(records.map(r=>[r.methods.join(),r.proxy,spoken(r.route),r.query].join(" ").trim()).sort(),
  ["GET hr a/b","GET lab orders state=open","GET nursing n/r","GET operations M14/theatre-requests","POST hr a/c","POST nursing n/w","POST operations M14/theatre-requests/{}/close"]);
});
test("C. every call of a screen gets through its proxy with its method, address and query keys",async()=>{
 const {records}=calls();
 assert.ok(records.length>=1500,"too few calls were read ("+records.length+"): the reader is broken");
 for(const proxy of ["operations","hr","nursing","lab","billing-and-cashier"])assert.ok(records.some(r=>r.proxy===proxy),proxy+": no call was read");
 const gaps=(await refusedCalls(await proxies(),records)).map(({record:r,why,method})=>
  why+" "+r.proxy+" "+method+" "+spoken(r.route)+(why==="question"?"?"+spoken(r.query):"")+" @ "+r.file+":"+r.line);
 const known=Object.keys({...REFUSED_AND_NOT_SERVED,...NEVER_SENT});
 const key=g=>g.split(" @ ")[0];
 assert.deepEqual([...new Set(gaps)].filter(g=>!known.includes(key(g))).sort(),[],"screens calling what their proxy refuses");
 assert.deepEqual(known.filter(k=>!gaps.some(g=>key(g)===k)),[],"no longer refused or no longer called: remove these");
});
test("C. an address written in a table of a screen and served by its module is not refused by the proxy",async()=>{
 const {records,dynamic,written}=calls(),judges=await proxies();
 // The proxies a file calls with an address only known at run time.
 const uses=new Map();
 for(const r of records)(uses.get(r.file)??uses.set(r.file,new Set()).get(r.file)).add(r.proxy);
 for(const d of dynamic){const [,file,proxy]=d.match(/^(\S+) \/api\/([a-z0-9-]+)\//);(uses.get(file)??uses.set(file,new Set()).get(file)).add(proxy);}
 // Proxies whose address is the end of the service's own address, so a written text can be looked up in the service.
 const fixed=[{proxy:"operations",base:"/api/v1/operations/",routes:springRoutes("operations-core")}];
 for(const m of MODULES)if(m.service&&/^\(_,__,r\)=>"/.test(m.up.toString()))fixed.push({proxy:m.proxy,base:m.up(null,null,""),routes:springRoutes(m.service)});
 const gaps=[];
 for(const {proxy,base,routes} of fixed)for(const w of written){
  if(!uses.get(w.file)?.has(proxy)&&!(proxy==="operations"&&/^(?:M\d{2}|connectors|governance)\//.test(w.text)))continue;
  const route=w.text.split("?")[0].replace(/([^/\u0002])\u0002$/,"$1");
  if(route.startsWith("\u0002")||/\/$/.test(route))continue;
  // A lower-case word where the service has a parameter is another service's address, not an identifier.
  const plain=route.replace(/\u0002+/g,ID),methods=["GET","POST","PUT"].filter(m=>routes.some(([rm,rp])=>rm===m&&new RegExp("^"+rp.replace(/[.*+?^$()|[\]\\]/g,"\\$&").replace(/\{[^}/]+\}/g,"(?:"+ID+"|[^a-z/]+)")+"$").test(base+plain)));
  if(!methods.length)continue;
  const refused=await refusedCalls({[proxy]:judges[proxy]},methods.map(m=>({proxy,route:route.replace(/\u0002+/g,"\u0002"),query:"",methods:[m],file:w.file,line:w.line})));
  if(refused.length===methods.length)gaps.push(proxy+" "+methods+" "+spoken(route)+" @ "+w.file+":"+w.line);
 }
 assert.deepEqual([...new Set(gaps)].sort(),[],"served addresses a screen holds but its proxy refuses");
});
test("every known gap names its audit finding",()=>{
 for(const [key,id] of Object.entries(KNOWN_GAPS))assert.match(id,/^(PA-\d{2}|PROXY-ONLY|BACKEND-ONLY|UI-CALLS-(MISSING|DENIED)|W\d-\d{2}|SCHED-PROXY-\d{2})(: .+)?$/,key);
});
