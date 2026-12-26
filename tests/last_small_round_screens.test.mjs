/** The last small repairs of screens before the release of 26 December 2026: each test names the words or the rule the page must keep. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");

test("an emergency outcome shown on the page can be confirmed before its history is read",()=>{
 assert.match(read("components/dashboards/triage/emergency/EdCase.tsx"),/find\(e=>e\.kind==="OUTCOME"\)\?\.code\?\?state\?\.outcome;if\(!code\)return refusalText\("no_outcome"/);
});
test("a corrected laboratory value names the value it replaced, English and French",()=>{
 const s=read("components/dashboards/doctor/drawn/ResultReviewDrawer.tsx");
 assert.match(s,/status==="AMENDED"/);assert.match(s,/data\.corrected\[String\(r\.amendsResultId\)\]/);
 assert.match(s,/Corrected by the laboratory: /);assert.match(s,/Corrigé par le laboratoire : /);
});
test("a service that did not answer is never said to have changed nothing",()=>{
 const s=read("components/app-shell/RefusalState.tsx"),part=s.slice(s.indexOf(" unreachable:"),s.indexOf(" unreachable:")+700);
 assert.match(part,/look first whether it is saved/);assert.match(part,/regardez d’abord si c’est enregistré/);
 assert.doesNotMatch(part.split("\n").slice(0,2).join("\n"),/Nothing was changed|Rien n’a été modifié/);
});
test("record tabs keep the width of their words on a phone",()=>{
 assert.match(read("app/globals.css"),/\.ptabs button\{flex:none;min-width:max-content\}/);
});
test("an accepted exit and the theatre tabs are shown in words, English and French",()=>{
 assert.match(read("lib/hr/people/catalogue.ts"),/"k":"SCHEDULED","l":\["Accepted, leaves on the last day","Acceptée, part le dernier jour"\]/);
 const words=read("components/drawn-work/words-extra.ts");
 for(const pair of ['"Summary":"Résumé"','"Before theatre":"Avant le bloc"','"Anaesthesia":"Anesthésie"'])assert.ok(words.includes(pair),pair);
});
