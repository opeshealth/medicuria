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
const sheet=read("components/triage/ConsultationQueue.module.css");
const progress=read("lib/consultation/consultation-progress.mjs");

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
 // Drawing 2026-12-13: the row's main action is "Attend", which sends the queue's START, while waiting and once called; the rest is under "More".
 assert.match(queue,/attend:"Consult"/);assert.match(queue,/attend:"Consulter"/,"the drawing's French word (17 December: Consult)");
 assert.equal(queue.match(/onPress=\{event=>press\(event,e,"START"\)\}>\{t\.attend\}<\/RowButton>/g)?.length,2,"Attend shows its words while waiting and once called, and sends START");
 assert.match(queue,/START:"attend"/,"a sentence about START names the button's word");
 assert.match(queue,/data-more=\{more\?"":undefined\} aria-expanded=\{expanded\}/,"More is a disclosure button");
 for(const action of ["CALL","NO_ANSWER"])assert.match(queue,new RegExp('\\{setMenuFor\\(""\\);act\\(e,"'+action+'"\\);\\}'),action+" stays a row command, in the More menu");
 assert.doesNotMatch(queue,/title=\{t\.start\}/,"the words are on the button, not in a tooltip");
});

test("one filled action per row, chosen by the ticket's state and by who started the consultation",()=>{
 assert.match(queue,/main=e\.gone\?null:rowAction\(e,me\)/);
 // The row's main action is the platform's row button (button-open), as in every patient list; the second action is outlined.
 const filled=[...queue.matchAll(/\{main==="([a-z-]+)"&&<(?:RowButton|Link)[^>]*className=\{"button-open "\+q\.attend\}/g)].map(m=>m[1]);
 assert.deepEqual(filled,["call","start","resume"]);
 assert.match(queue,/\{main==="with-other"&&<span className=\{q\.sub\} data-with-colleague="">\{colleague\(e\.startedBy\)\}<\/span>\}/,"a colleague's consultation is a plain state");
 assert.doesNotMatch(queue,/e\.state==="IN_CONSULTATION"&&</,"no action is offered on the state alone");
});

test("every queue action is one repeatable command, and a lost reply offers Try again with the kept command",()=>{
 assert.match(queue,/queueCommand\(entry,action,newIntentKey\(\),why,pointId,seen\)/);
 assert.match(queue,/sameCommand\(last\.command,entry,action,why,pointId\)\?last\.command/);
 assert.match(queue,/sendQueueCommand\(command,body=>postQueueAction\(command\.entryId,body\)\)/);
 assert.match(queue,/function tryAgain\(\)\{const last=kept\.current;if\(last\)void send\(last\.entry,last\.command\);\}/);
 assert.doesNotMatch(queue+chart,/expectedRevision:/,"no screen builds a queue action by hand");
 assert.match(queue,/let fresh=await load\([^;]*\);[\s\S]{0,700}sending\.current=false/,"the queue is read again after every answer");
 assert.match(queue,/const why=refusalReason\(outcome,after,me\)/,"the sentence for an action that was not recorded follows the queue as read after the answer");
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
 assert.match(chart,/if\(own\.own\?\.length===1&&!own\.own\[0\]\.pausedReason\)openOwn\(own\.own\[0\]\)/,"exactly one consultation in progress opens directly, unless it is paused");
 // Owner, 13 Dec 2026 (2-doctor.html): with no patient open, the drawn Consultations page lists them, each with Continue.
 assert.match(chart,/\{listing&&<ConsultationsPage lang=\{lang\} own=\{own\.own\} ownMore=\{own\.more\} ownPhase=\{own\.phase\} onResume=\{continueOwn\} onRetryOwn=\{own\.retry\} queueHref=\{QUEUE_HOME\}\/>\}/);
 const page=read("components/encounters/ConsultationsPage.tsx");
 assert.match(page,/onClick=\{\(\)=>onResume\(e\)\}/);assert.match(page,/does not mean you have none/);assert.match(page,/Cela ne signifie pas que vous n’en avez aucune/);
 assert.match(chart,/ticketForVisit\(own\.own,visit\.patient,visit\.encounter\)/,"Finish consultation follows the ticket of the open visit");
 for(const source of [chart,own,client,queue])for(const bad of ["localStorage","sessionStorage","useSearchParams","location.search","location.hash"])assert.ok(!source.includes(bad),bad);
 assert.match(own,/does not mean you have none/);assert.match(own,/Cela ne signifie pas que vous n’en avez aucune/);
});

test("the list of own consultations uses the platform list with one worded, iconed button per row",()=>{
 assert.match(own,/<table className="list-rows">/);
 assert.equal(own.match(/<button /g)?.length,1);
 assert.match(own,/className="button-open" aria-label=\{t\.resume\+": "\+name\}[^\n]*?><Stethoscope aria-hidden="true"\/>\{t\.resume\}<\/button>/);
});

// Drawing 2026-12-13: no status column (a called, gone or colleague's patient is said under the waiting time), the acuity as the drawn pill,
// Attend with its word only and More as the three dots (its word kept for assistive technology).
test("the doctor's queue is the platform's patient list: plain name, drawn acuity pills, the state under the waiting time, the shared buttons",()=>{
 assert.match(queue,/<table className=\{"list-rows "\+q\.table\}>/);
 // The drawn later stages (tests sent, results) have their own State column; the queue of waiting patients has none.
 assert.equal(queue.match(/\{t\.colState\}/g).length,2,"a State column (its heading and its cell) in the later stages only");
 assert.match(queue,/e\.state==="CALLED"&&<small className=\{q\.sub\}><PhoneCall aria-hidden="true"\/>\{t\.CALLED\}<\/small>/,"a called patient is said under the waiting time");
 assert.match(queue,/<td data-label=\{t\.colPatient\} data-primary="">/);
 assert.doesNotMatch(queue,/patientLink|<Link[^>]*>\{patientLabel/,"the name is plain text, as in the other patient lists");
 assert.ok(queue.match(/className=\{q\.pill\} data-tone=/g).length>=3,"emergency, acuity and payment are the drawn pills");
 assert.doesNotMatch(queue,/TriageAssessmentWorkspace\.module\.css|q\.chip|iconBtn|styles\./,"no borrowed nurse-screen classes, no local chips");
 // Every row action: a shared button class and its words; the menu items also carry an icon. Drawn: Attend shows its word only, More is
 // the three dots with its word kept for assistive technology.
 const actions=[...queue.matchAll(/<RowButton className=(?:"([a-z-]+)"|\{"([a-z-]+) "\+q\.[a-z]+\})([^\n]*?)>(\{[^}]+\}|<span className="visually-hidden">\{t\.more\}<\/span>)<\/RowButton>/g)];
 assert.equal(actions.length,queue.match(/<RowButton /g).length);
 for(const m of actions)assert.ok(["button-open","button-secondary","button-quiet"].includes(m[1]??m[2]),m[0]);
 for(const m of actions.filter(m=>(m[1]??m[2])==="button-quiet"))assert.match(m[3],/icon=\{[A-Za-z]+\}/,"a menu item has its icon");
 assert.match(queue,/icon=\{EllipsisVertical\} more [^\n]*?><span className="visually-hidden">\{t\.more\}<\/span><\/RowButton>/,"More is the drawn three dots, named");
 assert.match(queue,/<RowButton className="button-quiet" icon=\{UserX\} remove [^\n]*?>\{t\.remove\}<\/RowButton>/,"Remove shows its word");
 assert.match(queue,/<button type="submit" className="button-danger"[^>]*><UserX aria-hidden="true"\/>\{t\.confirm\}<\/button>/,"confirming a removal is the danger button");
 assert.doesNotMatch(queue,/button-primary/,"the page's filled primary is not spent on a row");
 assert.doesNotMatch(queue,/<(?:td|tr|span|button|p|div)\b[^>]* title=/,"no fact is left to a tooltip");
 assert.match(queue,/<TabPanel idPrefix="consult-queue" tabKey=\{stage\} active /,"the stage tabs control a tab panel");
});

test("the queue's sheet wins over the list pattern, never cuts a word, and lays out by the room it has",()=>{
 // FINAL drawing (13 Dec 2026): the platform list as drawn (cells centred); words break rather than being cut; the row's buttons stay on one line.
 assert.match(sheet,/table\.table tbody td :is\(span,a,button,label\)\{overflow-wrap:break-word\}/,"a long word breaks, never cut");
 assert.match(sheet,/table\.table tbody td\[data-action\]\{white-space:nowrap\}/);
 assert.match(sheet,/\.zone\{[^}]*container-type:inline-size\}/);
 assert.match(sheet,/@media\(max-width:859px\)\{/,"below 860px the drawing stacks the patients as cards");assert.match(sheet,/@container \(max-width:37\.5rem\)/,"and so does a list narrower than 600px");
 assert.doesNotMatch(sheet,/min-width:1200px|text-overflow:ellipsis|overflow-wrap:(?:normal|anywhere)/);
 assert.doesNotMatch(sheet,/box-shadow|gradient/,"flat");
 // The only hover rules keep or remove the list pattern's row tint; a touch screen gets none.
 assert.match(sheet,/@media\(hover:none\),\(pointer:coarse\)\{table\.table tbody tr:not\(\.emergencyRow\):hover td\{background:var\(--surface\)\}\}/);
});

test("while the pointer or the focus is in the list a refresh moves no row, and Finish on a row asks the chart's question",()=>{
 assert.match(queue,/el\.matches\(":hover"\)\|\|el\.contains\(document\.activeElement\)/);
 assert.match(queue,/return held&&rows\.length\?holdQueueRows\(rows,fresh\.entries,belongs\):\{rows:fresh\.entries\.filter\(belongs\),change:null\}/);
 assert.match(queue,/\{change&&<button type="button" className="button-secondary" onClick=\{showChanges\}><RefreshCw aria-hidden="true"\/>\{t\.showChanges\}<\/button>\}/);
 assert.match(queue,/showChanges:"Show changes"/);assert.match(queue,/showChanges:"Afficher les changements"/);
 // Finish opens the shared question; only its confirmation sends COMPLETE.
 assert.match(queue,/pressed=\{busy===key\("COMPLETE"\)\} blocked=\{blocked\("COMPLETE"\)\} onPress=\{\(\)=>setFinishing\(e\)\}>\{t\.complete\}<\/RowButton>/);
 assert.match(queue,/<FinishConsultationDialog open=\{finishing!==null\} where="queue" /);
 assert.match(queue,/onConfirm=\{seen=>\{if\(finishing\)act\(finishing,"COMPLETE",undefined,undefined,seen\);\}\}/);
 assert.doesNotMatch(queue,/press\(event,e,"COMPLETE"\)/);
 assert.match(queue,/if\(event\.detail<=1\)act\(entry,action\)/,"the second click of a double-click is not a second action");
 assert.doesNotMatch(queue,/RETURN_TO_WAITING|"REQUEUE"/,"no action the contract does not have");
});

test("a row whose name is still loading says so, and commands wait until the row identifies the patient",()=>{
 assert.match(queue,/const identified=rowIdentified\(e,identity\?\.loading===true\)/);
 assert.match(queue,/blocked=\(action:QueueAction\)=>!identified\|\|/);
 for(const action of ["CALL","START","NO_ANSWER","COMPLETE","REMOVE"])assert.ok(queue.includes('blocked={blocked("'+action+'")}'),action);
 const pickers=read("components/shared-pickers/pickers.tsx");
 assert.match(pickers,/Loading name…/);assert.match(pickers,/Chargement du nom…/);
 assert.match(pickers,/settled/,"an identity already read is not read again");
});

test("an ended session, a lost permission and a colleague's start each have their own sentence; the queue never disappears silently",()=>{
 assert.match(queue,/setState\(previous=>status===401\?"login":previous==="ready"\|\|previous==="denied"\?"denied":"hidden"\)/);
 assert.match(queue,/\{state==="login"&&<StateMessage kind="login" [^>]*action=\{signIn\}\/>\}/);
 assert.match(queue,/\{state==="denied"&&<StateMessage kind="denied" message=\{t\.lostAccess\} action=\{retry\}\/>\}/);
 assert.match(queue,/href="\/login"/);
 for(const key of ["session","actSession","lostAccess","changed","taken","left","denied","refused","noReply"])
  assert.equal(queue.match(new RegExp("[ ,{]"+key+":\"","g"))?.length,2,key+" in both languages");
 assert.match(chart,/\{finish==="login"&&<StateMessage kind="login" message=\{t\.login\} action=\{signIn\}\/>\}/);
 assert.match(chart,/login:"Your session has ended\. Sign in again\."/);assert.match(queue,/session:"Your session has ended\. Sign in again\."/);
 assert.match(chart,/login:"Votre session a expiré\. Reconnectez-vous\."/);assert.match(queue,/session:"Votre session a expiré\. Reconnectez-vous\."/);
 assert.match(queue,/if\(mine!==reads\.current\)return read;/,"an older read that answers late never replaces a newer one");
});

test("actions are announced once, the pressed button says it is busy, and the focus follows the row",()=>{
 assert.match(queue,/<p ref=\{statusLine\} className=\{q\.status\} role="status" tabIndex=\{-1\}/);
 assert.match(queue,/aria-busy=\{pressed\|\|undefined\} aria-disabled=\{pressed\|\|undefined\}/);
 assert.match(queue,/focusAfterAction\(want\.before,want\.entryId,shown\.rows\)/);
 assert.match(queue,/aria-invalid=\{reasonMissing\|\|undefined\} aria-describedby=\{reasonMissing\?ids\+"-reason-error":undefined\}/);
 assert.match(queue,/if\(event\.key==="Escape"\)\{event\.preventDefault\(\);event\.stopPropagation\(\);closeRemove\(e\);\}/);
 assert.doesNotMatch(queue+chart,/setTimeout\(\(\)=>set(?:Notice|Said|Finish)/,"no clinical message is removed by a timer");
 assert.equal(queue.match(/useStaffDirectory\(\)/g)?.length,1,"the staff directory is read once for the queue, not once per row");
 assert.doesNotMatch(queue,/function WithColleague/);
 assert.match(queue,/lang==="fr"\?frenchRoleTitle\(position\):position/,"a stored English position is never shown inside French");
 assert.match(queue,/wait=queueWait\(e,at\)/,"the wait is the server's count; a patient being seen shows since when");
});

test("the chart's Finish is outlined, finishes in one press, and cannot hang or outlive its ticket",()=>{
 // Owner design 2026-12-12: Finish sits at the end of the patient page's one action row, outlined like the other actions.
 assert.match(chart,/finishAction=\{screen==="M05-S01"&&fromQueue\?<button type="button" className="cvw-secondary"[^\n]*?><CheckCheck aria-hidden="true"\/>\{f\.finish\}<\/button>/);
 // Owner, 24 Dec: the press on "Sign and finish" is the answer; no second question follows (one_press_doctor.test.mjs presses it).
 assert.doesNotMatch(chart,/<FinishConsultationDialog |<ConfirmDialog /);
 assert.match(chart,/fetch\(QUEUE_API,\{[^}]*\},signal:controller\.signal\}\)/,"the queue read before Finish has a time limit");
 assert.match(chart,/if\(gone\)\{setTicket\(null\);forgetOwn\(ticketId\);\}/);
 assert.match(chart,/truncated!==true/);
});

test("French follows the hospital's typography: a no-break space before : ; ? ! and inside « », and typographic apostrophes",()=>{
 const french=[queue.slice(queue.indexOf("\n fr:{"),queue.indexOf("} as const")),
  chart.slice(chart.indexOf("\n fr:{",chart.indexOf("const finishText={")),chart.indexOf("} as const",chart.indexOf("const finishText={"))),
  chart.slice(chart.indexOf("\n fr:{",chart.indexOf("const text={")),chart.indexOf("} as const",chart.indexOf("const text={"))),
  progress.slice(progress.indexOf(" fr:{",progress.indexOf("const FINISH=")))];
 for(const half of french){
  assert.ok(half.length>100);
  const strings=[...half.matchAll(/:"((?:[^"\\]|\\.)*)"/g)].map(m=>m[1]);
  assert.ok(strings.length>=3);
  for(const words of strings){
   assert.doesNotMatch(words,/(?<!\\u00a0)[;?!]/,words);
   assert.doesNotMatch(words,/(?<!\\u00a0): |(?<!\\u00a0):$/,words);
   assert.doesNotMatch(words,/«(?!\\u00a0)|(?<!\\u00a0)»/,words);
   assert.doesNotMatch(words,/'/,words);
  }
 }
});

// Drawing 2026-12-13: the doctor's Patient queue: the five drawn stage tabs (the three the queue does not send say "Not available yet"), a # column,
// MRN and reason for visit, four patients a page with the page numbers, and one read shared with the home.
test("the queue follows the drawing's Patient queue and hands its one read to the page around it",()=>{
 assert.match(queue,/type QueueStage="waiting"\|"in_consultation"\|"investigations"\|"results"\|"completed"/,"the five drawn stages");
 assert.match(queue,/const READ_STAGES:readonly QueueStage\[\]=\["waiting","in_consultation"\]/,"only two are filled by the queue API");
 assert.match(queue,/\{!readStage&&stageView&&<div data-stage=\{stage\} data-stage-phase=\{stageView\.phase\}>/,"the three later stages are read on their own");
 assert.match(queue,/stageView\.phase==="failed"&&<StateMessage kind="error" message=\{t\.stageFailed\}/,"a failed read says so, never an empty list");
 assert.match(queue,/stage==="waiting"\?e\.state==="WAITING"\|\|e\.state==="CALLED":stage==="in_consultation"&&e\.state==="IN_CONSULTATION"/);
 assert.match(queue,/<th scope="col" data-number=""><Dot className=\{q\.thIcon\} aria-hidden="true"\/>\{t\.colNumber\}<\/th>/,"the drawn header icons");assert.match(queue,/\{first\+i\+1\}/,"the number runs on across pages");
 assert.match(queue,/\{!onPage&&<th scope="col"><IdCard className=\{q\.thIcon\} aria-hidden="true"\/>\{t\.colRecord\}<\/th>\}<th scope="col"><MessageSquare className=\{q\.thIconBig\} aria-hidden="true"\/>\{t\.colReason\}<\/th>/,"the drawn MRN and reason columns on the home (clinical-core sends both since V508); the Patient queue page draws the MRN under the name");
 assert.match(queue,/\{e\.triagedAt&&<small className=\{q\.sub\}>\{t\.triaged\} \{moment\(e\.triagedAt\)\}<\/small>\}/);
 assert.match(queue,/const PAGE_SIZE=4;/,"four patients a page, as drawn");
 assert.match(queue,/const size=onPage\?8:PAGE_SIZE/,"the Patient queue page shows eight, as drawn");assert.match(queue,/pageRows=listed\.slice\(first,first\+size\)/);assert.match(queue,/data-queue-pager=""/);
 assert.match(queue,/told\.current\?\.\(\{state,entries:data\?\.entries\?\?\[\]/,"each read goes to onRead");
 assert.match(queue,/if\(reload!==reloadSeen\.current\)\{reloadSeen\.current=reload;void load\(\);\}/);
 assert.match(queue,/"\[data-remove\],\[data-more\]"/,"after a cancelled removal the focus returns to the row's More button");
 const home=read("components/dashboards/doctor/DoctorDashboard.tsx");
 assert.match(home,/<ConsultationQueue lang=\{lang\} onRead=\{onQueueRead\} reload=\{queueReload\} otherDay=\{Boolean\(day\)\}/,"one read, the day button in the queue's head (FINAL drawing)");
 assert.match(queue,/\{headerAction\}/);assert.match(queue,/\{otherDay&&<p className=\{q\.hint\} role="note" data-queue-other-day="">\{t\.otherDay\}<\/p>\}/,"another day: the queue says it shows the patients waiting now");
 assert.doesNotMatch(read("lib/dashboards/doctor.mjs"),/url:\(\)=>"\/api\/clinical\/triage\/consultation\/queue"/,"the home does not read the queue a second time");
});

test("the Patient queue page is the drawn Triage queue: its title and count, search, Attend, no stage tabs, no number column",()=>{
 assert.match(queue,/variant="home"\}/);
 assert.match(queue,/\{onPage\?<><ClipboardList aria-hidden="true"\/>\{t\.pageTitle\}/,"Triage queue (n waiting)");
 assert.match(queue,/\{!onPage&&<StageTabs /,"the page draws no stage tabs");
 assert.match(queue,/\{!onPage&&<th scope="col" data-number="">/,"the page draws no # column");
 assert.match(queue,/onPress=\{event=>press\(event,nextUp,"START"\)\}>\{t\.attend\}<\/RowButton>/,"the page's Attend is the queue's own START");
 for(const key of ["pageTitle","pageSearch","pageShowing","pageAttendNone"])assert.equal(queue.match(new RegExp("[,{]"+key+":","g"))?.length,2,key+" in English and French");
});

test("the queue as cards keeps no table-line edge or 1% button cell of the one list (768 to 859px, and a narrow list on a desktop)",()=>{
 const reset=".zone table.table.table.table.table.table.table tbody tr td{inline-size:auto;block-size:auto;border:0;border-radius:0}";
 assert.equal(sheet.split(reset).length-1,2,"once under 860px and once for a list narrower than 600px");
 for(const block of [/@media\(max-width:859px\)\{[\s\S]*?\n\}/,/@container \(max-width:37\.5rem\)\{[\s\S]*?\n\}/])assert.ok(sheet.match(block)?.[0].includes(reset),String(block));
});
