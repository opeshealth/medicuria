// Two lists that only the installation could set are on the settings page: who may witness a controlled medicine (V444) and the confidential specialties (V113).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {confidentialWish,specialtyNames} from "../apps/web/lib/specialty/confidential.ts";
import {policy,upstreamRoute} from "../apps/web/lib/specialty/proxy-policy.ts";
import {settingLabel,settingValue} from "../apps/web/components/identity-and-access/admin-it/settings-words.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const settings=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")),of=k=>settings.find(s=>s.key===k);

test("both lists have a control in the panel, and say what can never be switched off",()=>{
 const jobs=of("m13.handover.witnessJobs"),kept=of("m17.specialty.restrictedPackages");
 assert.match(jobs.helpEn,/always handed over in front of a second person; that cannot be switched off/);
 assert.equal(jobs.web.valuePath,"values.wit");assert.equal(jobs.web.write.fields[0].tickOpen,false);
 assert.match(kept.helpEn,/waits until another authorised person agrees/);
 assert.equal(kept.web.valuePath,"confidential.value");assert.equal(kept.default,"PSYCHIATRY");
});
test("the jobs offered are those the sign-in service takes, and have names",()=>{
 const java=read("services/staff-signin/src/main/java/org/medicuria/signin/WitnessJobs.java").match(/DEFAULT_JOBS = "([^"]+)"/)[1].split(",").sort();
 assert.deepEqual([...of("m13.handover.witnessJobs").web.write.fields[0].tick].sort(),java);
 assert.equal(settingValue("wit","jobnurse,jobtheatrenurse","en"),"Nurse, Theatre nurse");assert.notEqual(settingLabel("wit","fr"),"wit");
 for(const j of java)assert.ok(!settingValue("wit",j,"fr").startsWith("job"),j);
});
test("a wish to open a confidential specialty waits for another person",()=>{
 assert.equal(confidentialWish(null),null);assert.equal(confidentialWish({confidential:{value:"PSYCHIATRY",version:0,waiting:null}}),null);
 const w=confidentialWish({confidential:{value:"PSYCHIATRY",version:4,waiting:{codes:"",reason:"r",askedBy:"p",askedAt:"t",askedByMe:true}}});
 assert.deepEqual([w.now,w.codes,w.version,w.mine],["PSYCHIATRY","",4,true]);
 assert.equal(specialtyNames("","en"),"None");assert.equal(specialtyNames("PSYCHIATRY,CARDIOLOGY","en"),"Mental health, Cardiology");
 for(const c of of("m17.specialty.restrictedPackages").web.write.fields[0].tick)assert.notEqual(specialtyNames(c,"en"),c);
 assert.ok(policy("POST","cfg-confidential")&&!policy("GET","cfg-confidential"));assert.equal(upstreamRoute("cfg-confidential"),"/api/v1/specialty/config/confidential");
 const sql=read("services/specialty-core/db/migration/V113__m17_confidential_specialties_are_a_setting.sql");
 assert.match(sql,/latest\.changed_by=NEW\.changed_by/);assert.match(sql,/FORCE ROW LEVEL SECURITY/);
});
