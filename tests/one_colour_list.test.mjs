// One colour list for the whole platform (owner, 27 December 2026): the colours are written in apps/web/app/globals.css, what a stored state means in
// apps/web/lib/status-colours.ts (docs/drawings/COLOURS.md). Nothing else types a meaning colour or the navy by hand, or gives a state its own colour.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {areaTone,badgeTone,belowZero,meaningOfState,pillOfState} from "../apps/web/lib/status-colours.ts";

const WEB=new URL("../apps/web/",import.meta.url);
const read=p=>readFileSync(new URL(p,WEB),"utf8").replace(/\r\n/g,"\n");
const walk=dir=>readdirSync(new URL(dir+"/",WEB),{withFileTypes:true}).flatMap(e=>e.isDirectory()?(e.name==="node_modules"?[]:walk(dir+"/"+e.name)):[dir+"/"+e.name]);
const files=["app","components","lib","styles"].flatMap(walk).filter(f=>/\.(css|tsx?|mjs)$/.test(f)&&!/\.(test|browser)\.|\.d\.m?ts$/.test(f));
const noComments=s=>s.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*\/\/.*$/gm,"");

const globals=read("app/globals.css");
const NAMES=["danger","danger-bg","danger-hover","danger-border","warning","warning-bg","warning-border","info","info-bg","info-border","success","success-bg","success-border","navy"];
const LIST=NAMES.map(n=>{const m=new RegExp("--(?:light-)?"+n+":(#[0-9A-Fa-f]{6})[;}]").exec(globals);assert.ok(m,"globals.css names --"+n);return m[1].toLowerCase();});
const typed=s=>(noComments(s).match(/#[0-9a-fA-F]{6}\b/g)??[]).filter(h=>LIST.includes(h.toLowerCase())).length;

/** Where a meaning colour may be written, and why. */
const ALLOWED={
 "app/globals.css":"the list itself",
 "components/print/":"the printed papers are their own page without globals.css; the shades a hospital may pick are listed there",
 "lib/auth-navigation-error.mjs":"the sign-in error page is sent by the server when no stylesheet can be loaded",
 "lib/synthetic-preview/":"documents of the demonstration data, sent as whole pages without the application's stylesheet",
};
/** Drawn sheets that still type one: the count may only go down. */
const DRAWN={"styles/drawn/2-doctor.css":7,"styles/drawn/22-account-recovery-and-role.css":22};

test("no file outside the list types a meaning colour or the navy by hand",()=>{
 const wrong=[],allowed=f=>Object.keys(ALLOWED).some(a=>a.endsWith("/")?f.startsWith(a):f===a);
 for(const f of files){if(allowed(f))continue;const n=typed(read(f)),most=DRAWN[f]??0;if(n>most)wrong.push(f+" types "+n+(most?" (most "+most+")":""));}
 assert.deepEqual(wrong,[],"use var(--danger), var(--navy) and so on from app/globals.css");
});
test("the baseline of the drawn sheets only shrinks",()=>{
 for(const [f,most] of Object.entries(DRAWN))assert.equal(typed(read(f)),most,f+" types fewer now: lower its number");
});

const AS={critical:"critical",crit:"critical",urgent:"urgent",urg:"urgent",danger:"urgent",bad:"urgent",warning:"attention",warn:"attention",waiting:"attention",good:"done",ok:"done",done:"done",
 info:"info",off:"off",neutral:"off",idle:"off",grey:"off",undefined:"off"};
/** The same code means something else in this place. "rou" is not checked: the older drawings paint both under way and not live with it. */
const OWN={
 "components/clinical-documents/ClinicalDocuments.tsx":["READY"],        // ready to be signed: it waits
 "components/statistics/ui.tsx":["READY","SUBMITTED"],                   // ready to be approved: it waits; submitted to the ministry: finished
 "components/dashboards/diagnostics/LabHomePanels.tsx":["ACCEPTED","PROCESSED"], // the sample is in, the result still waits
 "components/lab/drawn/LabFlow.tsx":["ACCEPTED","PROCESSED"],
 "lib/hr/people/leaving.ts":["OPEN","CLOSED"],                           // the access of somebody who left: closed is finished
 "lib/billing-and-cashier/format.ts":["OPEN"],                           // an open account is under way
};
test("a stored state has the colour of the one list in every area map",()=>{
 const wrong=[];
 for(const f of files.filter(f=>/\.tsx?$/.test(f)&&f!=="lib/status-colours.ts"&&!f.startsWith("components/print/")))for(const m of noComments(read(f)).matchAll(/\b([A-Z][A-Z_]{2,}): ?(?:"([a-z]+)"|(undefined)|\[[^\]{}]{2,160}?,"([a-z]+)"\])/g)){
  const as=AS[m[2]??m[3]??m[4]],want=meaningOfState(m[1]);
  if(as&&want&&as!==want&&!OWN[f]?.includes(m[1]))wrong.push(f+": "+m[1]+" is "+want+", not "+as);
 }
 assert.deepEqual(wrong,[]);
});
test("the stock requests of a department and of the stock office have one colour per state",()=>{
 const src=read("lib/stock-requests/labels.ts"),map=name=>Object.fromEntries([...new RegExp("const "+name+":[^=]*=\\{([^}]*)\\}").exec(src)[1].matchAll(/([A-Z_]+):"([a-z]+)"/g)].map(m=>[m[1],m[2]]));
 const DEPT_TONE=map("DEPT_TONE"),OFFICE_TONE=map("OFFICE_TONE"),PRIORITY_TONE=map("PRIORITY_TONE");
 assert.equal(Object.keys(DEPT_TONE).length,10);assert.deepEqual(DEPT_TONE,OFFICE_TONE);
 for(const [state,tone] of Object.entries(DEPT_TONE))if(meaningOfState(state))assert.equal(AS[tone],meaningOfState(state),state);
 for(const [p,tone] of Object.entries(PRIORITY_TONE))assert.equal(AS[tone],meaningOfState(p),p);
});
test("critical is solid red, urgent is not; draft and cancelled are grey; an unknown state is never good",()=>{
 assert.equal(badgeTone("CRITICAL"),"critical");assert.equal(pillOfState("EMERGENCY"),"crit");assert.equal(areaTone("critical"),"critical");
 assert.equal(badgeTone("STAT"),"urgent");assert.equal(badgeTone("CANCELLED"),undefined);assert.equal(pillOfState("DRAFT"),"off");
 assert.equal(areaTone("SOMETHING_NEW"),"neutral");assert.equal(meaningOfState(null),undefined);
 for(const [f,rule] of [["components/dashboards/kit/kit.module.css",'.badge[data-tone="critical"]'],["components/dashboards/doctor/drawn-page.module.css",'.pill[data-tone="critical"]'],["components/drawn-work/drawn-work.module.css",".critical"],
  ["components/dashboards/dw/dw.module.css",":global(.pill.crit)"],["components/record-detail/drawn-detail.module.css",":global(.pill.crit)"]]){
  const css=read(f),i=css.indexOf(rule+"{");assert.ok(i>=0,f+" has "+rule);const body=css.slice(i,css.indexOf("}",i));assert.match(body,/background:var\(--danger\)/,f);assert.match(body,/color:var\(--on-danger\)/,f);}
});
test("no state stands under two meanings",()=>{
 const src=read("lib/status-colours.ts"),codes=[...src.matchAll(/^ (?:critical|urgent|attention|done|info|off):"([A-Z_ ]+)"/gm)].flatMap(m=>m[1].split(" "));
 assert.ok(codes.length>100);assert.deepEqual(codes.filter((c,i)=>codes.indexOf(c)!==i),[]);
});
test("an amount below zero is red, from the stored amount",()=>{
 assert.equal(belowZero(-1),"amount-below-zero");assert.equal(belowZero("-2500"),"amount-below-zero");assert.equal(belowZero(-5n),"amount-below-zero");
 for(const v of [0,"0",12,null,undefined,"","—"])assert.equal(belowZero(v),undefined);
 assert.match(globals,/\.amount-below-zero\.amount-below-zero\{color:var\(--danger\)\}/);
});
