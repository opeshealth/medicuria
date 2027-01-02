// Backups in the control panel: the figures say only what the platform knows, and a request that got no answer is never counted as started or refused.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {isAllowed} from "../apps/web/lib/reliability/proxy-policy.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const page=read("apps/web/components/facility-configuration/control-panel/Backups.tsx");
const pure=page.slice(page.indexOf("/* pure:start"),page.indexOf("/* pure:end"));
const {newestOfEach,holding,askForAll,openRuns}=await import("data:text/javascript,"+encodeURIComponent(stripTypeScriptTypes(pure)));
const row=(t,finishedAt,status="VERIFIED")=>({databaseRef:"target/"+t,finishedAt,status});
const place=(o={})=>({kind:"NETWORK_SHARE",connected:true,sameDiskAsArchive:false,backupsHeld:3,...o});
const no=(kind,code="x")=>({ok:false,kind,code,status:0,details:[]});

test("the last backup is complete only when the newest one of every part passed its check",()=>{
 const night="2026-12-26T01:00:00Z",before="2026-12-25T01:00:00Z",old="2026-12-20T01:00:00Z";
 assert.deepEqual(newestOfEach([row("a",night),row("b",night)],["a","b"],24),{checked:2,failed:0,unchecked:0,missing:0});
 assert.deepEqual(newestOfEach([row("a",before),row("a",night,"VERIFICATION_FAILED"),row("b",night,"RECORDED")],["a","b"],24),{checked:0,failed:1,unchecked:1,missing:0});
 assert.deepEqual(newestOfEach([row("a",night),row("b",old)],["a","b","c"],24),{checked:1,failed:0,unchecked:0,missing:2});
 assert.equal(newestOfEach([],["a"],24).missing,1);
});
test("a place counts only when it is reached and holds a backup; a disk of this server is not away from it",()=>{
 const archive={connected:true,backupsHeld:5};
 assert.deepEqual(holding({archive,destinations:[place(),place({connected:false}),place({backupsHeld:0}),place({kind:"LOCAL_DISK"})]}),{count:3,away:1});
 assert.deepEqual(holding({archive:{connected:false,backupsHeld:5},destinations:[]}),{count:0,away:0});
});
test("no answer goes on, one already running is no error, and both are told apart from a refusal",async()=>{
 const answers={a:{ok:true},b:no("unavailable"),c:no("conflict","backup_target_unknown"),d:no("conflict","backup_already_running"),e:{ok:true}};
 const r=await askForAll(["a","b","c","d","e"],async t=>answers[t]);
 assert.equal(r.asked,2);assert.equal(r.unanswered,1);assert.equal(r.already,1);assert.deepEqual(r.refused,["c"]);assert.equal(r.stopped,null);
});
test("asking stops at once when every next backup would be refused as well",async()=>{
 for(const f of [no("forbidden"),no("unauthorized"),no("offline"),no("unavailable","backup_key_unavailable")]){
  let sent=0;const r=await askForAll(["a","b"],async()=>{sent++;return f;});
  assert.equal(sent,1);assert.equal(r.stopped,f);assert.equal(r.asked,0);
 }
});
test("a failed run is shown until a later good backup of the same part, and only running ones count as running",()=>{
 const run=(target,status,finishedAt=null)=>({id:target,target,status,requestedAt:"2026-12-26T09:00:00Z",finishedAt});
 const list=[run("a","WAITING"),run("b","RUNNING"),run("c","DONE","2026-12-26T09:05:00Z"),run("d","FAILED","2026-12-26T09:05:00Z"),run("e","FAILED","2026-12-26T09:05:00Z")];
 const {working,failed}=openRuns(list,[row("e","2026-12-26T10:00:00Z"),row("d","2026-12-26T01:00:00Z"),row("d","2026-12-26T10:00:00Z","VERIFICATION_FAILED")]);
 assert.deepEqual(working.map(r=>r.target),["a","b"]);assert.deepEqual(failed.map(r=>r.target),["d"]);
});
test("a backup by hand runs on the server, and one run can be read but the runs are not a list of their own",()=>{
 assert.match(page,/"POST","backup-runs",\{body:\{target:t,keyRef,background:true\}\}/);
 assert.ok(isAllowed("GET","backup-runs/0f6b2c3e-1a2b-4c3d-8e4f-5a6b7c8d9e01"));assert.ok(!isAllowed("GET","backup-runs/x"));
 const java=read("services/reliability-core/src/main/java/org/medicuria/reliability/LogicalBackupService.java");
 assert.match(java,/"runs",BackupRuns\.newest\(db\)/);
});
test("the older page uses the same runs and the same words, and also asks why a place is switched off",()=>{
 const old=read("apps/web/components/reliability/BackupRuns.tsx"),places=read("apps/web/components/reliability/Destinations.tsx");
 assert.equal((old.match(/"backup-runs"/g)??[]).length,1);assert.match(old,/\{target:tg,keyRef,background:true\}/);
 assert.match(old,/<HandRuns /);assert.match(old,/startedLines\(/);
 assert.match(places,/\{enabled:false,reason:why\}/);assert.doesNotMatch(places,/\{enabled:false\}/);
});
test("the administrator's list starts backups in the background, says started and shows their state",()=>{
 const binding=read("apps/web/lib/identity-and-access/admin-it/bindings/reliability.ts"),list=read("apps/web/components/identity-and-access/admin-it/Register.tsx");
 assert.match(binding,/\{target,keyRef,background:true\}/);assert.match(binding,/text:"started"/);
 assert.match(list,/r\.text==="started"/);assert.match(list,/page==="backups"&&<LiveHandRuns /);
});
test("switching a place off asks for a reason of five letters and sends it",()=>{
 assert.match(page,/min=\{5\} danger/);assert.match(page,/why\?\{enabled,reason:why\}/);
});
test("every address of the page passes the proxy, and the page never restores",()=>{
 for(const p of ["backup-schedule","facility-settings","backups","backup-destinations"]){assert.ok(isAllowed("GET",p),p);assert.ok(page.includes(`"GET","${p}"`),p);}
 for(const p of ["backup-runs","backup-copies","backup-destinations/host-disk/choice"])assert.ok(isAllowed("POST",p),p);
 assert.doesNotMatch(page,/restore-requests|execution/);assert.match(page,/screenPath\("M40-S03"\)/);
});
test("the key is the one of the schedule and is never typed",()=>{
 assert.match(page,/backUp\(s\.targets,s\.keyRef\)/);assert.doesNotMatch(page,/<input/);
});
test("the backup settings shown are all registered, and none of the backup settings is left out",()=>{
 const all=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")).map(s=>s.key);
 const keys=JSON.parse(page.match(/const KEYS=(\[[^\]]*\])/)[1]);
 for(const k of keys)assert.ok(all.includes(k),k);
 for(const k of all.filter(k=>/backup/i.test(k)))assert.ok(keys.includes(k),k);
});
test("the server's own nightly backup is shown as it is known, and unknown stays unknown",()=>{
 const java=read("services/reliability-core/src/main/java/org/medicuria/reliability/BackupDestinations.java");
 for(const word of ["UNKNOWN","NONE","FOUND"])assert.ok(java.includes(`"${word}"`)&&page.includes(`"${word}"`),word);
 for(const word of ["OK","FAILED","NONE","NOT_WANTED"])assert.ok(page.includes(`copy==="${word}"`),word);
 assert.match(page,/Not known: the platform cannot read its folder/);assert.match(page,/Outside copy: not known/);
 // A failed night is shown at once, also while an earlier good one is still recent, and a backup nobody can see is not called unwatched.
 assert.ok(java.includes('"lastResult"')&&page.includes('n.lastResult==="FAILED"'));assert.match(page,/La dernière a échoué/);assert.match(page,/A notice is sent each day until the platform can see it/);
});
