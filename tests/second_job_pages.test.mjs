// A person with two jobs finds the pages of both under "All my pages", also when the menu of the first job has no such entry.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {holdsSecondJob} from "../apps/web/lib/app-shell/second-job.mjs";
import {dashboardProfile} from "../apps/web/lib/app-shell/role-nav.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const json=p=>JSON.parse(read(p));
const jobs={};
(function walk(o,key){if(!o||typeof o!=="object")return;if(Array.isArray(o.rights)){jobs[key]=o.rights;return;}for(const [k,v] of Object.entries(o))walk(v,k);})(json("apps/workforce-mobile/src/medicuria/jobRights.generated.json"),"");
const nav=json("apps/web/lib/app-shell/role-nav.json"),personas=json("apps/web/lib/app-shell/job-nav.json").personas;
/** The drawn menu of a job as the shell finds it: the job's own, else the one of the menu it is like. */
const menuOf=job=>{const own=personas[job],key=dashboardProfile(own);let d=nav.drawn[own]??nav.drawn[key];if(typeof d==="string")d=nav.drawn[d.slice(1)];return {key,without:!!d&&(d.total===true||d.allAreas===false)};};
const named=Object.keys(jobs).filter(k=>/^job/.test(k)&&personas[k]);
const without=named.filter(k=>menuOf(k).without);

test("the menus without All my pages are those of the doctor, the reception, the pharmacist and the laboratory",()=>{
 assert.deepEqual([...new Set(without.map(k=>menuOf(k).key))].sort(),["R01","R08","R11","R15"]);
});
test("one job alone keeps its menu as drawn",()=>{
 for(const job of without)assert.equal(holdsSecondJob(menuOf(job).key,jobs[job]),false,job);
});
test("every second job is noticed",()=>{
 let pairs=0;
 for(const first of without)for(const second of named){
  if(menuOf(second).key===menuOf(first).key)continue;   // the same menu already shows the same pages
  assert.equal(holdsSecondJob(menuOf(first).key,[...jobs[first],...jobs[second]]),true,first+" + "+second);pairs++;
 }
 assert.ok(pairs>400,"pairs tried: "+pairs);
});
test("nothing read, or another menu, changes nothing",()=>{
 assert.equal(holdsSecondJob("R01",null),false);assert.equal(holdsSecondJob(null,["m23:read"]),false);assert.equal(holdsSecondJob("R06",["m23:read"]),false);
});
test("the shell offers the entry, and opens the page chosen there instead of the first job's drawn page",()=>{
 const shell=read("apps/web/components/app-shell/AppShell.tsx"),state=read("apps/web/lib/app-shell/load-shell-state.ts");
 assert.match(state,/severalJobs:signedIn&&holdsSecondJob\(dashboardProfile\(roleProfile\),/);
 assert.match(shell,/const canListAreas=\(!drawn\?\.total&&drawn\?\.allAreas!==false\|\|state\.severalJobs===true\)&&/);
 assert.match(shell,/const drawnReplacement=shell==="workforce"&&!state\.severalJobs&&/);
});
