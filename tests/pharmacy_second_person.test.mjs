// Whether the pharmacy needs a second person is a setting; a controlled medicine always does, also after its rule was taken out of use (V1582).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {offRequests,secondPersonRules,secondPersonWords,TWO_PEOPLE} from "../apps/web/lib/pharmacy/second-person.ts";
import {policy} from "../apps/web/lib/pharmacy/proxy-policy.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8"),core="services/pharmacy-core/";
const ID="0f8fad5b-d9cb-469f-a165-70867728950e",RULES=["stock","settings","problems","supplier","reference"];
const register=JSON.parse(read("registers/facility-settings.d/pharmacy-second-person.json")),sql=read(core+"db/migration/V1582__m13_second_person_is_a_setting.sql");

test("until the hospital says otherwise, or while it is not known, two people are needed",()=>{
 for(const unknown of [null,undefined,"",{},{stock:null},{stock:{required:"no"}}])assert.deepEqual(secondPersonRules(unknown),TWO_PEOPLE);
 assert.deepEqual(Object.keys(TWO_PEOPLE),RULES);
 assert.deepEqual(secondPersonRules({stock:{required:false}}),{...TWO_PEOPLE,stock:false});
 assert.equal(secondPersonWords(true,"Another person approves.","note","en"),"Another person approves.");
 assert.match(secondPersonWords(false,"x","note","en"),/except for a controlled medicine/);
});
test("a wish to switch a rule off is read with its reason and the person who asked",()=>{
 assert.deepEqual(offRequests({stock:{required:true,request:null}}),[]);
 const [q]=offRequests({stock:{required:true,request:{requestId:ID,reason:"One pharmacist",requestedBy:"p",requestedAt:"t"}}});
 assert.equal(q.rule,"stock");assert.equal(q.id,ID);assert.equal(q.reason,"One pharmacist");
 const list=read("apps/web/components/facility-configuration/AwaitingApproval.tsx");
 assert.match(list,/offRequests\(rules\.data\)/);assert.match(list,/approve:mine\?undefined:\(\)=>decide\(true\)/);
});
test("every rule is a setting of the control panel, yes as shipped, and the page reaches it",()=>{
 assert.deepEqual(register.map(s=>s.key),RULES.map(r=>"m13.secondPerson."+r));
 for(const s of register){assert.equal(s.default,true);assert.match(s.helpEn,/Switching it off waits until another authorised person agrees/);assert.match(s.helpFr,/une autre personne autorisée/);}
 for(const r of RULES)assert.ok(policy("POST","second-person/"+r),r);
 assert.ok(policy("GET","second-person"));assert.ok(policy("POST","second-person/requests/"+ID+"/decision"));assert.ok(!policy("POST","second-person/witness"));
});
test("the panel says plainly that a controlled medicine keeps two people",()=>{
 for(const r of ["stock","problems"])assert.match(register.find(s=>s.key.endsWith(r)).helpEn,/controlled medicine always needs a second person/);
});
test("the database keeps the same rules: history, every code, switching off, taking a rule out of use",()=>{
 assert.match(sql,/g\.status IN \('ACTIVE','RETIRED'\)/);
 assert.match(sql,/written_in = pg_current_xact_id_if_assigned\(\)/);
 assert.match(sql,/CHECK\(approved IS NOT TRUE OR decided_by <> requested_by\)/);
 assert.match(sql,/CONSTRAINT TRIGGER control_rule_retired_by_two/);
 assert.doesNotMatch(sql,/ends_controlled|batch_is_controlled/);
 for(const table of ["second_person_rules","second_person_requests","medicine_code_checks","control_rule_retirements"])assert.match(read(core+"db/runtime-authority/R012__m13_second_person_rules_authority.sql"),new RegExp(table+" FORCE ROW LEVEL SECURITY"));
});
