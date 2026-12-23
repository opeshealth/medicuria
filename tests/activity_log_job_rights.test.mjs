// init/job-access.sh: whoever is ticked as head of department reads the log of that department, whatever the job, unless the job already reads the log.
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
test("the head rows of the installed jobs",()=>{
 const at=p=>fileURLToPath(new URL(p,import.meta.url)).replaceAll("\\","/");
 const o=spawnSync("sh",[at("../deploy/synthetic/init/job-access.sh"),at("fixtures/job-access"),at("fixtures/job-access/jobs.catalog")],{encoding:"utf8"});
 assert.equal(o.status,0,o.stderr);
 const jobs=JSON.parse(o.stdout.slice(o.stdout.indexOf("$jobs$")+6,o.stdout.lastIndexOf("$jobs$")));
 const rows=(code,head)=>jobs.filter(j=>j.code===code&&j.head===head).map(j=>j.audience.split("-").pop()+"="+j.permissions).sort();
 assert.deepEqual(rows("JOB_STORE",true),["audit=m34:activity_department","operations=m22:approve"]);
 assert.deepEqual(rows("JOB_STORE",false),["operations=m22:read"]);assert.deepEqual(rows("JOB_IT",true),[]);
 // The confidential rights are made known to the hospital, and no job receives them.
 const after=o.stdout.slice(o.stdout.lastIndexOf("$jobs$"));
 for(const p of ["programmes:followup:read","programmes:followup:command","m17:restricted_specialty"]){assert.ok(after.includes("'"+p+"'"),p);assert.ok(!jobs.some(j=>j.permissions.includes(p)),p);}
});
