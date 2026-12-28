// "Server and services" of the control panel (drawing 23): what the server answered is drawn as it is, and what it did not answer is said.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const appRequire=createRequire(path.join(root,"apps/web/package.json"));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=appRequire("typescript");
const routes=await import(pathToFileURL(path.join(root,"apps/web/lib/app-shell/workforce-routes.mjs")).href);
const cache=new Map();
// Runs the real screen files; only the router's link and the style sheets are replaced.
function load(file){
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/")||name==="lucide-react")return appRequire(name);
  if(name==="next/link")return {__esModule:true,default:({children,...p})=>React.createElement("a",p,children)};
  if(name==="next/navigation")return {useSearchParams:()=>null,usePathname:()=>"/workforce",useRouter:()=>({push(){},replace(){},refresh(){}})};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("workforce-routes.mjs"))return routes;
  if(name.startsWith(".")){const t=path.resolve(path.dirname(file),name);const f=[t,t+".ts",t+".tsx",t+"/index.ts",t+"/index.tsx"].find(x=>/\.tsx?$/.test(x)&&existsSync(x));if(f)return load(f);}
  return from(name);
 },module,module.exports);
 return module.exports;
}
const S=load(path.join(root,"apps/web/components/facility-configuration/control-panel/Server.tsx"));
const GB=1024**3;
const view=(over={})=>({serverTime:"2026-12-26T21:00:00Z",
 host:{processors:4,load1:1.36,uptimeSeconds:21*86400,memoryTotalBytes:8*GB,memoryAvailableBytes:2*GB,serviceUptimeSeconds:60,disks:[{name:"backups",totalBytes:100*GB,freeBytes:50*GB},{name:"server",totalBytes:200*GB,freeBytes:10*GB}]},
 certificate:{expiresAt:"2027-03-10T00:00:00Z",daysLeft:74},
 services:[{name:"clinical-core",up:true,httpStatus:200,responseMs:12},{name:"pharmacy-core",up:false,httpStatus:null,responseMs:null},{name:"audit-core",up:false,httpStatus:503,responseMs:8}],
 database:{reachable:true,version:"18.6",sizeBytes:4*GB,connections:88,maxConnections:200,uptimeSeconds:6*86400},
 errors:{telemetryErrors:2,openIncidents:1},...over});
const standby={configured:true,reachable:true,standbyReady:true,takeoverSeconds:30};
const draw=(locale,d=view(),failover={data:standby})=>renderToStaticMarkup(React.createElement(S.ServerView,{locale,data:d,failover})).replace(/<svg.*?<\/svg>/gs,"");
const text=html=>html.replace(/<[^>]+>/g," ").replace(/&#x27;/g,"'").replace(/\s+/g," ");

test("the figures of the machine are those of the answer, and the fullest disk is the one shown",()=>{
 const m=S.meters(view(),"en");
 assert.deepEqual(m.map(x=>x.percent),[34,75,95,null]);
 assert.deepEqual(m.map(x=>x.value),["34 %","75 %","95 %","21 days"]);
 assert.match(m[2].note,/190 \/ 200 GB/);assert.match(m[2].note,/Almost full/);
 assert.match(S.meters(view(),"fr")[2].note,/Go/);
});
test("the disk warning follows the hospital's setting, compared as the overview does; the standard counts until it is read",()=>{
 const at=(free,limit)=>S.meters(view({host:{processors:4,uptimeSeconds:1,serviceUptimeSeconds:1,disks:[{name:"server",totalBytes:100*GB,freeBytes:free*GB}]}}),"en",limit)[2].note;
 assert.match(at(25,30),/Almost full/);assert.doesNotMatch(at(25,10),/Almost full/);
 assert.match(at(19.9),/Almost full/);assert.doesNotMatch(at(20),/Almost full/);
});
test("a figure that could not be read is said, never drawn as zero",()=>{
 const m=S.meters(view({host:{processors:4,uptimeSeconds:null,serviceUptimeSeconds:1,disks:[{name:"server",totalBytes:null,freeBytes:null}]}}),"en");
 for(const x of m){assert.equal(x.value,null);assert.equal(x.percent,null);assert.match(x.note,/Could not be read/);}
 assert.match(S.meters(view({host:{processors:4,load1:0,uptimeSeconds:0,disks:[]}}),"en")[0].value,/^0 %$/);
});
test("services that are down come first, the others keep their order, and the answer is not changed",()=>{
 const d=view(),before=JSON.stringify(d);
 assert.deepEqual(S.downFirst(d.services).map(s=>s.name),["pharmacy-core","audit-core","clinical-core"]);
 assert.equal(JSON.stringify(d),before);
});
test("no answer, an answer with an error and an answer time are three different words",()=>{
 const en=text(draw("en")),fr=text(draw("fr"));
 assert.match(en,/Pharmacy .*?Down No answer/);assert.match(en,/Activity log .*?Down Answers with an error/);assert.match(en,/Patient care .*?Up 12 ms/);
 assert.match(fr,/Pharmacie .*?Arrêté Pas de réponse/);
});
test("every service the hospital watches has a plain name and says what it is for",()=>{
 const names=[...readFileSync(path.join(root,"deploy/synthetic/backup/server-health.yml"),"utf8").matchAll(/- \{ name: ([a-z0-9-]+), url/g)].map(m=>m[1]);
 assert.ok(names.length>20);
 for(const name of names)for(const l of ["en","fr"]){
  const about=S.serviceAbout(name,l);assert.ok(about,name+" "+l);
  const t=text(draw(l,view({services:[{name,up:true,httpStatus:200,responseMs:1}]})));
  assert.ok(t.includes(about),name);assert.doesNotMatch(t,new RegExp(name+"\\b|\\bcore\\b|\\bM\\d\\d\\b"),name);
 }
});
test("the restart is described as it is: on the server, and automatic only when the answer says so",()=>{
 assert.match(text(draw("en")),/on the server itself.*cannot tell whether automatic restart is on/);
 assert.match(text(draw("en",view({automaticRestart:true}))),/Automatic restart is on/);
 assert.match(text(draw("en",view({automaticRestart:false}))),/Automatic restart is off/);
 assert.match(text(draw("fr")),/sur le serveur lui-même/);
});
test("the standby copy: ready, not ready, none, refused and not read are told apart",()=>{
 const s=f=>text(draw("en",view(),f));
 assert.match(s({data:standby}),/Ready to take over/);assert.match(s({data:{...standby,standbyReady:false}}),/Not ready/);
 assert.match(s({data:{configured:false,reachable:false}}),/None set up/);assert.match(s({data:{configured:true,reachable:false}}),/No answer/);
 assert.match(s({failure:{kind:"forbidden"}}),/Not open to your job/);assert.match(s({failure:{kind:"unavailable"}}),/Could not be read/);
});
test("the certificate warns before it ends, and an unread one is not shown as good",()=>{
 const tone=n=>S.certificateState(n===undefined?undefined:{expiresAt:null,daysLeft:n},"en");
 assert.equal(tone(74).tone,"ok");assert.equal(tone(20).tone,"warn");assert.equal(tone(3).tone,"bad");assert.equal(tone(-1).words,"Ended");
 assert.equal(tone(null).words,"Could not be read");assert.equal(tone(undefined).tone,"warn");
});
test("a read that failed has its own message for each reason",()=>{
 const kinds=["unauthorized","forbidden","offline","notconfigured","unavailable"];
 for(const l of ["en","fr"])assert.equal(new Set(kinds.map(k=>text(renderToStaticMarkup(React.createElement(S.ReadFailure,{locale:l,failure:{kind:k},retry(){}}))))).size,kinds.length);
 assert.match(text(draw("en",view({services:[]}))),/No service is being watched/);
});
test("a stopped service says when it last worked and can be reported; one that works has neither",()=>{
 const one=s=>draw("en",view({services:[{name:"pharmacy-core",httpStatus:null,responseMs:null,...s}]}));
 const seen=one({up:false,lastUpAt:"2026-12-26T20:58:00Z"});
 assert.match(text(seen),/Last seen up: .*2026/);assert.match(seen,/aria-label="Report a problem: Pharmacy"/);
 assert.match(text(one({up:false,lastUpAt:null})),/Not seen up since the watch started/);
 assert.doesNotMatch(text(one({up:false})),/seen up/);
 assert.doesNotMatch(text(one({up:true,httpStatus:200,responseMs:3,lastUpAt:"2026-12-26T21:00:00Z"})),/seen up|Report a problem/);
});
test("the report button names the service, and the incident form takes only a service name from the address",()=>{
 const html=draw("en",view({services:[{name:"pharmacy-core",up:false,httpStatus:null,responseMs:null}]}));
 assert.ok(html.includes('href="'+routes.screenPath("M40-S02")+'?service=pharmacy-core"'));
 const {serviceToReport}=load(path.join(root,"apps/web/components/reliability/Incidents.tsx"));
 assert.equal(serviceToReport("?service=pharmacy-core"),"pharmacy-core");
 for(const bad of ["","?service=","?service=Call%20this%20number","?service=%3Cb%3E","?other=pharmacy-core"])assert.equal(serviceToReport(bad),null,bad);
});
test("with the database down, the rest is drawn and the counts it keeps are not shown as zero",()=>{
 const t=text(draw("en",view({database:{reachable:false},errors:{telemetryErrors:null,openIncidents:null}})));
 assert.match(t,/Main copy No answer/);assert.match(t,/Errors in 24 hours Could not be read Open incidents Could not be read/);assert.match(t,/34 %/);assert.match(t,/Patient care/);
});
test("the incident page is linked",()=>assert.ok(draw("en").includes('href="'+routes.screenPath("M40-S02")+'"')));
