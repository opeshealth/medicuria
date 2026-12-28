// Launch test 28 December 2026 (IN1, IN2, IN3, IN5): a cover keeps its dates in order and is "covered" only on a day inside them; a saved insurer is
// offered in the list, also while it is not in use; a new insurer says what puts it in use. Needs no database, browser or running service.
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {existsSync,readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith(".")&&ctx.parentURL)for(const e of [".ts",".tsx"]){const u=new URL(spec+e,ctx.parentURL);if(existsSync(fileURLToPath(u)))return next(u.href,ctx);}
 return next(spec,ctx);
}});
const dir="../apps/web/components/drawn-support/register/";
const {INSURANCE,coverFault,insurerChoices,payerState}=await import(dir+"connect-insurance.ts"),{refusedWords}=await import(dir+"text.ts");
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const check=(v,st="NEW")=>({id:"11111111",key:"11111111-1111-4111-8111-111111111111",st,v,raw:{source:"REGISTER"}});

test("a cover check with its end before its start is refused before it is sent",async()=>{
 assert.equal(coverFault("2027-01-01","2026-01-01",null),"invalid_dates");
 assert.equal(coverFault("2026-01-01","",null),"invalid_dates");
 assert.equal(coverFault("2026-01-01","2026-01-01",null),null,"one day is a validity");
 const sent=await INSURANCE.eligibility.create({f0:"x",f1:"y",f2:"z",f3:"w",f4:"2027-01-01",f5:"2026-01-01"},{});
 assert.deepEqual(sent,{ok:false,error:"invalid_dates",status:400});
});
test("'Record covered' is offered only while the hospital's day lies inside the validity",()=>{
 assert.equal(coverFault("2027-01-01","2027-12-31","2026-12-28"),"cover_not_valid_today");
 assert.equal(coverFault("2025-01-01","2025-12-31","2026-12-28"),"cover_not_valid_today");
 assert.equal(coverFault("2026-01-01","2026-12-31","2026-12-28"),null);
 const offers=INSURANCE.eligibility.offers;
 assert.equal(offers(check({f4:"2000-01-01",f5:"2999-12-31"}),"a0"),true);
 assert.equal(offers(check({f4:"2999-01-01",f5:"2999-12-31"}),"a0"),false,"not valid yet");
 assert.equal(offers(check({f4:"2999-01-01",f5:"2000-01-01"}),"a0"),false,"dates out of order");
 assert.equal(offers(check({f4:"2999-01-01",f5:"2000-01-01"}),"a1"),true,"'Record not covered' stays open");
});
test("the refusals of a cover and of a patient share are said in words, in both languages",()=>{
 for(const code of ["invalid_dates","cover_not_valid_today","invalid_percent","payer_rules_not_configured"])for(const lang of ["en","fr"])assert.ok(refusedWords(code,lang),code+" "+lang);
 assert.match(refusedWords("invalid_percent","en"),/0 to 100/);
});
test("a saved insurer is in the list also while it is not in use, and says what that means",()=>{
 const list=insurerChoices(["Insurer A"],["Insurer B"]);
 assert.deepEqual(list.map(c=>c.v),["Insurer A","Insurer B"]);
 assert.equal(list[0].warn,undefined);
 assert.match(list[1].l.en,/not in use yet/);assert.match(list[1].l.fr,/pas encore en service/);
 assert.match(list[1].warn.en,/will not be joined/);
});
test("a new insurer is 'Not in use' with what puts it in use; a refused one offers nothing",()=>{
 assert.deepEqual(["DRAFT","SUSPENDED","ACTIVE","REFUSED"].map(status=>payerState({status})),["OFF","OFF","ACTIVE","REJECTED"]);
 const w=INSURANCE.payers.waits;
 assert.equal(w.may,"insurerActivate");assert.deepEqual(w.steps,["a1"]);assert.ok(w.who.en&&w.who.fr);
 const src=read("apps/web/components/drawn-support/register/connect-insurance.ts");
 assert.match(src,/upper\(x\.status\)==="DRAFT"\?\{mark:.*warning:NEW_PAYER\}/);
 assert.match(src,/NEW_PAYER[\s\S]{0,1600}link:\{l:b\("Open the insurer's set-up"/);
});
test("the service and the database refuse the same dates",()=>{
 const store=read("services/insurance-core/src/main/java/org/medicuria/insurance/InsuranceRegisterStore.java");
 assert.match(store,/if\("eligibility"\.equals\(sc\)\)validity\(f\);/);
 assert.match(store,/cover_not_valid_today/);
 const sql=read("services/insurance-core/db/migration/V1302__m20_cover_check_dates_in_order.sql");
 assert.match(sql,/BEFORE INSERT OR UPDATE ON medicuria_insurance\.register_cases/);
 assert.match(sql,/last<first/);
 assert.ok(existsSync(new URL("../services/insurance-core/db/undo/U1302__m20_cover_check_dates_in_order.sql",import.meta.url)));
 assert.match(read("contracts/openapi/medicuria-insurance-registers-v1.yaml"),/cover_not_valid_today/);
});
