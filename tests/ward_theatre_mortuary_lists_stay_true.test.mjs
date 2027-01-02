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
test("the two release papers are issued again only as a repeat of the first, while the body is here",()=>{
 const issue=java("operations-core/src/main/java/org/medicuria/operations/MortuaryEvidenceApi.java"),page=web("MortuaryWorkbench.tsx");
 assert.match(issue,/if\(stale&&!\(bodyHere&&releasePaperRenewed\(/);
 assert.match(issue,/return MortuaryPaperReads\.issuedBefore\(/);
 assert.match(java("operations-core/src/main/java/org/medicuria/operations/mortuary/api/MortuaryPaperReads.java"),/for_action=\? AND proof_kind=\? "\+\s*"AND expected_version=\? AND external_ref=\? AND recipient_ref=\?/);
 assert.match(page,/same step, case version, reference and recipient/);assert.match(page,/même étape, la même version du dossier/);
});
test("a failed biological test stops the steriliser, in the database too, and lists the sets to check again",()=>{
 const key="cssd_failed_biological_test_stops_steriliser",cssd=java("operations-core/src/main/java/org/medicuria/operations/M14CssdService.java");
 const sql=read("services/operations-core/db/migration/V1991__m14_failed_biological_test_stops_the_steriliser.sql");
 const entry=JSON.parse(read("registers/facility-settings.d/theatre-cssd.json")).find(x=>x.key===key);
 assert.equal(entry.default,1);assert.match(web("surgery-and-theatre/M14ConfigPanel.tsx"),new RegExp('key:"'+key+'"'));
 assert.match(sql,new RegExp("hospital_setting\\(NEW\\.cell_id,NEW\\.facility_id,'M14','"+key+"',1\\)=1"));
 assert.match(sql,/CHECK\(NOT \(biological_stop AND biological_failed\)\)/);
 assert.equal(cssd.split("M14CssdRules.requireBiologicalTest(").length-1,2,"at the start and at the release");
 assert.match(cssd,/theatre\.onShiftOrAll\(a,"m14:configure"\)/);
 const page=web("surgery-and-theatre/TheatreCssd.tsx"),data=web("surgery-and-theatre/cssd-data.ts");
 for(const words of ["Sets to check again","Boîtes à revérifier","Stopped: biological test failed","Arrêté : test biologique échoué"])assert.ok(page.includes(words),words);
 assert.match(data,/m14_cssd_biological_test_failed:\[/);assert.match(web("surgery-and-theatre/CaseSterileSets.tsx"),/s\.checkAgain/);
 assert.match(read("apps/workforce-mobile/src/drawn/wire/ward/common.ts"),/m14_cssd_biological_test_failed: /);
});
test("a set to check again goes to no case, except in an emergency with a reason shown on the case; two people switch the rule off",()=>{
 const sql=read("services/operations-core/db/migration/V1991__m14_failed_biological_test_stops_the_steriliser.sql"),cssd=java("operations-core/src/main/java/org/medicuria/operations/M14CssdService.java");
 const guard=sql.slice(sql.indexOf("FUNCTION medicuria_operations.m14_cssd_set_guard()"));
 assert.equal(guard.split("RAISE EXCEPTION 'm14_cssd_set_to_check_again'").length-1,2,"at the reservation and at the issue");
 assert.equal(cssd.split("M14CssdRules.requireNotToCheckAgain(").length-1,2);assert.match(cssd,/CSSD_SET_ISSUED_IN_EMERGENCY/);
 assert.match(cssd,/if\(emergency==null\)requireRecorder\(a\);\s*else\{\s*a\.require\("m14:configure"\)/);assert.match(cssd,/if\(!toCheck\)requireRecorder\(a\)/);
 const page=web("surgery-and-theatre/TheatreCssd.tsx"),card=web("surgery-and-theatre/CaseSterileSets.tsx");
 assert.match(page,/mayAdd&&open\("issueEmergency"/);assert.match(card,/data-emergency-issue/);assert.match(card,/filter\(s=>!\(stops&&s\.checkAgain\)\)/);
 assert.match(java("operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java"),/Map\.entry\("cssd_failed_biological_test_stops_steriliser",1L\)/);
});
test("a ward handover names who was left out and keeps the nurse's words on the page",()=>{
 const page=web("nursing/NurseHandoverRound.tsx"),jdbc=java("clinical-core/src/main/java/org/medicuria/nursing/NursingHandoverJdbc.java");
 assert.match(java("clinical-core/src/main/java/org/medicuria/nursing/NursingHttpHandler.java"),/"leftOut",res\.leftOut\(\)/);
 for(const reason of ["NOT_IN_BED","HANDOVER_OPEN","NOT_INCLUDED"])assert.ok(jdbc.includes('"'+reason+'"'),reason);
 assert.match(page,/data-ho-left-out=""/);assert.match(page,/words:\[wrote\?\.situation,extra\.trim\(\)\]/);
 for(const k of ["leftTitle","leftSay","leftOpen","leftBed","leftOther","newcomer"])assert.equal(page.split(k+":\"").length-1,2,k+" in English and French");
});
test("a late reaction reaches the doctor, and a round not done does not end the others",()=>{
 assert.match(java("operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java"),/r\.reaction_open AND r\.status IN\('ADMINISTERED','COMPLETED'\)/);
 const tasks=java("clinical-core/src/main/java/org/medicuria/nursing/NursingTaskJdbc.java");
 assert.match(tasks.slice(tasks.indexOf("public Result notDone("),tasks.indexOf("public Result verify(")),/spawnNext\(c,a,command,t,taskId,shift,now\);/);
});
