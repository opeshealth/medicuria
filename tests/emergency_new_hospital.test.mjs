// The emergency pages on a hospital that has just opened, 28 December 2026: a refused read, a failed read and a set-up still to do are three different
// answers, each said in plain words; nothing is asked or offered that the service can only refuse.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const root=new URL("../",import.meta.url),read=n=>readFileSync(new URL("apps/web/components/dashboards/triage/emergency/"+n,root),"utf8").replace(/\r\n/g,"\n");
const ts=createRequire(new URL("apps/web/package.json",root))("typescript");
const load=async src=>import("data:text/javascript;base64,"+Buffer.from(ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString("base64"));
const lists=read("EdScreens.tsx"),file=read("EdCase.tsx"),views=read("EmergencyViews.tsx"),m29=read("ed-m29.ts");

test("every file of the emergency pages is well formed",()=>{
 for(const n of ["EdScreens.tsx","EdCase.tsx","EmergencyViews.tsx","ed-context.tsx","ed-m29.ts","ed-forms.ts","useEdAdt.ts","ed-events.ts","emergency-text.ts"]){
  const found=ts.transpileModule(read(n),{fileName:n,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.Preserve,target:ts.ScriptTarget.ES2022}}).diagnostics;
  assert.deepEqual(found.map(d=>ts.flattenDiagnosticMessageText(d.messageText," ")),[],n);}
});
test("the casualty list tells refused from failed, and neither is an empty list",()=>{
 const readBoard=new Function("return "+ts.transpileModule("("+/readBoard=(.*);/.exec(m29)[1].replace('MassState["board"]',"any")+")",{}).outputText.trim().replace(/;$/,""))();
 assert.equal(readBoard("denied"),null);assert.equal(readBoard("unavailable"),null);assert.equal(readBoard(null),null);
 const empty={casualties:[]};assert.equal(readBoard(empty),empty);
 assert.match(m29,/refused\(b\.status\)\?"denied":"unavailable"/);
 assert.match(views,/This does not mean there is no casualty/);
 assert.doesNotMatch(views,/was refused \("\+r\.code/,"no code word is shown");
});
test("the second opinion says why no priority can be chosen",async()=>{
 const {edForm}=await load(read("ed-forms.ts")),run={second:()=>{}};
 const note=(x,tr=e=>e)=>edForm("second",tr,{levels:[],run,...x}).note;
 assert.match(note({levelsState:"none"}),/has not set its priority levels/);
 assert.match(note({levelsState:"none"},(_e,f)=>f),/niveaux de priorité/);
 assert.match(note({levelsState:"unread"}),/could not be read/);
 assert.equal(note({levels:[["P1","One"]]}),undefined);
});
test("a gap is never headed Not connected, and a failed resuscitation read never says there was none",()=>{
 for(const s of [lists,file,views])assert.doesNotMatch(s,/<NotConnected why=/);
 assert.match(file,/This does not mean there was none/);
 assert.match(file,/idd\?sexLabel\(idd\.administrativeSex,L\)/,"a sex that was not read is not said to be unrecorded");
});
test("nothing is asked or offered that this job can only be refused",()=>{
 assert.match(lists,/usePendingOutcomes\(role==="director"&&mayStays\)/);
 assert.match(lists,/if\(!stockOn\|\|!mayStock\)return;/);
 assert.match(views,/useAreaData\(\["triage"\],mayStats\?range:null,zone\)/);
 assert.match(lists,/filter\(\(\[,a\]\)=>a===t\.h1\?mayArrive:a===t\.h5\|\|mayTriage\)/);
 assert.match(lists,/&&!own\?/);
});
test("no observation bed and no priority policy are a set-up still to do, with who does it",()=>{
 assert.match(lists,/!why&&beds\?\.length===0&&/);assert.match(lists,/whoChanges\("clinical:workflow_rules",L\)/);
 assert.match(lists,/labels\?\.length===0\?\{k:"none"/);
});
