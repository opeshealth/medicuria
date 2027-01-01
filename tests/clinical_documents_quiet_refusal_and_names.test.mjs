// Launch test, 28 December 2026: a nurse saw a yellow fault "Referral letters: Not available to your role" with "Try again"; the opened document
// said "Written by: Staff member, ref. 519a9e24"; and the Sign button turned into a grey box while it worked.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {combineSources,failureState} from "../apps/web/lib/clinical-documents/clinical-documents.mjs";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
// CI runs on Linux and the sources are CRLF here: line ends are made plain before anything is matched.
const read=p=>readFileSync(path.join(root,"apps/web/components/clinical-documents",p),"utf8").replaceAll("\r\n","\n");
const page=read("ClinicalDocuments.tsx");

test("a part the job may not read is left out; every other failure is still said",()=>{
 assert.equal(failureState(403),"denied");assert.equal(failureState(500),"failed");assert.equal(failureState(401),"login");
 assert.match(page,/const problems=\(merged\?\.problems\?\?\[\]\)\.filter\(p=>p\.state!=="denied"&&\(filter==="all"\|\|p\.type===filter\)\);/);
 // The same filter, on what the read gives: the refused part is gone, the failed one stays with its retry.
 const {problems}=combineSources([{type:"note",state:"ready",docs:[]},{type:"referral",state:failureState(403),docs:[]},{type:"lab",state:failureState(502),docs:[]}]);
 assert.deepEqual(problems.filter(p=>p.state!=="denied"),[{type:"lab",state:"failed"}]);
 assert.match(page,/problems\.some\(p=>p\.state!=="limited"&&p\.type!=="imaging"\)&&<li>\{retry\}<\/li>/);
});
test("who wrote and who signed: a name the audit service gives before the short reference",()=>{
 assert.match(page,/import \{useActorNames\} from "\.\.\/audit\/use-actor-names";/);
 assert.match(page,/const actors=useActorNames\(\[opened\?\.note\?\.author,opened\?\.note\?\.signer\]\);/);
 assert.match(page,/return \(ref&&!colleague\(staff,ref\)&&actors\?\.get\(ref\.toLowerCase\(\)\)\?\.name\)\|\|staffName\(staff,ref,lang as Lang\);/);
 assert.match(page,/\{fact\(t\.author,who\(note\.author\)\)\}/);
});
test("a button that is working keeps its colour and a word: busy, never disabled",()=>{
 const sign=read("SignOwnDraft.tsx");
 assert.match(sign,/<button type="button" className="button-primary" aria-busy=\{busy\|\|undefined\} onClick=\{\(\)=>void sign\(\)\} data-sign-own-draft="">/);
 assert.match(sign,/\{busy\?t\.signing:t\.sign\}<\/button>/);assert.match(sign,/async function sign\(\)\{\s*if\(busy\|\|pressed\.current\)return;/,"a second press does nothing");
 for(const [file,src] of [["ClinicalDocuments.tsx",page],["NurseDocumentCreate.tsx",read("NurseDocumentCreate.tsx")]]){
  assert.doesNotMatch(src,/<button type="submit" className="button-primary" disabled=\{busy\}/,file);
  // The button that was pressed stays filled and says it is working; in the nurse form the other of the two buttons is switched off meanwhile.
  assert.match(src,/<button type="submit" className="button-primary" (disabled=\{busy&&!signing\} aria-busy=\{\(busy&&signing\)\|\|undefined\}|aria-busy=\{busy\|\|undefined\})/,file);
  assert.match(src,/if\(busy(\|\|under\.current)?\)return;/,file);
 }
});
