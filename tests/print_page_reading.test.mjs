// A paper that a page has drawn becomes the sections of the one print engine (components/print/print-page.ts): nothing it says is lost, nothing of the screen
// (buttons, icons, hidden words, its own letterhead) is printed, and what must be read first stands in the warnings.
import {test} from "node:test";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {JSDOM} from "jsdom";
const {sectionsOf,readText}=await import("../apps/web/components/print/print-page.ts");
const paper=html=>{const d=new JSDOM("<main>"+html+"</main>").window.document;return d.querySelector("main");};
const read=(html,warnings)=>JSON.parse(JSON.stringify(sectionsOf(paper(html),warnings)));
test("headings, facts, tables with their groups and sums, lists and text keep their order",()=>{
 const s=read(`<h2>Visit</h2><dl><div><dt>Date</dt><dd>27/12/2026</dd></div><div><dt>Doctor</dt><dd><b>Dr A</b><br>Medicine</dd></div></dl>
  <h3>Values</h3><table><thead><tr><th>Test</th><th class="num">Result</th><th></th></tr></thead><tbody><tr><td colspan="3">Blood count</td></tr><tr><td>Hb</td><td data-off="">6.4 <small>low</small></td><td><button>Open</button></td></tr></tbody><tfoot><tr><td>Count</td><td>1</td><td></td></tr></tfoot></table>
  <h3>Advice</h3><p>Rest.</p><p>Drink water.</p><ol><li>First</li><li>Second</li></ol>`);
 assert.deepEqual(s.map(x=>x.type),["facts","table","text","notes"]);
 assert.deepEqual(s[0],{type:"facts",title:"Visit",rows:[["Date","27/12/2026"],["Doctor",{text:"Dr A",strong:true,note:"Medicine"}]]});
 assert.deepEqual(s[1].columns,[{label:"Test"},{label:"Result",align:"right"}],"the column that only holds buttons is left out");
 assert.deepEqual(s[1].groups,[{before:0,label:"Blood count"}]);assert.deepEqual(s[1].rows,[["Hb",{text:"6.4",note:"low",alert:true}]]);assert.deepEqual(s[1].totals,[["Count","1"]]);
 assert.equal(s[2].title,"Advice");assert.equal(s[2].text,"Rest.\nDrink water.");assert.deepEqual(s[3].items,["1. First","2. Second"]);
});
test("what must be read first goes to the warnings, once; the screen's own parts are not printed",()=>{
 const warnings=[],s=read(`<p data-not-released="">Not released yet: CRP</p><p role="alert">Critical value</p><p role="alert">Critical value</p><button>Print</button><p class="visually-hidden">hidden</p><p data-no-print="">screen only</p><svg class="lucide"><path/></svg><p>Kept</p>`,warnings);
 assert.deepEqual(warnings,["Not released yet: CRP","Critical value"]);assert.deepEqual(s,[{type:"text",text:"Kept"}]);
});
test("a written text keeps its own lines under its name; an empty answer is a dash, never left out",()=>{
 const s=read(`<h2>Note</h2><dl data-as-written=""><dt>History</dt><dd>Line one\nLine two</dd><dt>Plan</dt><dd></dd></dl><h2>Nothing under it</h2>`);
 assert.deepEqual(s,[{type:"text",title:"Note · History",text:"Line one\nLine two"},{type:"text",title:"Note · Plan",text:"—"},{type:"text",title:"Nothing under it",text:"—"}]);
});
test("both the findings and the conclusion of a replaced report say that they were replaced",()=>{
 const row=(k,v)=>`<tr><td>${k}</td><td><span data-as-written="">${v}</span></td></tr>`;
 const s=read(`<table><thead><tr><th>Report</th><th>Detail</th></tr></thead><tbody>${row("Conclusion","No fracture")}</tbody></table>
  <details><summary>Earlier version, replaced · Version 1</summary><table><thead><tr><th>Report</th><th>Detail</th></tr></thead><tbody>${row("Findings","Old findings")}${row("Conclusion","Fracture")}</tbody></table></details>`);
 assert.deepEqual(s.map(x=>[x.title,x.text]),[["Conclusion","No fracture"],["Earlier version, replaced · Version 1 · Findings","Old findings"],["Earlier version, replaced · Version 1 · Conclusion","Fracture"]]);
});
test("a critical result of the complete record is critical on paper too",()=>{
 const s=read(`<table><thead><tr><th>Test</th><th>Result</th></tr></thead><tbody><tr><td>K</td><td data-critical=""><span>7.1</span></td></tr></tbody></table>`);
 assert.deepEqual(s[0].rows,[["K",{text:"7.1",tone:"critical"}]]);
 const record=readFileSync(new URL("../apps/web/components/encounters/PatientRecord.tsx",import.meta.url),"utf8");
 assert.equal((record.match(/<td data-critical=\{[^}]*\}>\{[^?]*\?<Tag tone="crit"/g)??[]).length,(record.match(/<Tag tone="crit"/g)??[]).length,"every critical value marks its cell");
});
test("a drawing is kept without anything that could run; a form control gives its value",()=>{
 const [d]=read(`<svg viewBox="0 0 9 9" onload="x()"><script>x()</script><path d="M0 0"/></svg>`);
 assert.equal(d.type,"drawing");assert.doesNotMatch(d.html,/onload|script/);assert.match(d.html,/<path/);
 assert.equal(readText(paper(`<select><option>A</option><option selected>B</option></select>`).querySelector("select")),"B");
 assert.equal(readText(paper(`<div data-lines=""><strong>Code</strong><span>AB12</span></div>`)).trim().replace(/\n+/g,"|"),"Code|AB12");
});
