// The laboratory pages in a new hospital: nothing set up, a service that answers slowly the first time, one list of several that fails.
// Run: node --test tests/lab_pages_open_empty.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readTwice,unanswered} from "../apps/web/lib/read-again.mjs";

const read=p=>readFileSync(new URL("../apps/web/components/lab/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");

test("a laboratory read without an answer is asked once more, a refusal or a module that is off is not",async()=>{
 const asks=async(status,error)=>{let n=0;await readTwice(async()=>{n++;return {ok:false,status,error};},{wait:0,again:unanswered});return n;};
 assert.equal(await asks(503,"lab_unavailable"),2);assert.equal(await asks(0,"lab_unavailable"),2);
 for(const [status,error] of [[403,"permission_denied"],[404,"not_found"],[503,"module_not_authorized"],[503,"cell_not_integrated"],[0,"offline"]])assert.equal(await asks(status,error),1,error);
});
test("a list that could not be read is not called empty, and an empty one names the page and the person",()=>{
 const flow=read("drawn/LabFlow.tsx");
 assert.match(flow,/setReasonsFailed\(true\)/);assert.match(flow,/setCatalogFailed\(true\)/);assert.match(flow,/setAnalyzersFailed\(!r\)/);
 assert.match(flow,/"config\/TEST",true/,"one refused field does not close the request form");
 const words=read("lab-text.ts").split("\n");
 for(const k of ["noCatalogue","noReasons"]){const [en,fr]=words.filter(l=>l.trim().startsWith(k+":"));assert.match(en,/Test Catalog/);assert.match(fr,/Catalogue des analyses/);assert.match(fr,/responsable du laboratoire/);}
});
test("without critical limits the catalogue says so in both languages, and one failed list does not hide the others",()=>{
 const pages=read("LabDrawnPages.tsx");
 assert.match(pages,/No critical limit is set yet: no result can raise a critical alert/);assert.match(pages,/Aucune limite critique n’est encore fixée/);
 assert.doesNotMatch(pages,/tab==="waiting"&&\(failed\|\|retiringFailed\)\)return/);
});
