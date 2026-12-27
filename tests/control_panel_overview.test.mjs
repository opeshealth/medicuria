// The overview of the control panel (drawing 23) names real problems only, judges by the hospital's own limits and never says "all is well" about an unread answer.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
const source=readFileSync(new URL("../apps/web/components/facility-configuration/control-panel/Overview.tsx",import.meta.url),"utf8").replace(/\r\n/g,"\n");
// The rules are plain TypeScript between two marks of the page, so they run here without a browser.
const block=/\/\/ --- rules:[^\n]*\n([\s\S]*?)\/\/ --- end of rules ---/.exec(source)[1];
const {needs,limitsOf,slowest,latest,fullest}=await import("data:text/javascript,"+encodeURIComponent(stripTypeScriptTypes(block)+"\nexport {needs,limitsOf,slowest,latest,fullest};"));
const en=e=>e,fr=(_,f)=>f,names={part:x=>x,module:x=>x,day:x=>x.slice(0,10)};
const limits={disk_warn_free_pct:20,certificate_warn_days:30,saturation_warn_pct:80,saturation_crit_pct:95};
const health=(over={})=>({serverTime:"2026-12-26T10:00:00Z",host:{disks:[{name:"server",totalBytes:100,freeBytes:50}]},certificate:{expiresAt:"2027-12-26T10:00:00Z",daysLeft:365},
 services:[{name:"clinical",up:true,responseMs:12}],database:{reachable:true,connections:10,maxConnections:100},errors:{failedBackups:0,failedCopies:0},...over});
const well=(over={})=>({health:health(),schedule:{lastFullAt:"2026-12-26T01:14:00Z",due:false},goal:{overall:"OK",backup:{state:"FRESH"}},places:{destinations:[{enabled:true,connected:true,sameDiskAsArchive:false}]},
 standby:{configured:false,reachable:false},modules:{modules:[{id:"M02",on:true}]},limits,approvals:[],...over});
const keys=f=>needs(f,en,names).map(n=>n.key);

test("a healthy hospital has nothing to do, and an unread answer invents nothing",()=>{
 assert.deepEqual(keys(well()),[]);assert.deepEqual(keys({limits:{},approvals:[]}),[]);
});
test("each real problem is named once and opens its own section, the serious ones first",()=>{
 const f=well({health:health({services:[{name:"pharmacy",up:false,responseMs:null}],host:{disks:[{name:"backups",totalBytes:100,freeBytes:19.9}]},certificate:{expiresAt:"2027-01-05T10:00:00Z",daysLeft:10},errors:{failedBackups:1,failedCopies:0}}),
  schedule:{lastFullAt:"2026-12-20T01:00:00Z",due:true},goal:{overall:"ATTENTION",backup:{state:"STALE"}},places:{destinations:[]},modules:{modules:[{id:"M02",on:false}]},approvals:[{key:"1",says:"Lock waits."}]});
 const list=needs(f,en,names);
 assert.deepEqual(list.map(n=>n.key),["service-pharmacy","backup-failed","disk-backups","certificate","backup-late","place-none","module-M02","approval-1"]);
 assert.deepEqual(list.map(n=>n.section),["server","backups","server","server","backups","backups","modules","approvals"]);
 needs(f,fr,names).forEach((n,i)=>{if(n.kind!=="approval")assert.notEqual(n.text,list[i].text);});
});
test("low and near the end are the hospital's limits: without them nothing is judged",()=>{
 const low=health({host:{disks:[{name:"server",totalBytes:100,freeBytes:15}]},certificate:{expiresAt:"2027-01-15T10:00:00Z",daysLeft:20},database:{reachable:true,connections:85,maxConnections:100}});
 assert.deepEqual(keys(well({health:low})),["connections","disk-server","certificate"]);
 assert.deepEqual(keys(well({health:low,limits:{}})),[]);
 assert.deepEqual(keys(well({health:low,limits:{disk_warn_free_pct:10,certificate_warn_days:15,saturation_warn_pct:90}})),[]);
 assert.deepEqual(keys(well({limits:{},health:health({certificate:{expiresAt:"2026-12-25T10:00:00Z",daysLeft:-1}})})),["certificate"]);
 assert.deepEqual(limitsOf([{key:"disk_warn_free_pct",value:25},{key:"x",value:null}]),{disk_warn_free_pct:25});assert.deepEqual(limitsOf(undefined),{});
});
test("backups: never made, a lost place, a place on the same disk, a standby that is not ready",()=>{
 assert.deepEqual(keys(well({schedule:{lastFullAt:null,due:true}})),["backup-late"]);
 assert.deepEqual(keys(well({places:{destinations:[{enabled:true,connected:false,sameDiskAsArchive:false}]}})),["place-lost"]);
 assert.deepEqual(keys(well({places:{destinations:[{enabled:true,connected:true,sameDiskAsArchive:true}]}})),["place-none"]);
 assert.deepEqual(keys(well({standby:{configured:true,reachable:true,standbyReady:false}})),["standby"]);
});
test("many approvals are three lines and a count",()=>{
 const list=needs(well({approvals:[1,2,3,4,5].map(k=>({key:String(k),says:"W"+k}))}),en,names);
 assert.equal(list.length,4);assert.match(list[3].text,/: 2$/);
});
test("the bars: only services that answered, the slowest first and as the longest; the changes: the newest first",()=>{
 const bars=slowest([{name:"a",up:true,responseMs:10},{name:"b",up:false,responseMs:null},{name:"c",up:true,responseMs:200}]);
 assert.deepEqual(bars,[{name:"c",ms:200,width:100},{name:"a",ms:10,width:5}]);assert.equal(slowest([{name:"a",up:true,responseMs:0}])[0].width,4);
 assert.deepEqual(latest([{at:"2026-12-01T00:00:00Z"},{at:"no"},{at:"2026-12-03T00:00:00Z"}],5).map(x=>x.at.slice(8,10)),["03","01"]);
 assert.equal(fullest([{name:"a",totalBytes:null,freeBytes:null},{name:"b",totalBytes:100,freeBytes:40},{name:"c",totalBytes:1000,freeBytes:100}]).name,"c");assert.equal(fullest([]),null);
});
test("the page draws the eight figures, keeps the refusals apart and says nothing needs you only when all was read",()=>{
 assert.equal(source.match(/<Tile /g).length,8);
 for(const kind of ["loading","empty","denied","error","unavailable"])assert.match(source,new RegExp(`kind="${kind}"`));
 assert.match(source,/first\?[\s\S]{0,140}need\.length\+signedOut\.length\+offline\.length\+unread\.length\+refused\.length===0/);
});
test("a list of changes the job may not read is said calmly, never as a failure",()=>{
 assert.match(source,/logFailed=\[modules,signIn\]\.some\(l=>l\.phase==="failed"&&l\.failure\?\.kind!=="forbidden"\)/);
 assert.match(source,/logRefused\?<StateMessage kind="denied"/);
 const work=readFileSync(new URL("../apps/web/components/identity-and-access/admin-it/use-work.ts",import.meta.url),"utf8");
 assert.match(work,/if\(!r\.ok&&r\.status===403\)return \[\];/);
});
test("the module changes are read as the contract names them, and approvals already read are not read again",()=>{
 const contract=readFileSync(new URL("../contracts/openapi/medicuria-staff-signin-v1.yaml",import.meta.url),"utf8").replace(/\r\n/g,"\n");
 const change=/\n    ModuleSwitchChange:\n([\s\S]*?)(?=\n    \S)/.exec(contract)[1],used=/type ModuleChange=\{([^}]*)\}/.exec(source)[1].split(";").map(f=>f.split(":")[0]);
 for(const field of used)assert.match(change,new RegExp(`\\b${field}\\b`),field);
 assert.match(source,/modules\.data\?\.log/);assert.doesNotMatch(source,/occurred_at|actor_ref|switched_on/);
 assert.equal(source.match(/useApprovals\(/g).length,1);assert.match(source,/approvals\?<Board/);
});
