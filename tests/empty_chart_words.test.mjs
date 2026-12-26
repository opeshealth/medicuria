/** "My work" never gives a wrong all-clear: an empty box says loading, not read, or nothing waiting. The link to the older page is in plain words. */
import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {emptyWords} from "../apps/web/lib/app-shell/empty-chart.mjs";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
const words={loading:"Loading…",notRead:"Not read"};
test("an empty chart says loading first, then not read, and only then nothing",()=>{
 assert.equal(emptyWords({loading:true,unread:1},words,"Nothing waiting."),"Loading…");
 assert.equal(emptyWords({loading:false,unread:1},words,"Nothing waiting."),"Not read");
 assert.equal(emptyWords({loading:false,unread:0},words,"Nothing waiting."),"Nothing waiting.");
});
test("My work of administration and of the programmes uses these words in every chart and list",()=>{
 const admin=read("components/identity-and-access/admin-it/Pages.tsx"),programmes=read("components/programmes/drawn/Pages.tsx");
 for(const page of [admin,programmes])assert.doesNotMatch(page,/empty=\{[tw]\.nothingYet\}/);
 assert.equal(admin.match(/emptyWords\(\{loading,unread\}/g)?.length,3);
 assert.equal(programmes.match(/emptyWords\(\{loading,unread:unread\.length\}/g)?.length,2);
});
test("the link to the earlier page is in plain words, English and French",()=>{
 for(const file of ["components/app-shell/DrawnWithDetailed.tsx","lib/programmes/drawn/words.ts"]){
  const text=read(file);
  assert.doesNotMatch(text,/Detailed working view|Vue de travail détaillée/);
  assert.match(text,/All steps of this page/);assert.match(text,/Toutes les étapes de cette page/);
 }
});
