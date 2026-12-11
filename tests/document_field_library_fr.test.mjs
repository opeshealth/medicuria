// I18N-01: every hospital document field label and group title has French, and the printed-label table the renderers read (frenchText) carries it.
// The French is a draft listed in docs/certification/FRENCH_REVIEW_QUEUE.json (needsClinicalTerminologyReview); passing is not a native-speaker or clinical review.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>JSON.parse(readFileSync(new URL("../"+p,import.meta.url),"utf8"));
const lib=read("registers/hospital-document-field-library.json"),table=read("apps/web/components/print-marks/print-fr.json");
const queue=new Map(read("docs/certification/FRENCH_REVIEW_QUEUE.json").entries.map(e=>[e.key,e]));
const groups=Object.entries(lib.fieldGroups);

test("every group title and field label has a non-empty French value",()=>{
 // 61 groups and 346 fields: the specimen and label groups and the field sets cut by commit 1f9568815 are restored from 11241f109.
 // PR #545 adds the guardian, docControl, facility, vitals and custodyHandover groups and two imaging report fields: 66 groups, 380 fields.
 // Lab and imaging request groups add 16 ordering fields.
 assert.equal(groups.length,68);
 let fields=0;
 for(const [key,g] of groups){
  assert.ok(typeof g.titleFr==="string"&&g.titleFr.trim(),"group "+key);
  for(const f of g.fields){fields++;assert.ok(typeof f.labelFr==="string"&&f.labelFr.trim(),"field "+f.id);}
 }
 assert.equal(fields,396);
});
test("the renderers' French table gives the same French, and each new entry waits for review",()=>{
 for(const [,g] of groups){
  assert.equal(table[g.title],g.titleFr,g.title);
  for(const f of g.fields)assert.equal(table[f.label],f.labelFr,f.label);
 }
 for(const [,g] of groups)for(const en of [g.title,...g.fields.map(f=>f.label)]){
  const e=queue.get("print."+en);assert.ok(e,"queued: "+en);assert.equal(e.reviewed,false);
 }
});
