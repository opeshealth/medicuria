/** M33: break-glass / emergency access against a real disposable PostgreSQL database. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
if(process.env.MEDICURIA_POSTGRES_INTEGRATION!=="1")throw Error("Requires disposable PostgreSQL integration DB");
const env={...process.env,PGHOST:process.env.PGHOST||"127.0.0.1",PGPORT:process.env.PGPORT||"5432",
 PGUSER:process.env.PGUSER||"postgres",PGPASSWORD:process.env.PGPASSWORD||"test-only-never-use-production",
 PGDATABASE:process.env.PGDATABASE||"medicuria_oidc_test"};
const PSQL=process.env.PSQL_BIN||"psql";
const run=(sql,{fail=false}={})=>{
 const o=spawnSync(PSQL,["-X","-A","-t","-q","-v","ON_ERROR_STOP=1"],{input:sql,encoding:"utf8",env,timeout:30000});
 if(fail){assert.notEqual(o.status,0,"must fail: "+sql);return o.stderr;}
 assert.equal(o.status,0,(o.stderr||o.error?.message)+"\n"+sql);
 return o.stdout.split(String.fromCharCode(13)).join("").trim();
};
const last=s=>s.split("\n").pop();
const cell=randomUUID(),fac=randomUUID(),other=randomUUID();
const nurse=randomUUID(),nurse2=randomUUID(),reviewer=randomUUID(),stranger=randomUUID();
const scope=(c=cell,f=fac)=>`SET ROLE medicuria_identity_break_glass_runtime;SELECT set_config('medicuria.cell','${c}',false);SELECT set_config('medicuria.facility','${f}',false);`;
const owner=`SET ROLE medicuria_identity_bg_owner;SELECT set_config('medicuria.cell','${cell}',false);`;
const req=(g,actor=nurse,perms="ARRAY['patient.summary.read']",reason="'cardiac arrest, ward lead unreachable'",res="NULL")=>
 `SELECT medicuria_identity.request_break_glass('${g}','${cell}','${fac}','${actor}',${perms},${reason},${res});`;
const use=(u,g,actor=nurse,perm="patient.summary.read",res="NULL")=>
 `SELECT medicuria_identity.record_break_glass_use('${u}','${g}','${cell}','${fac}','${actor}','${perm}',${res},'corr-1');`;
const review=(g,who,dec,note="NULL")=>`SELECT medicuria_identity.review_break_glass('${g}','${cell}','${fac}','${who}','${dec}',${note});`;
const revoke=(g,who)=>`SELECT medicuria_identity.revoke_break_glass('${g}','${cell}','${fac}','${who}');`;
const eff=(a,t,p="patient.summary.read",res="NULL")=>last(run(scope()+`SELECT medicuria_identity.break_glass_effective('${cell}','${fac}','${a}','${p}',${t},${res});`));
const sql=readFileSync(new URL("../services/identity/db/break_glass_v1.sql",import.meta.url),"utf8");

test("setup: applied twice as non-superuser owner; forced RLS everywhere; nothing seeded",()=>{
 run(`DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_bg_owner') THEN
  CREATE ROLE medicuria_identity_bg_owner NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_break_glass_runtime') THEN
  CREATE ROLE medicuria_identity_break_glass_runtime NOLOGIN NOINHERIT NOBYPASSRLS; END IF; END $$;
  CREATE SCHEMA IF NOT EXISTS medicuria_identity; ALTER SCHEMA medicuria_identity OWNER TO medicuria_identity_bg_owner;`);
 run("SET ROLE medicuria_identity_bg_owner;\n"+sql);
 run("SET ROLE medicuria_identity_bg_owner;\n"+sql); // second application idempotent
 assert.equal(run(`SELECT count(*) FROM pg_class WHERE relnamespace='medicuria_identity'::regnamespace AND relname IN
  ('bg_authorities','bg_eligible_permissions','bg_review_shifts','break_glass_grants','break_glass_uses','break_glass_audit')
  AND relrowsecurity AND relforcerowsecurity`),"6");
 assert.equal(run(`SELECT count(*) FROM medicuria_identity.bg_authorities`),"0");
 run(owner+`INSERT INTO medicuria_identity.bg_eligible_permissions VALUES('${cell}','patient.summary.read'),('${cell}','patient.allergies.read');
 INSERT INTO medicuria_identity.bg_authorities VALUES
  ('${cell}','${fac}','${nurse}',true,false,true,now()+interval '1 day'),
  ('${cell}','${fac}','${nurse2}',true,false,true,now()+interval '1 day'),
  ('${cell}','${fac}','${reviewer}',false,true,true,now()+interval '1 day'),
  ('${cell}','${fac}','${stranger}',false,false,true,now()+interval '1 day');`);
});
test("runtime: no DML, nothing visible without scope, wrong scope denied",()=>{
 assert.match(run(scope()+`INSERT INTO medicuria_identity.break_glass_grants(grant_id,cell_id,facility_id,actor_id,permissions,reason,expires_at) VALUES(gen_random_uuid(),'${cell}','${fac}','${nurse}',ARRAY['x'],'r',now());`,{fail:true}),/permission denied/i);
 assert.equal(run("SET ROLE medicuria_identity_break_glass_runtime;SELECT count(*) FROM medicuria_identity.bg_authorities;"),"0");
 assert.match(run(`SET ROLE medicuria_identity_break_glass_runtime;${req(randomUUID())}`,{fail:true}),/SCOPE_DENIED/);
 assert.match(run(scope(other,fac)+req(randomUUID()),{fail:true}),/SCOPE_DENIED/);
 assert.equal(eff(nurse,"now()"),"f","no grant fail closed");
});
test("request: authority, mandatory reason, minimal eligible scope, idempotent, 30 minutes exactly",()=>{
 const g=randomUUID();
 assert.match(run(scope()+req(randomUUID(),stranger),{fail:true}),/AUTHORITY_DENIED:REQUEST/);
 assert.match(run(scope()+req(randomUUID(),randomUUID()),{fail:true}),/AUTHORITY_DENIED:REQUEST/,"unnamed actor");
 assert.match(run(scope()+req(randomUUID(),nurse,undefined,"'   '"),{fail:true}),/REASON_REQUIRED/);
 assert.match(run(scope()+req(randomUUID(),nurse,undefined,"NULL"),{fail:true}),/REASON_REQUIRED|null value/i);
 assert.match(run(scope()+req(randomUUID(),nurse,"ARRAY['ops.stock.write']"),{fail:true}),/PERMISSION_NOT_ELIGIBLE/);
 assert.match(run(scope()+req(randomUUID(),nurse,"ARRAY[]::text[]"),{fail:true}),/SCOPE_REQUIRED/);
 assert.match(run(scope()+req(randomUUID(),nurse,"ARRAY['patient.summary.read','patient.summary.read']"),{fail:true}),/DUPLICATE_PERMISSION/);
 const a=last(run(scope()+req(g)));
 assert.equal(last(run(scope()+req(g))),a,"identical replay returns same expiry");
 assert.match(run(scope()+req(g,nurse,"ARRAY['patient.allergies.read']"),{fail:true}),/IDEMPOTENCY_CONFLICT/);
 assert.equal(last(run(scope()+`SELECT (expires_at-granted_at)::text FROM medicuria_identity.break_glass_grants WHERE grant_id='${g}';`)),"00:30:00");
 assert.equal(run(scope()+`SELECT count(*) FROM medicuria_identity.break_glass_audit WHERE grant_id='${g}' AND kind='BG_REQUESTED';`).split("\n").pop(),"1","replay not double-audited");
 // cannot stack/extend while active
 assert.match(run(scope()+req(randomUUID()),{fail:true}),/ACTIVE_GRANT_EXISTS/);
 g1=g;
});
let g1;
test("effective: exact 30-minute boundary, scope, resource, fail closed; cannot be extended",()=>{
 const at=m=>`(SELECT granted_at+interval '${m}' FROM medicuria_identity.break_glass_grants WHERE grant_id='${g1}')`;
 const e=(t,p,res)=>eff(nurse,t,p,res);
 assert.equal(e("now()"),"t");
 assert.equal(e(at("29 minutes 59.999 seconds")),"t");
 assert.equal(e(at("30 minutes")),"f","expires at exactly 30 minutes");
 assert.equal(e(at("-1 millisecond")),"f","before grant");
 assert.equal(e("now()","patient.allergies.read"),"f","outside granted scope");
 assert.equal(eff(nurse2,"now()"),"f","other actor");
 assert.match(run(owner+`UPDATE medicuria_identity.break_glass_grants SET expires_at=expires_at+interval '1 hour' WHERE grant_id='${g1}';`,{fail:true}),/GRANT_IMMUTABLE|check constraint/i);
 assert.match(run(owner+`UPDATE medicuria_identity.break_glass_grants SET permissions=ARRAY['patient.allergies.read'] WHERE grant_id='${g1}';`,{fail:true}),/GRANT_IMMUTABLE/);
 assert.match(run(owner+`DELETE FROM medicuria_identity.break_glass_grants;`,{fail:true}),/deletion forbidden/);
 // resource-bound grant
 const gr=randomUUID(),res="'res-opaque-1'";
 run(scope()+req(gr,nurse2,undefined,undefined,res));
 assert.equal(eff(nurse2,"now()","patient.summary.read",res),"t");
 assert.equal(eff(nurse2,"now()","patient.summary.read","'res-other'"),"f");
 assert.equal(eff(nurse2,"now()","patient.summary.read"),"f","resource required when bound");
 g2=gr;
});
let g2;
test("every use audited (allowed and denied), idempotent, expired/revoked/foreign denied",()=>{
 const u1=randomUUID(),u2=randomUUID(),u3=randomUUID();
 assert.equal(last(run(scope()+use(u1,g1))),"t");
 assert.equal(last(run(scope()+use(u1,g1))),"t","idempotent replay");
 assert.match(run(scope()+use(u1,g1,nurse,"patient.allergies.read"),{fail:true}),/IDEMPOTENCY_CONFLICT/);
 assert.equal(last(run(scope()+use(u2,g1,nurse,"patient.allergies.read"))),"f","outside scope denied but recorded");
 assert.equal(last(run(scope()+use(u3,g1,nurse2))),"f","other actor cannot use someone else's grant");
 const k=run(scope()+`SELECT kind||':'||count(*) FROM medicuria_identity.break_glass_audit WHERE grant_id='${g1}' GROUP BY kind ORDER BY kind COLLATE "C";`).split("\n").slice(2);
 assert.deepEqual(k,["BG_REQUESTED:1","BG_USED:1","BG_USE_DENIED:2"]);
 assert.equal(run(scope()+`SELECT count(*) FROM medicuria_identity.break_glass_uses WHERE grant_id='${g1}';`).split("\n").pop(),"3");
 assert.match(run(owner+`UPDATE medicuria_identity.break_glass_uses SET outcome='ALLOWED';`,{fail:true}),/append-only/);
});
test("revocation: actor or reviewer only, immediate, idempotent; new grant after end is separate",()=>{
 assert.match(run(scope()+revoke(g2,stranger),{fail:true}),/AUTHORITY_DENIED:REVIEW/);
 run(scope()+revoke(g2,reviewer)+revoke(g2,reviewer));
 assert.equal(eff(nurse2,"now()","patient.summary.read","'res-opaque-1'"),"f");
 assert.equal(last(run(scope()+use(randomUUID(),g2,nurse2,"patient.summary.read","'res-opaque-1'"))),"f");
 assert.equal(run(scope()+`SELECT count(*) FROM medicuria_identity.break_glass_audit WHERE grant_id='${g2}' AND kind='BG_REVOKED';`).split("\n").pop(),"1");
 g3=randomUUID(); // a fresh, separately-requested, separately-audited grant (not an extension)
 run(scope()+req(g3,nurse2));
 assert.equal(eff(nurse2,"now()"),"t");
});
let g3;
test("review: different actor, authority, only after the grant ends, PENDING -> ACCEPTED|ESCALATED final",()=>{
 assert.match(run(scope()+review(g1,reviewer,"ACCEPTED"),{fail:true}),/GRANT_STILL_ACTIVE/);
 run(scope()+revoke(g1,nurse)); // actor may end own grant
 assert.match(run(scope()+review(g1,nurse,"ACCEPTED"),{fail:true}),/AUTHORITY_DENIED:REVIEW|SELF_REVIEW/);
 assert.match(run(scope()+review(g1,stranger,"ACCEPTED"),{fail:true}),/AUTHORITY_DENIED:REVIEW/);
 assert.match(run(scope()+review(g1,reviewer,"MAYBE"),{fail:true}),/INVALID_DECISION/);
 assert.match(run(scope()+review(g1,reviewer,"ESCALATED"),{fail:true}),/ESCALATION_NOTE_REQUIRED/);
 // actor who also holds review authority still cannot review own grant
 run(owner+`UPDATE medicuria_identity.bg_authorities SET can_review=true WHERE actor_id='${nurse}';`);
 assert.match(run(scope()+review(g1,nurse,"ACCEPTED"),{fail:true}),/SELF_REVIEW_FORBIDDEN/);
 assert.equal(last(run(scope()+review(g1,reviewer,"ESCALATED","'unexplained scope'"))),"ESCALATED");
 assert.equal(last(run(scope()+review(g1,reviewer,"ESCALATED","'unexplained scope'"))),"ESCALATED","idempotent");
 assert.match(run(scope()+review(g1,reviewer,"ACCEPTED"),{fail:true}),/INVALID_TRANSITION/);
 assert.match(run(owner+`UPDATE medicuria_identity.break_glass_grants SET review_status='ACCEPTED' WHERE grant_id='${g1}';`,{fail:true}),/REVIEW_FINAL/);
 run(scope()+revoke(g2,reviewer));
 assert.equal(last(run(scope()+review(g2,reviewer,"ACCEPTED"))),"ACCEPTED");
 const kinds=run(scope()+`SELECT kind FROM medicuria_identity.break_glass_audit WHERE kind LIKE 'BG_REVIEW%' ORDER BY seq;`).split("\n").slice(2);
 assert.deepEqual(kinds,["BG_REVIEW_ESCALATED","BG_REVIEW_ACCEPTED"]);
});
test("overdue view: next staffed shift deadline; no configured shift is flagged; reviewed never flagged",()=>{
 const g=randomUUID(),n3=randomUUID();
 run(owner+`INSERT INTO medicuria_identity.bg_authorities VALUES('${cell}','${fac}','${n3}',true,false,true,now()+interval '1 day');`);
 run(scope()+`SELECT medicuria_identity.request_break_glass('${g}','${cell}','${fac}','${n3}',ARRAY['patient.summary.read'],'why',NULL);`+revoke(g,reviewer));
 const row=()=>last(run(scope()+`SELECT overdue::text||','||no_review_shift_configured::text||','||currently_active::text FROM medicuria_identity.break_glass_review_queue WHERE grant_id='${g}';`));
 assert.equal(row(),"true,true,false","ended, no staffed shift configured -> flagged");
 // future staffed shift: not overdue yet; unstaffed shift ignored
 run(owner+`INSERT INTO medicuria_identity.bg_review_shifts VALUES('${cell}','${fac}',gen_random_uuid(),now()+interval '1 hour',now()+interval '9 hours',true),
  ('${cell}','${fac}',gen_random_uuid(),now()+interval '1 second',now()+interval '2 seconds',false);`);
 assert.equal(row(),"false,false,false");
 assert.equal(run(scope()+`SELECT count(*) FROM medicuria_identity.break_glass_review_overdue WHERE grant_id='${g}';`).split("\n").pop(),"0");
 // a staffed shift that began after the grant and has already ended -> overdue
 const g4=randomUUID(),n4=randomUUID();
 run(owner+`INSERT INTO medicuria_identity.bg_authorities VALUES('${cell}','${fac}','${n4}',true,false,true,now()+interval '1 day');`);
 run(scope()+`SELECT medicuria_identity.request_break_glass('${g4}','${cell}','${fac}','${n4}',ARRAY['patient.summary.read'],'why',NULL);`+revoke(g4,reviewer));
 run(owner+`INSERT INTO medicuria_identity.bg_review_shifts SELECT '${cell}','${fac}',gen_random_uuid(),granted_at+interval '1 millisecond',granted_at+interval '2 milliseconds',true FROM medicuria_identity.break_glass_grants WHERE grant_id='${g4}';`);
 run("SELECT pg_sleep(0.1);");
 // the earliest staffed shift after g4 is the new one (starts earlier than the +1h shift)
 assert.equal(run(scope()+`SELECT count(*) FROM medicuria_identity.break_glass_review_overdue WHERE grant_id='${g4}';`).split("\n").pop(),"1");
 run(scope()+review(g4,reviewer,"ACCEPTED"));
 assert.equal(run(scope()+`SELECT count(*) FROM medicuria_identity.break_glass_review_overdue WHERE grant_id='${g4}';`).split("\n").pop(),"0","reviewed no longer flagged");
});
test("cell isolation: other cell sees no grants, uses, audit, queue and cannot review",()=>{
 for(const t of["break_glass_grants","break_glass_uses","break_glass_audit","break_glass_review_queue","bg_authorities"])
  assert.equal(last(run(scope(other,fac)+`SELECT count(*) FROM medicuria_identity.${t};`)),"0",t);
 assert.match(run(scope(other,fac)+`SELECT medicuria_identity.review_break_glass('${g1}','${other}','${fac}','${reviewer}','ACCEPTED',NULL);`,{fail:true}),/AUTHORITY_DENIED|GRANT_NOT_FOUND/);
 assert.equal(last(run(scope(other,fac)+`SELECT medicuria_identity.break_glass_effective('${cell}','${fac}','${nurse2}','patient.summary.read',now(),NULL);`)),"f");
 assert.match(run(scope(cell,other)+req(randomUUID(),nurse),{fail:true}),/SCOPE_DENIED/,"facility scope enforced");
});
test("audit chain: contiguous, hash-linked, append-only",()=>{
 const rows=run(scope()+`SELECT seq||','||prev_hash||','||entry_hash FROM medicuria_identity.break_glass_audit ORDER BY seq;`).split("\n").filter(l=>l.includes(","));
 assert.ok(rows.length>=12);
 let prev="0".repeat(64);
 rows.forEach((l,i)=>{const [s,p,h]=l.split(",");assert.equal(Number(s),i+1);assert.equal(p,prev);assert.match(h,/^[0-9a-f]{64}$/);prev=h;});
 assert.match(run(owner+`UPDATE medicuria_identity.break_glass_audit SET kind='BG_USED';`,{fail:true}),/append-only/);
 assert.match(run(owner+`DELETE FROM medicuria_identity.break_glass_audit;`,{fail:true}),/append-only/);
 assert.match(run(scope()+"UPDATE medicuria_identity.break_glass_audit SET kind='BG_USED';",{fail:true}),/permission denied/i);
});
