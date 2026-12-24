/** The payslip follows the hospital's language setting, not the screen. Needs no server. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(name,context,next){try{return next(name,context);}catch(e){if(!name.startsWith("."))throw e;try{return next(name+".ts",context);}catch{return next(name+".tsx",context);}}}});
const {payslipDoc}=await import("../../components/hr/pay/docs.ts");
const owed="10";
const line={id:"l",staffId:"s",staffNumber:"S1",familyName:"Family",currency:"T",gross:"100",totalDeductions:"10",net:"90",breakdown:[{kind:"DEDUCTION",code:"PAYBACK_ADVANCE",amount:owed}]};
const heads=(screen,slipLanguage)=>payslipDoc(screen,{id:"r",runNo:1,periodStart:"2026-10-01",periodEnd:"2026-10-31",currency:"T",slipLanguage},line).sections.map(s=>s.heading);

test("one language on the paper, whatever the screen",()=>{
 assert.equal(heads("en","FR")[2],"Retenues");assert.equal(heads("fr","EN")[2],"Deductions");
});
test("both languages side by side",()=>assert.equal(heads("fr","BOTH")[2],"Deductions / Retenues"));
test("without an answer of the service the screen's language stays",()=>assert.equal(heads("fr",undefined)[2],"Retenues"));
