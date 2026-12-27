// The rules of the one print engine that need no browser: the hospital's choices, both languages, and the bridges from lists and reports.
import assert from "node:assert/strict";
import {readdirSync,readFileSync} from "node:fs";
import test from "node:test";
const {PRINT_KEYS,printSettingsOf,STANDARD_PRINTING,paperFor,languageFor}=await import("../apps/web/components/print/print-settings.ts");
const {inBoth,words}=await import("../apps/web/components/print/print-doc.ts");
const {docFromLetterhead,docFromList,docFromReport,docFromSections}=await import("../apps/web/components/print/print-adapters.ts");

test("a service that does not know the printing choices leaves the standard, and a wrong value never counts",()=>{
 for(const answer of [undefined,null,{},{print_paper_documents:"A3",print_copies:99,print_logo:"maybe",print_colour:null}])assert.deepEqual(printSettingsOf(answer),STANDARD_PRINTING);
 const s=printSettingsOf({print_paper_documents:"A5",print_receipt_roll:"MM58",print_copies:2,print_logo:0,print_preview_first:"0"});
 assert.equal(paperFor("document",s),"A5");assert.equal(paperFor("report",s),"A4");assert.equal(paperFor("receipt",s),"58mm");
 assert.equal(s.copies,2);assert.equal(s.logo,false);assert.equal(s.previewFirst,false);
});
test("each choice of the engine is a registered setting of the control panel, with the same key, default and values",()=>{
 const listed=JSON.parse(readFileSync(new URL("../registers/facility-settings.d/printing.json",import.meta.url),"utf8")),keys=Object.values(PRINT_KEYS);
 // The list of reasons for printing belongs to the documents page, not to the look of the paper.
 assert.deepEqual(listed.map(s=>s.serviceKey).filter(k=>k!=="document_print_purposes").sort(),keys.map(k=>k[0]).sort());
 for(const [key,standard,allowed] of keys){const s=listed.find(x=>x.serviceKey===key);assert.equal(String(s.default),String(typeof standard==="boolean"?Number(standard):standard),key);
  if(s.optionLabels)assert.deepEqual(Object.keys(s.optionLabels),allowed,key);}
});
test("the same paper in English and in French becomes one paper in both, and nothing is joined that differs in shape",()=>{
 const en={kind:"document",title:"Bill",sections:[{type:"facts",rows:[["Name","SYNTHETIC A"]]}]},fr={kind:"document",title:"Facture",sections:[{type:"facts",rows:[["Nom","SYNTHETIC A"]]}]};
 const both=inBoth(en,fr);assert.equal(both.bilingual,true);assert.equal(words(both.title,"fr"),"Facture");assert.equal(words(both.title,"en"),"Bill");assert.equal(both.sections[0].rows[0][1],"SYNTHETIC A");
 assert.equal(languageFor(both,STANDARD_PRINTING,"en"),"both");assert.equal(languageFor(en,STANDARD_PRINTING,"fr"),"fr");
 assert.ok(!inBoth(en,{...fr,sections:[]}).bilingual);
});
test("the bridges keep every value, and a chart is followed by the table of its own figures",()=>{
 const list=docFromList({title:"List",columns:["A","B"],rows:[["1","2"]],filters:["Today"]});
 assert.equal(list.kind,"list");assert.deepEqual(list.sections.at(-1).rows,[["1","2"]]);
 const report=docFromReport({title:"R",period:"2026",figures:[{label:"Visits",value:3}],charts:[{title:"C",columns:["Day","Visits"],points:[{label:"Mon",value:null},{label:"Tue",value:3}]}]});
 assert.deepEqual(report.sections.map(s=>s.type),["figures","chart","table"]);assert.deepEqual(report.sections[2].rows,[["Mon",null],["Tue",3]]);
 const letter=docFromLetterhead({title:"L",meta:{number:"N-1",date:"01/01/2026"},patient:[["Name","SYNTHETIC B"]],content:"<p>x</p>",signs:true,paper:"a4-landscape",foot:{copyNumber:2,checkCode:"K"}});
 assert.deepEqual([letter.number,letter.date,letter.copyNumber,letter.checkCode,letter.orientation,letter.signs],["N-1","01/01/2026",2,"K","landscape","standard"]);
 assert.equal(docFromSections({title:"S",warning:"Not released",sections:[{heading:"H",rows:[["a",null]]}]}).warnings[0],"Not released");
});
const {belowZero,CHOICES,contrast,COLOUR_NAMES,meaningOf,sameColours,SHADES,STANDARD_COLOURS}=await import("../apps/web/components/print/print-colours.ts");
test("every colour a hospital may pick can be read, and critical and below zero are always a red",()=>{
 for(const [code,[ink,pale]] of Object.entries(SHADES))for(const ground of ["#FFFFFF",pale])assert.ok(contrast(ink,ground)>=4.5,code+" on "+ground);
 for(const n of COLOUR_NAMES)assert.ok(CHOICES[n].length>=5&&CHOICES[n].length<=8&&new Set(CHOICES[n]).size===CHOICES[n].length,n);
 for(const n of ["colourCritical","colourNegative"])for(const c of CHOICES[n]){const [r,g,b]=[1,3,5].map(i=>parseInt(SHADES[c][0].slice(i,i+2),16));assert.ok(r>=2.5*g&&r>=2.5*b,c+" is a red");}
 const doc=readFileSync(new URL("../docs/drawings/COLOURS.md",import.meta.url),"utf8");
 for(const n of COLOUR_NAMES)assert.ok(doc.includes(SHADES[STANDARD_COLOURS[n]][0]),n+": the standard is the one of COLOURS.md");
 assert.equal(printSettingsOf({print_colour_critical:"GREEN"}).colourCritical,"RED");assert.equal(printSettingsOf({print_colour_critical:"CRIMSON"}).colourCritical,"CRIMSON");
});
test("the first tones print as the meanings, and two meanings in one colour are found",()=>{
 assert.deepEqual(["low","normal","high","danger","muted","critical"].map(meaningOf),["info","done","attention","urgent","off","critical"]);
 assert.deepEqual(sameColours(STANDARD_COLOURS),[]);assert.deepEqual(sameColours({...STANDARD_COLOURS,colourDone:"TEAL",colourInfo:"TEAL"}),[["colourDone","colourInfo"]]);
});
test("only an amount turns red by itself below zero",()=>{
 for(const v of ["−12 500 FCFA","-500 XAF","− 8 000 FCFA","XAF -5,000","-€12.50","(5 000 FCFA)","\u22125\u202f000\u00a0FCFA"])assert.ok(belowZero(v),v);
 for(const v of ["12 500 FCFA","0 FCFA","-0 FCFA","5 000 – 8 000 FCFA","-6.5","−2.1 SD","-6.5 mmol/L","-3 days","-20 °C","RC-12 FCFA","—",""])assert.ok(!belowZero(v),v);
 assert.ok(belowZero("-12,500",true)&&belowZero("(300)",true));assert.ok(!belowZero("12",true)&&!belowZero("2-3",true)&&!belowZero("-3 days",true)&&!belowZero("-500 FCFA",false));
});
/* One engine: only components/print prints, and only it says how paper looks. Both lists below may only get shorter. */
const web=new URL("../apps/web/",import.meta.url),ENGINE="components/print/";
/** Files of the web app outside the engine, by ending. Built files and tests are no part of it. */
const filesOf=(ending,dir="")=>readdirSync(new URL(dir||".",web),{withFileTypes:true}).flatMap(e=>e.isDirectory()?["node_modules","public",".next"].includes(e.name)||dir+e.name+"/"===ENGINE?[]:filesOf(ending,dir+e.name+"/")
 :ending.test(e.name)&&!/\.test\.\w+$/.test(e.name)&&e.name!=="next-env.d.ts"?[dir+e.name]:[]);
const source=f=>readFileSync(new URL(f,web),"utf8");
/** Blanks comments, so words about printing do not count; `//` inside an address stays. */
const code=s=>s.replace(/\/\*[\s\S]*?\*\//g," ").replace(/(^|[^:"'`\\])\/\/[^\n]*/g,"$1");
/** The browser's print: called without arguments, handed on as a function, or through the engine's own frame helpers. */
const browserPrints=s=>(code(s).match(/\.print\s*(?:\?\.)?\(\s*\)|\bwindow\.print\b(?!\s*\()|\b(?:printAndReturn|openPrintFrame|printFrameWithRelease|printWithRelease|printElement)\s*\(/g)??[]).length;
const PRINTS={
 "components/forms-and-documents/DocumentPrintPanel.tsx":[1,"the stored copy of the document service, printed byte for byte after its release was checked"],
 "components/records/connections-21.ts":[1,"the page the document service recorded, printed as it was recorded"],
};
/** Declarations in `@media print` that do more than hide, and every `@page`. */
function paperRules(css){
 const s=css.replace(/\/\*[\s\S]*?\*\//g," ");let n=(s.match(/@page\b/g)??[]).length;
 for(const m of s.matchAll(/@media\s+print\s*\{/g)){
  let depth=1,i=m.index+m[0].length;const from=i;
  for(;i<s.length&&depth;i++)depth+=s[i]==="{"?1:s[i]==="}"?-1:0;
  const body=s.slice(from,i-1).replace(/@page[^{]*\{[^}]*\}/g," ");
  for(const rule of body.matchAll(/\{([^{}]*)\}/g))n+=rule[1].split(";").map(d=>d.trim()).filter(d=>d&&!/^display\s*:\s*none\b/.test(d)&&!/^visibility\s*:\s*hidden\b/.test(d)).length;
 }
 return n;
}
const PAPER={
 "app/globals.css":[34,"any page printed from the browser's menu: dark colours back to black on white, the shell hidden"],
 "components/dashboards/kit/in-front-dialog.module.css":[17,"an open window printed from the browser's menu shows all of its content"],
 "app/ui/catalog/interaction.css":[3,"the catalogue page printed from the browser's menu"],
 "components/app-shell/app-shell.module.css":[3,"the shell gives its room back when a page is printed from the browser's menu"],
 "components/drawn-work/drawn-work.module.css":[3,"a drawn sheet printed from the browser's menu loses its frame"],
 "components/patient-portal/patient-portal.module.css":[3,"a patient without a staff preview prints the page from the browser's menu"],
 "components/billing-and-cashier/billing.module.css":[2,"black on white when the page is printed from the browser's menu"],
 "components/dashboards/kit/kit.module.css":[1,"a fixed part no longer covers a page printed from the browser's menu"],
 "components/profile/profile.module.css":[1,"a card is not cut in two when the page is printed from the browser's menu"],
 "components/statistics/statistics.module.css":[1,"the figures shown instead of the chart when the page is printed from the browser's menu"],
 "lib/synthetic-preview/m19-state.mjs":[3,"the page of the synthetic preview server, no part of the hospital's app"],
 "styles/drawn/":[392,"copies of the approved drawings, made by a tool and not edited here"],
};
/** Every file with a breach must be listed with its exact number: more is a new breach, fewer means the list must be shortened. */
function onlyShrinks(found,listed,what){
 for(const [f,n] of Object.entries(found))assert.ok(n<=(listed[f]?.[0]??0),f+": "+n+" "+what+", "+(listed[f]?.[0]??0)+" allowed. Use printDocument (components/print).");
 for(const [f,[n,why]] of Object.entries(listed)){assert.ok(why.length>20,f+" needs a reason");assert.equal(found[f]??0,n,f+" has fewer "+what+" now: lower its number or take it off the list");}
}
function counted(files,count){
 const found={};
 for(const f of files){const n=count(source(f)),name=f.startsWith("styles/drawn/")?"styles/drawn/":f;if(n)found[name]=(found[name]??0)+n;}
 return found;
}
test("nothing outside the one print engine opens the browser's print",()=>{
 assert.equal(browserPrints("onClick={()=>window.print()}"),1);assert.equal(browserPrints("onClick={window.print}"),1);assert.equal(browserPrints("frame.contentWindow?.print()"),1);
 assert.equal(browserPrints("receipt.print(id);printDocument(doc,lang);// window.print()"),0);
 onlyShrinks(counted(filesOf(/\.(?:[mc]?[jt]s|[jt]sx)$/),browserPrints),PRINTS,"browser prints");
});
test("nothing outside the one print engine lays out paper",()=>{
 assert.equal(paperRules("@page{size:A4}@media print{nav{display:none!important}main{padding:0;color:#000}}"),3);assert.equal(paperRules("@media print{nav,aside{display:none}}@media screen{p{margin:0}}"),0);
 onlyShrinks(counted(filesOf(/\.(?:css|[mc]?[jt]s|[jt]sx)$/),paperRules),PAPER,"paper rules");
});
