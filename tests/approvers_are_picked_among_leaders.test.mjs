// Owner, 28 December 2026: the hospital picks which leaders approve staff changes (never an on/off switch), names who stands in for the director,
// and chooses the figures of the director's home. These tests hold the setting, the service, the database and the screens to the same words.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isAllowed} from "../apps/web/lib/hr/proxy-policy.ts";
import {HOME_TILES,inOrder,tilesOf} from "../apps/web/components/analytics/director/home-tiles.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const JAVA="services/hr-payroll-core/src/main/java/org/medicuria/hr/";
const register=JSON.parse(read("registers/facility-settings.d/hr-who-decides.json")),setting=k=>register.find(x=>x.key===k);
const sql=read("services/hr-payroll-core/db/migration/V1571__m24_picked_leaders_and_stand_in.sql"),rules=read(JAVA+"DecisionRules.java");
const id="1f8fad5b-d9cb-4b9f-a165-70867728950e";

test("the approvers are one or more leaders to tick, in both languages, and the shipped ones hold the approval today",()=>{
 const s=setting("staff_change_approvers");
 assert.deepEqual(s.tick,["DIRECTOR","HR","ADMINISTRATOR","MEDICAL_DIRECTOR"]);
 assert.equal(s.default,"DIRECTOR,HR");
 for(const k of s.tick)assert.ok(s.optionLabels[k][0]&&s.optionLabels[k][1],k);
});
test("the service and the database know the same jobs and the same default",()=>{
 const s=setting("staff_change_approvers"),actor=read(JAVA+"domain/Domain.java");
 for(const k of s.tick)assert.match(actor,new RegExp('out\\.add\\("'+k+'"\\)'));
 assert.ok(rules.includes('LEADER="('+s.tick.join("|")+')"'));
 assert.ok(rules.includes('"'+s.default+'",'+s.min+","+s.max));
 assert.match(sql,/setting_key='staff_change_approvers'[\s\S]{0,260}'DIRECTOR,HR'/);
 assert.match(read(JAVA+"Db.java"),/medicuria\.hr_leader_jobs[\s\S]*leaderJobs\(\)/);
});
test("every decision on a staff change asks the setting, and the database stamps or refuses it",()=>{
 for(const [file,n] of [["StaffService.java",2],["LeavingService.java",2],["StaffRemovalService.java",3]])assert.equal(read(JAVA+file).split("DecisionRules.requireStaffChanges(db,a)").length-1,n,file);
 assert.match(read(JAVA+"SelfRequestService.java"),/STAFF_CHANGES\.contains\(kind\)\?DecisionRules\.decidesStaffChanges/);
 for(const t of ["staff_changes","staff_removal_requests","staff_self_requests","onboarding_checklists","leave_requests"])assert.match(sql,new RegExp("z_decided_as BEFORE UPDATE ON medicuria_hr\\."+t+" "),t);
});
test("nobody gains the approval by their own hand, and nobody names themselves as stand-in",()=>{
 assert.match(rules,/s==STAFF_CHANGES&&[\s\S]{0,140}own_access_forbidden/);
 assert.match(sql,/TRIGGER picked_leaders BEFORE INSERT OR UPDATE ON medicuria_hr\.facility_settings/);
 assert.match(sql,/CHECK\(user_ref<>named_by\)/);
 // naming is one step at the sign-in service, which refuses oneself in the database; this service records no new one
 assert.match(read("services/identity/db/director_stand_in_v1.sql"),/CHECK\(actor_id<>named_by\)/);
 assert.doesNotMatch(read(JAVA+"StandInService.java"),/INSERT INTO/);
});
test("a stand-in is offered only for what this service enforces",()=>{
 const given=read("services/hr-payroll-core/db/migration/V1572__m24_stand_in_named_in_one_step.sql"),actor=read(JAVA+"domain/Domain.java");
 for(const [mark,code] of [["STAND_IN_STAFF_CHANGES","STAFF_CHANGES"],["STAND_IN_LEAVE","LEAVE"]])assert.ok(actor.includes('has(Perm.'+mark+'))out.add("'+code+'")'),code);
 assert.match(given,/session_holds\('medicuria\.hr_stand_in',p_decision\)/);assert.match(read(JAVA+"Db.java"),/medicuria\.hr_stand_in[\s\S]*standsInFor\(\)/);
 assert.match(sql,/decisions <@ ARRAY\['STAFF_CHANGES','LEAVE'\]/);
 assert.match(read("contracts/openapi/medicuria-m24-stand-in-v1.yaml"),/Decision: \{type: string, enum: \[STAFF_CHANGES, LEAVE\]\}/);
});
test("the undo takes back what the migration adds",()=>{
 const undo=read("services/hr-payroll-core/db/undo/U1571__m24_picked_leaders_and_stand_in.sql");
 for(const [,name] of sql.matchAll(/CREATE FUNCTION medicuria_hr\.(\w+)/g))assert.match(undo,new RegExp("DROP FUNCTION IF EXISTS medicuria_hr\\."+name+"\\("),name);
 assert.ok(sql.indexOf("m39_attach_cell_write_fence()")<sql.lastIndexOf("COMMIT;"));
});
test("the web lets the new questions through and nothing beside them",()=>{
 for(const p of ["staff-removals","pending-decisions","director-stand-ins"])assert.ok(isAllowed("GET",p),p);
 assert.ok(isAllowed("POST","director-stand-ins"));assert.ok(isAllowed("POST","director-stand-ins/"+id+"/end"));
 assert.ok(!isAllowed("POST","staff-removals"));assert.ok(!isAllowed("GET","director-stand-ins/"+id));
});
test("proposed removals stand where staff decisions are taken and on the director's home",()=>{
 for(const f of ["Decisions.tsx","LeaderDecisions.tsx"])assert.match(read("apps/web/components/hr/people/"+f),/staff-removals/);
 assert.match(read("apps/web/components/hr/people/Home.tsx"),/<LeaderDecisions listed=/);
 assert.match(read("apps/web/components/analytics/director/AlsoWaiting.tsx"),/id:"also-removals"/);
});
test("the home's figures follow the setting, and are the four drawn ones until it is read",()=>{
 const s=setting("director_home_tiles"),answer=value=>({settings:[{key:"director_home_tiles",value}]}),tiles={WAITING:["w"],CASH_YESTERDAY:[],BEDS:["b"],SAFETY:["s"]};
 assert.deepEqual([...HOME_TILES],s.tick);assert.equal(s.default,HOME_TILES.join(","));
 assert.deepEqual(tilesOf(answer("SAFETY,WAITING")),["SAFETY","WAITING"]);
 assert.deepEqual(tilesOf(answer("SAFETY,ELSE,SAFETY")),["SAFETY"]);
 for(const bad of [null,{},answer(""),answer(3)])assert.equal(tilesOf(bad),null);
 assert.deepEqual(inOrder(tiles,["SAFETY","CASH_YESTERDAY","WAITING"]),["s","w"]);
 for(const unread of [null,"denied","unavailable"])assert.deepEqual(inOrder(tiles,unread),["w","b","s"]);
});
test("the settings that wait are read after the director's own list has answered",()=>{
 const data=read("apps/web/components/analytics/director/data.tsx");
 assert.match(data,/useApprovals\(L,settingsOn&&settled,false\)/);
 assert.match(data,/!settled\|\|settingsRead\.loading\?null/);
});
