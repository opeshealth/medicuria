// What a stand-in may receive is a list in services/identity/db/director_stand_in_v1.sql. This test holds it against the director's own job, so that a
// right added to the director later is either put under a decision or named here as staying with the director. Needs no database.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const sql=read("services/identity/db/director_stand_in_v1.sql"),body=name=>{const at=sql.indexOf("FUNCTION medicuria_identity."+name+"(");return sql.slice(at,sql.indexOf("$$;",at));};
const decisions=[...body("director_decisions").matchAll(/\(\d+,'([A-Z_]+)'/g)].map(m=>m[1]);
const mapped=Object.fromEntries([...body("director_decision_rights").matchAll(/\('([A-Z_]+)',ARRAY\[([^\]]*)\]/g)].map(m=>[m[1],[...m[2].matchAll(/'([^']+)'/g)].map(x=>x[1])]));
/** The rights of the director's job: what its member accounts hold together in the lists an installation reads, without the ones taken back later. */
const lines=p=>read("deploy/synthetic/init/"+p).split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));
const director=(()=>{
 const members=new Set(lines("job-accounts.catalog").find(([key])=>key==="jobhospitaldirector")[2].split(";")[0].split(",")),out=new Set(),seed=read("deploy/synthetic/init/secrets.sh");
 const give=(key,list)=>{if(members.has(key))for(const p of list)if(p)out.add(p);};
 for(const [,key,audiences] of seed.matchAll(/^([a-z0-9]+)\|[^|\n]*\|[^|\n]*\|\$TENANT\|\$FACILITY\|\$CELL\|(.*)$/gm))give(key,audiences.split(";").flatMap(x=>(x.split("=")[1]??"").split(",")));
 for(const [,key,,audience,list] of lines("personas.catalog"))if(audience!=="existing")give(key,(list??"").split(","));
 for(const [key,,,list] of lines("pilot-roles.catalog"))give(key,list.split(","));
 return out;
})();

test("every decision has its rights, and every one of them is a right of the director",()=>{
 assert.equal(decisions.length,20);assert.ok(director.size>50);
 // staff changes and leave are marks for Human Resources, which no job has
 assert.deepEqual(Object.keys(mapped).sort(),decisions.filter(d=>!["STAFF_CHANGES","LEAVE"].includes(d)).sort());
 assert.deepEqual(Object.entries(mapped).flatMap(([d,list])=>list.filter(p=>!director.has(p)).map(p=>d+" "+p)),[]);
});
/** What stays with the director: settings, access, staff decisions as a job (Human Resources has its marks), people's data, and keeping evidence and backups. */
const STAYS=`bed:settings_manage consultation:settings_manage m18:config_manage m24:department_head_manage m24:settings_manage m24:staff_approve
 m26:settings_manage m28:policy_manage m28:source_manage m28:source_verify m28:stat_manual_review m29:settings_manage
 m30:competency_verify m31:publish m32:erasure_review m32:retention_manage m32:retention_review m32:settings_manage
 m33:access_review m33:settings_manage m34:export_review m34:retention_review m37:activate m37:settings_manage
 m38:contract_manage m40:backup_destination_manage m40:backup_verify m40:policy_manage observation:settings_manage programmes:settings:manage`.split(/\s+/);
test("a right to decide that the director gets later is put under a decision or named above",()=>{
 const given=new Set(Object.values(mapped).flat()),decides=/approve|review|decide|confirm|publish|activate|verify|authorize|second_signature|manage|revoke|handle/;
 assert.deepEqual([...director].filter(p=>!given.has(p)&&decides.test(p)).sort(),STAYS);
});
test("managing access, the director's office and changing settings are never handed over",()=>{
 const given=Object.values(mapped).flat();
 assert.deepEqual(given.filter(p=>/^m33:|^gov:(?:director|acting)$|^m24:(?:staff_approve|department_head_manage|settings_manage)$|settings_manage$|_propose$|:configure$/.test(p)),[]);
});
test("the copy for the messages names each picked decision and never the director's own job",()=>{
 const holders=body("stand_in_holders");
 assert.match(holders,/SELECT 'JOB_STAND_IN_'\|\|c FROM unnest\(d\.decisions\)/);assert.doesNotMatch(holders,/'JOB_HOSPITAL_DIRECTOR'/);
 // the name has to fit what operations accept (V1323), and the two services and operations use the same one
 for(const d of decisions)assert.match("JOB_STAND_IN_"+d,/^[A-Z][A-Z0-9_]{2,47}$/);
 const OPS="services/operations-core/src/main/java/org/medicuria/operations/",HR="services/hr-payroll-core/src/main/java/org/medicuria/hr/";
 assert.match(read(OPS+"NotificationDeliveryService.java"),/String STAND_IN="JOB_STAND_IN_";/);assert.match(read(HR+"DecisionNoticeWorker.java"),/"JOB_STAND_IN_"\+decision/);
 assert.match(read(OPS+"billing/DischargeClearance.java"),/"JOB_STAND_IN_RELEASE_UNPAID"/);assert.deepEqual(mapped.RELEASE_UNPAID,["m19:read"]);
 for(const [,name,code] of read(HR+"DecisionNotices.java").match(/static final String STAFF_CHANGES=[^;]*;/)[0].matchAll(/(\w+)="(\w+)"/g)){assert.equal(name,code);assert.ok(decisions.includes(code),code);}
});
test("nobody gains by their own act, and a record ends with the last job",()=>{
 for(const step of ["name_director_stand_in","decide_director_stand_in"]){const at=sql.indexOf("FUNCTION medicuria_identity."+step+"(");assert.match(sql.slice(at,sql.indexOf("END $$;",at)),/stand_in_own_gain\(/,step);}
 assert.match(sql,/CREATE CONSTRAINT TRIGGER director_stand_in_leaves [^;]*DEFERRABLE INITIALLY DEFERRED[^;]*NEW\.status='ENDED'/);
 const undo=read("services/identity/undo/U_director_stand_in_v1.sql");
 assert.match(undo,/DROP TRIGGER IF EXISTS director_stand_in_leaves/);assert.match(undo,/staff_access_current\(/,"the grants are built again at once");
 const java=read("services/staff-signin/src/main/java/org/medicuria/signin/DirectorStandInController.java"),words=read("apps/web/components/hr/StandIns.tsx");
 const codes=new Set([...sql.matchAll(/'(STAND_IN_(?!RULES)[A-Z_]+)'(?= USING| THEN| END)/g)].map(m=>m[1]));
 assert.ok(codes.size>=7);
 for(const code of codes){assert.ok(java.includes('"'+code+'"'),code);assert.ok(words.includes(code.toLowerCase()+":["),code+" has its words");}
});
test("the register, the contract and the database name the same decisions",()=>{
 const register=JSON.parse(read("registers/facility-settings.d/director-stand-in.json")),of=k=>register.find(s=>s.key==="m33.directorStandIn."+k);
 assert.deepEqual(of("decisions").tick,decisions);assert.deepEqual(of("decisions").default,decisions);
 assert.deepEqual(of("namers").default,["DIRECTOR","ADMINISTRATOR"]);assert.equal(of("maxDays").default,366);assert.equal(of("secondPerson").default,false);
 assert.match(sql,/SELECT 0,ARRAY\['DIRECTOR','ADMINISTRATOR'\],366,[^\n]*,false\)/);
 const contract=read("contracts/openapi/medicuria-staff-signin-v1.yaml"),at=contract.indexOf("    DirectorDecision:"),part=contract.slice(at,contract.indexOf("    DirectorStandInNamer:",at));
 for(const d of decisions)assert.match(part,new RegExp("\\b"+d+"\\b"),d);
});
