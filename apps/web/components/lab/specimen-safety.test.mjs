// Laboratory specimen identity safeguards (audit W5-04, R-W5-01). Run: node --test apps/web/components/lab/specimen-safety.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {labelMarkup} from "./specimen-label.ts";

const flow=readFileSync(new URL("./drawn/LabFlow.tsx",import.meta.url),"utf8");
const steps=flow.slice(flow.indexOf("function Collect("),flow.indexOf("type Line="));

test("the read-back is never filled from the expected specimen number",()=>{
 assert.doesNotMatch(steps,/autoBarcode|Auto-Fill|Remplir/i,"no auto-fill helper or button");
 assert.doesNotMatch(steps,/setReadback\((?!e\.target|""|"")/,"the read-back is set only from what the person scans or types, or cleared");
 assert.doesNotMatch(steps,/setReadback\([^)]*accessionNo/,"never copied from the accession");
});

test("the container is never guessed from the specimen type",()=>{
 // The refusal of an empty container may name one as an example; no other place names a container.
 const example='"Say which container you used, for example EDTA tube.","Indiquez le contenant utilisé, par exemple tube EDTA."';
 assert.equal(steps.split(example).length,2);
 assert.doesNotMatch(steps.replace(example,""),/EDTA|SERUM-GOLD|URINE-STERILE/,"no default container code");
 assert.match(steps,/\[container,setContainer\]=useState\(""\)/,"the container starts empty");
 assert.doesNotMatch(steps,/setContainer\((?!e\.target|"")/,"the container is set only by the person");
});

test("the label carries two identifiers, the collection time and the collector",()=>{
 const html=labelMarkup({accession:"LABABCDEFGH23",patient:"Test Patient",recordNo:"1A2B3C4D",tests:"Full blood count",type:"Blood",collectedAt:"2026-12-08 10:15",lang:"en"});
 assert.match(html,/Test Patient/);
 assert.match(html,/Record no\. 1A2B3C4D/);
 assert.match(html,/Collected 2026-12-08 10:15/);
 assert.match(html,/by ________/,"no known collector: a line to initial at the bedside");
 const named=labelMarkup({accession:"LABABCDEFGH23",patient:"A",recordNo:"B",tests:"C",type:"D",collectedAt:"E",collector:"N. Nurse",lang:"fr"});
 assert.match(named,/N° dossier B/);assert.match(named,/par N\. Nurse/);
});

test("label text is escaped",()=>{
 const html=labelMarkup({accession:"LABABCDEFGH23",patient:"<script>",recordNo:"x",tests:"t",type:"y",collectedAt:"z",lang:"en"});
 assert.doesNotMatch(html,/<script/i);
 assert.ok(html.includes("&lt;script&gt;"),"the words are kept, as text");
});
