// The head of department also signs in to other services (own pages, phone). Their rights once ran into the name of the log right, the database refused
// the whole list of jobs, and no new staff could be added (rehearsal of 23 December 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..").replaceAll("\\","/");
const id="11111111-1111-4111-8111-111111111111";
const persona=(key,label,rights)=>[key,label,id,id,id,id,rights].join("|");

test("every right in the list of jobs is one plain name, also with a head of department who has several services",()=>{
 const dir=mkdtempSync(path.join(tmpdir(),"job-access-"));
 try{
  for(const d of ["issuer","clinical-core"])mkdirSync(path.join(dir,d));
  writeFileSync(path.join(dir,"issuer/personas.txt"),[
   persona("jobcashier","Cashier","operations=m19:read,m19:receive;clinical="),
   persona("jobcashier2","Cashier, department head","operations=m19:read,m19:receive,m19:void;clinical="),
   persona("departmenthead","Head of department","hr=staff:self_profile;audit=m34:activity_department;gateway=mobile:gateway"),
  ].join("\n")+"\n");
  writeFileSync(path.join(dir,"clinical-core/roster.txt"),`grant.1.actor=${id}\ngrant.1.capabilities=\n`);
  writeFileSync(path.join(dir,"jobs.catalog"),"jobcashier|JOB_CASHIER|OPERATIONS|Cashier|Caissier|0|\n");
  const sql=execFileSync("sh",[root+"/deploy/synthetic/init/job-access.sh",dir.replaceAll("\\","/"),dir.replaceAll("\\","/")+"/jobs.catalog"],{encoding:"utf8"});
  const rows=JSON.parse(sql.slice(sql.indexOf("$jobs$")+6,sql.lastIndexOf("$jobs$")));
  for(const r of rows)for(const p of r.permissions?r.permissions.split(","):[])assert.match(p,/^[a-z][a-z0-9_.:-]{1,95}$/,p);
  const log=rows.filter(r=>r.head&&r.audience==="audit");
  assert.deepEqual(log.map(r=>r.permissions),["m34:activity_department"],"a head of department reads the log of the department, once");
  assert.equal(rows.some(r=>r.audience==="gateway"||(r.head&&r.audience==="hr")),false,"the other services of that persona are not given with the job");
 }finally{rmSync(dir,{recursive:true,force:true});}
});
