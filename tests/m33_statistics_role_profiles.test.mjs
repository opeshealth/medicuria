/** M33 v2: the three hospital statistics role profiles keep prepare, approve and submit on different people. Reads the SQL; no database. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseProfile} from "../apps/web/lib/identity-and-access/grant-admin-http.mjs";

const v1=readFileSync(new URL("../services/identity/db/hospital_role_profiles_v1.sql",import.meta.url),"utf8");
const v2=readFileSync(new URL("../services/identity/db/hospital_role_profiles_v2.sql",import.meta.url),"utf8");
const catalog=readFileSync(new URL("../deploy/synthetic/init/pilot-roles.catalog",import.meta.url),"utf8");

/** Rows of the VALUES list of install_standard_role_profiles: code, category, en, fr, audiences, permissions. */
const profiles=sql=>{
 const out={};
 const row=/\('([A-Z][A-Z0-9_]{2,47})','(CLINICAL|OPERATIONS|ADMINISTRATION)','((?:[^']|'')+)','((?:[^']|'')+)',\s*'([a-z,]+)',\s*'([^']+)'\)/g;
 for(const m of sql.matchAll(row))out[m[1]]={category:m[2],en:m[3].replaceAll("''","'"),fr:m[4].replaceAll("''","'"),audiences:m[5].split(","),permissions:m[6].split(",")};
 return out;
};
const before=profiles(v1),after=profiles(v2);
const STATS=["STATISTICIAN","STATISTICS_APPROVER","STATISTICS_SUBMITTER"];
const PREPARE=["m28:stat_prepare","m28:stat_manual_entry","m28:stat_correction"],APPROVE=["m28:stat_approve","m28:stat_manual_review"],SUBMIT=["m28:stat_submit"];
const has=(p,list)=>list.some(x=>p.permissions.includes(x));
const pilotPersona=name=>catalog.split(/\r?\n/).filter(l=>l.startsWith(name+"|")).flatMap(l=>l.split("|")[3].split(","));
// A persona minted from personas.catalog (module|key|label|audience|permissions) adds its own grants, such as the statistics submitter.
const minted=readFileSync(new URL("../deploy/synthetic/init/personas.catalog",import.meta.url),"utf8");
const persona=name=>[...pilotPersona(name),...minted.split(/\r?\n/).filter(l=>!l.startsWith("#")&&l.split("|")[1]===name&&l.split("|")[3]!=="existing").flatMap(l=>(l.split("|")[4]??"").split(","))];

test("v2 keeps every v1 profile exactly and adds the three statistics duties",()=>{
 assert.equal(Object.keys(before).length,10);
 for(const [code,p] of Object.entries(before))assert.deepEqual(after[code],p,code);
 assert.deepEqual(Object.keys(after).filter(c=>!before[c]),STATS);
 assert.ok(!/hospital_role_profiles_v1/.test(v2.split("\n").filter(l=>!l.startsWith("--")).join("\n").replace("apply hospital_role_profiles_v1.sql first","")),"v2 never rewrites v1");
});

test("prepare, approve and submit sit on three different profiles",()=>{
 const s=after.STATISTICIAN,a=after.STATISTICS_APPROVER,u=after.STATISTICS_SUBMITTER;
 assert.ok(has(s,PREPARE)&&!has(s,APPROVE)&&!has(s,SUBMIT),"the statistician prepares only");
 assert.ok(has(a,APPROVE)&&!has(a,PREPARE)&&!has(a,SUBMIT),"the approver approves only");
 assert.ok(has(u,SUBMIT)&&!has(u,PREPARE)&&!has(u,APPROVE),"the submitter submits only");
 for(const [code,p] of Object.entries(after))if(!STATS.includes(code))assert.ok(!p.permissions.some(x=>x.startsWith("m28:stat_")),code);
 assert.deepEqual(Object.entries(after).filter(([,p])=>p.permissions.includes("statistics:detail")).map(([c])=>c),["STATISTICIAN"],"patient records behind a figure: the statistician only");
 assert.match(v2,/ADD CONSTRAINT statistics_separation_of_duty CHECK/);
});

test("each statistics profile holds only what its pilot persona holds for that duty",()=>{
 const viewer=persona("analyticsviewer"),checker=persona("analyticschecker"),editor=persona("statsubmitter");
 for(const p of after.STATISTICIAN.permissions)assert.ok(viewer.includes(p),"statistician: "+p);
 for(const p of after.STATISTICS_APPROVER.permissions)assert.ok(checker.includes(p),"approver: "+p);
 for(const p of after.STATISTICS_SUBMITTER.permissions)assert.ok(editor.includes(p),"submitter: "+p);
 for(const p of ["m28:stat_read","m28:stat_prepare","m28:stat_manual_entry","m28:stat_correction","statistics:read","statistics:detail","programmes:statistics:read",
  "ops:statistics_read","pharmacy.statistics_read","m02:statistics_read","m16:statistics_read","m17:statistics_read"])assert.ok(after.STATISTICIAN.permissions.includes(p),p);
 for(const p of ["m28:stat_submit","m28:stat_reopen","m28:stat_template_manage"])assert.ok(after.STATISTICS_SUBMITTER.permissions.includes(p),p);
});

test("the work areas are in the widened database list and the web editor accepts the profiles as they are",()=>{
 const allowed=[...v2.match(/role_profiles_audiences_allowed CHECK\(array_length\(audiences,1\) BETWEEN 1 AND 16\s+AND audiences <@ ARRAY\[([^\]]+)\]/)[1].matchAll(/'([a-z]+)'/g)].map(m=>m[1]);
 for(const a of ["clinical","operations","pharmacy","nutrition","audit","integration","offline","reliability"])assert.ok(allowed.includes(a),"additive: "+a);
 for(const code of STATS){
  const p=after[code];
  for(const a of p.audiences)assert.ok(allowed.includes(a),code+" "+a);
  assert.ok(p.en!==p.fr);
  assert.doesNotThrow(()=>parseProfile({code,expectedVersion:0,category:p.category,nameEn:p.en,nameFr:p.fr,audiences:p.audiences,permissions:p.permissions,active:true}),code);
 }
 assert.throws(()=>parseProfile({code:"X_PROFILE",expectedVersion:0,category:"OPERATIONS",nameEn:"x",nameFr:"y",audiences:["nowhere"],permissions:["m28:stat_read"],active:true}));
});
