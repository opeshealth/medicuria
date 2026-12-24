// T1 and T8 (22 December): an alert card may say "Nothing urgent" only when every list behind it was read, and a slow list never hides the queue.
import test from "node:test";
import assert from "node:assert/strict";
import {alertVerdict,listState} from "../apps/web/lib/dashboards/alert-verdict.mjs";
import {attentionStates,mergeDepartment} from "../apps/web/lib/dashboards/triage.mjs";

const row=(n,stage="WAITING")=>({caseId:"33333333-3333-4333-8333-33333333330"+n,stage});

test("the all-clear needs every list; one failed or missing read takes it away",()=>{
 assert.equal(alertVerdict(["ok","ok"]),"clear");
 assert.equal(alertVerdict(["ok","loading"]),"loading");
 assert.equal(alertVerdict(["ok","loading","unread"]),"unread");
 assert.equal(alertVerdict([]),"unread","no list at all is not good news");
});
test("a list that is null is still being read, a word is a refusal or a failure, an array was read",()=>{
 assert.deepEqual([null,undefined,"off","denied",[]].map(listState),["loading","loading","unread","unread","ok"]);
});
test("emergency home: loading, failed and stale reads are never clear; a list outside the job is left out",()=>{
 const ok={phase:"empty",rows:[],more:false};
 const all={queue:ok,reassess:ok,holds:ok,handovers:ok};
 assert.equal(alertVerdict(attentionStates(all)),"clear");
 assert.equal(alertVerdict(attentionStates({})),"loading");
 assert.equal(alertVerdict(attentionStates({...all,holds:{phase:"unavailable"}})),"unread");
 assert.equal(alertVerdict(attentionStates({...all,queue:{...ok,failed:"unavailable"}})),"unread","last good rows after a failed refresh");
 assert.equal(alertVerdict(attentionStates({...all,handovers:{phase:"denied"}})),"clear");
});
test("the triage queue is shown as soon as it is read, marked as waiting for the later views",()=>{
 const first={phase:"ready",rows:[row(1)],more:false};
 const early=mergeDepartment(first,[undefined,undefined,undefined]);
 assert.equal(early.rows.length,1);assert.equal(early.waiting,true);assert.equal(early.more,true);
 const full=mergeDepartment(first,[{phase:"ready",rows:[row(1),row(2,"PRIORITIZED")],more:false},{phase:"empty",rows:[]},{phase:"empty",rows:[]}]);
 assert.deepEqual(full.rows.map(r=>r.caseId),[row(1).caseId,row(2).caseId]);assert.equal(full.waiting,undefined);assert.equal(full.more,false);
});
test("a later view that fails marks the list as incomplete; a failed queue stays failed",()=>{
 assert.equal(mergeDepartment({phase:"empty",rows:[],more:false},[{phase:"unavailable"}]).more,true);
 assert.equal(mergeDepartment({phase:"empty",rows:[],more:false},[{phase:"empty",rows:[]}]).phase,"empty");
 assert.deepEqual(mergeDepartment({phase:"unavailable"},[undefined]),{phase:"unavailable"});
});
