// Certification round of 2 January 2027: lists that read themselves again, beds still to clean, expired mortuary papers. Source-text checks, no browser.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const web=p=>read("apps/web/components/"+p),java=p=>read("services/"+p);

test("the lists read themselves again and a read without an answer keeps what is shown",()=>{
 const bedside=web("nursing/NurseTransfusion.tsx"),releases=web("blood-bank/EmergencyReleases.tsx"),body=web("MortuaryWorkbench.tsx");
 assert.match(bedside,/useAutoRefresh\(\(\)=>load\(true\),!busy\)/);assert.match(bedside,/if\(quiet&&r\.status!==401&&r\.status!==403\)return;/);
 assert.match(releases,/useAutoRefresh\(\(\)=>load\(true\),!busy\)/);assert.match(releases,/if\(!quiet\|\|r\.ok\|\|r\.status===401\|\|r\.status===403\)setRows\(null\)/);
 assert.match(body,/useAutoRefresh\(/);assert.match(body,/!busy&&!Object\.values\(form\)\.some\(Boolean\)\)/,"never while something is typed");
});
test("sterilisation: every set is listed, and the pages read themselves again except under an open form",()=>{
 const data=web("surgery-and-theatre/cssd-data.ts"),page=web("surgery-and-theatre/TheatreCssd.tsx"),chosen=web("surgery-and-theatre/CaseSterileSets.tsx");
 assert.equal((data.match(/useAutoRefresh\(\(\)=>load\(undefined,true\),live/g)??[]).length,2);
 assert.match(page,/const live=!form&&!stepBusy;/);assert.doesNotMatch(page+chosen,/cssd\/sets\?[^"]*limit=100/);
 assert.ok(chosen.indexOf("const [command,")<chosen.indexOf("const sterile="),"the state is made before it is read");
 assert.match(read("apps/web/app/api/operations/proxy/[...segments]/route.ts"),/p==="M14\/cssd\/cycles"\|\|p==="M14\/cssd\/sets",keys:\["state","offset"\]/);
 assert.match(java("operations-core/src/main/java/org/medicuria/operations/M14CssdService.java"),/ORDER BY code,set_id LIMIT \? OFFSET \?/);
});
test("a bed still to clean is marked and cannot be chosen for a patient",()=>{
 assert.match(web("drawn-work/DrawnKit.tsx"),/off\?:string\[\]/);
 const board=web("beds/BedBoard.tsx");
 assert.match(board,/bed\.waitsForCleaning/);assert.match(board,/disabled=\{[^}]*waitsForCleaning/);
 assert.match(read("apps/web/lib/beds/ward-record.ts"),/waitsForCleaning\?:boolean/);
 assert.match(web("wards-maternity/InpatientRecord.tsx"),/pas encore nettoyé/);
});
test("an expired paper at a mortuary release: the check stays and the page says what to do",()=>{
 const page=web("MortuaryWorkbench.tsx"),store=java("operations-core/src/main/java/org/medicuria/operations/mortuary/MortuaryStore.java"),issue=java("operations-core/src/main/java/org/medicuria/operations/MortuaryEvidenceApi.java");
 assert.match(page,/data-proof-to-renew/);assert.match(page,/What to do: 1\./);assert.match(page,/Que faire : 1\./);
 assert.match(store,/freshIdentityForRelease\(actor,before\)/);
 assert.match(issue,/version==1&&rows\.getFirst\(\)\.get\("released_at"\)==null/,"the identification can be issued again while the body is here");
});
test("a late reaction reaches the doctor, and a round not done does not end the others",()=>{
 assert.match(java("operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java"),/r\.reaction_open AND r\.status IN\('ADMINISTERED','COMPLETED'\)/);
 const tasks=java("clinical-core/src/main/java/org/medicuria/nursing/NursingTaskJdbc.java");
 assert.match(tasks.slice(tasks.indexOf("public Result notDone("),tasks.indexOf("public Result verify(")),/spawnNext\(c,a,command,t,taskId,shift,now\);/);
});
