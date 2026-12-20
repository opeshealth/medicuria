// Source-level guard: M13 dispense label and restock list print only returned data, in EN and FR, through the app's existing window.print mechanism. Not a browser test.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const prints=read("apps/web/components/pharmacy/PharmacyPrints.tsx");
const css=read("apps/web/components/pharmacy/pharmacy-print.css");
const bench=read("apps/web/components/pharmacy/PharmacyWorkbench.tsx");
const stripped=prints.replace(/\/\*[\s\S]*?\*\//g,"");

test("the label carries no dosing, frequency, storage or safety wording in either language",()=>{
 assert.doesNotMatch(stripped,/\bdos(e|es|age|ing)\b/i);
 assert.doesNotMatch(stripped,/\b(tablet|capsule|morning|midday|night|daily|twice|TDS|BD|OD)\b/i);
 assert.doesNotMatch(stripped,/keep out of reach|store in|cool, dry|take with|before meals|after meals/i);
 assert.doesNotMatch(stripped,/posologie|comprimé|matin|midi|soir|quotidien|hors de la portée|conserver/i);
 assert.doesNotMatch(stripped,/instructions?\s*[:=]/i);
});
test("label fields come only from the dispense record and are omitted when absent",()=>{
 for(const f of ["patientRef","productCode","quantity","batchNo","expiryDate","occurredAt","actorId","handedOverBy"])assert.match(prints,new RegExp("\\b"+f+"\\b"));
 assert.match(prints,/filter\(\(\[,v\]\)=>v!==""\)/);
 assert.match(bench,/\["AUTHORIZED","HANDED_OVER","RECONCILED"\]\.includes\(s\(d\.status\)\)/);
 assert.match(bench,/<LabelSheet d=\{d\}/);
 assert.match(prints,/staffName\(staff,id,lang\)/);
});
test("restock list uses only the loaded stock rows; a reorder level is used only when the server reports one",()=>{
 assert.match(bench,/<ManifestSheet all=\{rows\} view=\{view\.map\(i=>rows\[i\]\)\}/);
 assert.match(prints,/r\.reorderLevel/);
 assert.match(prints,/if\(!all\.some\(r=>level\(r\)!==null\)\)return \{mode:"view",rows:view\}/);
 assert.match(prints,/Number\(s\(r\.available\)\|\|0\)<=l/);
 assert.doesNotMatch(stripped,/reorderLevel\s*[:=]\s*\d|minThreshold|\|\|\s*\d+\)?\s*;?\s*\/\/\s*default/);
 assert.match(prints,/has not set a reorder level/);
 assert.match(prints,/Aucun seuil de réapprovisionnement n’est défini/);
});
test("English and French strings exist for every printed label",()=>{
 const en=/en:\{([\s\S]*?)\n\s*fr:\{/.exec(prints)?.[1]??"",fr=/\n\s*fr:\{([\s\S]*?)\n\} as const/.exec(prints)?.[1]??"";
 const keys=b=>[...b.matchAll(/(?:^|[,{\s])([a-zA-Z]+):"/g)].map(m=>m[1]).sort();
 assert.ok(keys(en).length>=25);
 assert.deepEqual(keys(en),keys(fr));
 assert.match(prints,/printLabel:"Print label"/);
 assert.match(prints,/printLabel:"Imprimer l’étiquette"/);
 assert.match(prints,/printList:"Print restock list"/);
 assert.match(prints,/printList:"Imprimer la liste de réapprovisionnement"/);
});
test("printing records the release first, then uses the browser print with print rules; the view itself sends nothing",()=>{
 // Record before print: printWithRelease records the M31 print release (copy number, QR) and then opens the browser print.
 assert.match(prints,/onClick=\{\(\)=>void printWithRelease\(\{documentKind:\("PHARMACY_"\+kind\)/);assert.doesNotMatch(stripped,/window\.print\(\)/);
 assert.match(read("apps/web/components/print/print-release.ts"),/export async function printWithRelease[\s\S]*?recordPrintRelease\([\s\S]*?\(nativePrint\?\?window\.print\)\.call\(window\)/);
 assert.match(prints,/document\.body\.dataset\.pharmacyPrint=kind/);
 assert.match(prints,/delete document\.body\.dataset\.pharmacyPrint/);
 assert.match(css,/@media print\{/);
 assert.match(css,/body\[data-pharmacy-print\]>\*:not\(\.pharmacy-print-root\)\{display:none!important\}/);
 assert.doesNotMatch(stripped,/fetch\(|XMLHttpRequest|sendBeacon/);
 assert.match(prints,/useLetterhead\(lang\)/);
 // The A4 restock list carries the universal letterhead and footer; the 100 x 75 mm dispense label keeps its own small head.
 assert.match(prints,/usePrintLetterhead\(lang\)/);assert.match(prints,/<PrintLetterhead model=\{h\} lang=\{lang\}\/>/);assert.match(prints,/<PrintFooter model=\{h\} lang=\{lang\}\/>/);
});
test("flat styling and an icon on every action",()=>{
 assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g,""),/box-shadow|text-shadow|gradient|backdrop-filter|filter:/);
 for(const icon of ["Printer","X"])assert.match(prints,new RegExp("<"+icon+" size=\\{20\\} aria-hidden=\"true\"/>"));
 assert.match(bench,/<Tag \{\.\.\.I\}\/>\{PRINT_TEXT\[lang\]\.printLabel\}/);
 assert.match(bench,/<Printer \{\.\.\.I\}\/>\{PRINT_TEXT\[langOfT\(t\)\]\.printList\}/);
});
test("existing pharmacy behaviour is untouched: same routes, no new write",()=>{
 assert.doesNotMatch(prints,/bff\(|post\(|get\(/);
 assert.match(bench,/post\("dispenses\/"\+id\+"\/handover"/);
 assert.match(bench,/dispenses\/"\+id\+"\/reconciliation"/);
});
