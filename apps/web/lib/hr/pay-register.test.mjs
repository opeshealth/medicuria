/** A payroll register record offers only the buttons its state allows. No server needed. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {actFits,needsApprover,shownFields,hasAmount,NOT_PAID_OUT}=await import("./pay-register.ts");
const read=f=>readFileSync(new URL("../../components/hr/pay/"+f,import.meta.url),"utf8");

test("the buttons follow the state of the record",()=>{
 assert.equal(actFits("advances","Approve","REQUESTED"),true);
 assert.equal(actFits("advances","Approve","APPROVED"),false);
 assert.equal(actFits("advances","Stop deduction","APPROVED"),true);
 assert.equal(actFits("part-month","Check","CHECKED"),false);
 assert.equal(actFits("part-month","Correct details","SENT_BACK"),true);
 assert.equal(actFits("settlement","Record the payment","APPROVED"),true);
 assert.equal(actFits("settlement","Record the payment","APPROVED",true),false,"already paid");
 assert.equal(actFits("questions","Answer","ANSWERED"),false);
 assert.equal(actFits("settlement","Print","CHECKED"),true);
 assert.equal(actFits("bank-layouts","Put into use","DRAFT"),true,"a register without a list here is left alone");
});
test("only the approver is offered the approver's decisions",()=>{
 assert.equal(needsApprover("advances","Approve"),true);
 assert.equal(needsApprover("settlement","Send back","ENTERED"),false);
 assert.equal(needsApprover("settlement","Send back","CHECKED"),true);
 assert.equal(needsApprover("part-month","Print"),false);
});
test("a settlement names in one line what was approved but not paid out, and only then",()=>{
 const fields=[["Paid","Payé"],[NOT_PAID_OUT,"approuvée, non versée : non reprise"]];
 assert.deepEqual(shownFields(fields,{"Paid":"—"}).map(f=>f[0]),["Paid"]);
 assert.deepEqual(shownFields(fields,{"Paid":"—",[NOT_PAID_OUT]:"50 000 XAF"}).map(f=>f[0]),["Paid",NOT_PAID_OUT]);
 assert.deepEqual([hasAmount("50000"),hasAmount("0"),hasAmount(null),hasAmount(undefined)],[true,false,false,false]);
 assert.match(read("Registers.tsx"),/Avance ou prêt approuvé, non versé : non repris/);
 for(const words of [read("kit.tsx"),readFileSync(new URL("./i18n.ts",import.meta.url),"utf8")])assert.ok((words.match(/advance_person_left/g)??[]).length>=1);
});
test("people are shown by name, states in words, and an allowance can be given",()=>{
 assert.match(read("RegisterLive.tsx"),/"Asked by":nameOf\(/);
 assert.match(read("RegisterData.tsx"),/enumLabel\(lang,"adjst",a\.status\)/);
 assert.match(read("RegisterData.tsx"),/kind:"ALLOWANCE"/);
 assert.ok(!read("Registers.tsx").includes("${l(rec.en,rec.fr)} ${id}"),"no long record number in the title");
});
