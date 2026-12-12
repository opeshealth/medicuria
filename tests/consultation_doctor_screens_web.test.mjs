// Source-level guard for the doctor's screens of the first delivery (triage → doctor's queue → consultation). Not a browser or database test:
// the behaviour is run in Chromium by m03_consultation_missed_call.browser.mjs (queue) and m05_consultation_restore.browser.mjs (chart).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
const queue=read("components/triage/ConsultationQueue.tsx");
const chart=read("components/encounters/EncounterOverview.tsx");
const own=read("components/encounters/OwnConsultations.tsx");
const client=read("lib/consultation/queue-client.ts");

/** The keys of the English and French halves of an inline text table: `en:{…}` up to `fr:{…}` up to `} as const`. */
function languageKeys(source,from){
 const start=source.indexOf(from);assert.notEqual(start,-1,from);
 const table=source.slice(start,source.indexOf("} as const",start));
 const en=table.slice(table.indexOf("en:{"),table.indexOf("\n fr:{")),fr=table.slice(table.indexOf("\n fr:{"));
 const keys=half=>[...half.matchAll(/[{,\s]([A-Za-z_]\w*):"/g)].map(m=>m[1]).filter(k=>k!=="en"&&k!=="fr").sort();
 return {en:keys(en),fr:keys(fr)};
}

test("every string of the doctor's queue, the chart's finish and the list of own consultations exists in English and French",()=>{
 for(const [name,source,from] of [["queue",queue,"const TEXT={"],["finish",chart,"const finishText={"],["own consultations",own,"const text={"]]){
  const keys=languageKeys(source,from);
  assert.ok(keys.en.length>5,name);
  assert.deepEqual(keys.fr,keys.en,name);
 }
});

test("the queue words its actions in full: Start consultation and Resume consultation, never a short form",()=>{
 assert.match(queue,/start:"Start consultation"/);assert.match(queue,/start:"Commencer la consultation"/);
 assert.match(queue,/resume:"Resume consultation"/);assert.match(queue,/resume:"Reprendre la consultation"/);
 assert.doesNotMatch(queue,/t\.consult\b|consult:"/,"the short label is gone");
 assert.equal(queue.match(/\{t\.start\}<\/button>/g)?.length,2,"the start button shows its words while waiting (secondary) and once called (filled)");
 assert.doesNotMatch(queue,/title=\{t\.start\}/,"the words are on the button, not in a tooltip");
});

test("one filled action per row, chosen by the ticket's state and by who started the consultation",()=>{
 assert.match(queue,/main=rowAction\(e,me\)/);
 const filled=[...queue.matchAll(/\{main==="([a-z-]+)"&&<(?:button|Link)[^>]*className=\{styles\.primary\}/g)].map(m=>m[1]);
 assert.deepEqual(filled,["call","start","resume"]);
 assert.match(queue,/\{main==="with-other"&&e\.startedBy&&<WithColleague /,"a colleague's consultation is a plain state");
 assert.doesNotMatch(queue,/e\.state==="IN_CONSULTATION"&&</,"no action is offered on the state alone");
});

test("every queue action is one repeatable command, and a lost reply offers Try again with the kept command",()=>{
 assert.match(queue,/queueCommand\(entry,action,newIntentKey\(\),why\)/);
 assert.match(queue,/sameCommand\(last\.command,entry,action,why\)\?last\.command/);
 assert.match(queue,/sendQueueCommand\(command,body=>postQueueAction\(command\.entryId,body\)\)/);
 assert.match(queue,/function tryAgain\(\)\{const last=kept\.current;if\(last\)void send\(last\.entry,last\.command\);\}/);
 assert.doesNotMatch(queue+chart,/expectedRevision:/,"no screen builds a queue action by hand");
 assert.match(queue,/outcome\.kind==="stale"\?"changed"/);
 assert.match(queue,/await load\(\);sending\.current=false/,"the queue is read again after every answer");
});

test("after Start the chart opens on the visit the answer names, with the ticket; a missing visit keeps the earlier behaviour",()=>{
 assert.match(queue,/prepareChart\(entry,\{encounterId:outcome\.receipt\.encounterId\}\)/);
 assert.match(queue,/encounter:started\?\.encounterId\?\?entry\.encounterId\?\?""/);
 assert.match(queue,/\.\.\.\(inProgress\?\{ticketId:entry\.entryId\}:\{\}\)/);
});

test("the chart restores itself from the server, never from the address or browser storage",()=>{
 assert.match(client,/OWN_CONSULTATIONS_API=QUEUE_API\+"\?scope=mine-in-consultation"/);
 assert.match(own,/fetch\(OWN_CONSULTATIONS_API,/);
 assert.match(chart,/useOwnConsultations\(screen==="M05-S01"\)/);
 assert.match(chart,/if\(own\.own\?\.length===1\)openOwn\(own\.own\[0\]\)/,"exactly one consultation in progress opens directly");
 assert.match(chart,/<OwnConsultations phase=\{own\.phase\} own=\{own\.own\} lang=\{lang\} onResume=\{openOwn\} onRetry=\{own\.retry\}\/>/);
 assert.match(chart,/ticketForVisit\(own\.own,visit\.patient,visit\.encounter\)/,"Finish consultation follows the ticket of the open visit");
 for(const source of [chart,own,client,queue])for(const bad of ["localStorage","sessionStorage","useSearchParams","location.search","location.hash"])assert.ok(!source.includes(bad),bad);
 assert.match(own,/does not mean you have none/);assert.match(own,/Cela ne signifie pas que vous n’en avez aucune/);
});

test("the list of own consultations uses the platform list with one worded, iconed button per row",()=>{
 assert.match(own,/<table className="list-rows">/);
 assert.equal(own.match(/<button /g)?.length,1);
 assert.match(own,/className="button-open" aria-label=\{t\.resume\+": "\+name\}[^\n]*?><Stethoscope aria-hidden="true"\/>\{t\.resume\}<\/button>/);
});
