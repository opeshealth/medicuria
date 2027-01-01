import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULT_DIALLING_CODE,diallingCode,splitPhone,joinPhone,typedPhone,phoneRemark} from "../apps/web/lib/phone-number.mjs";
import {phoneProblem} from "../apps/web/lib/consultation/desk-checks.mjs";

test("the code is the hospital's, or 237 while it is not known",()=>{
 assert.equal(DEFAULT_DIALLING_CODE,"237");
 for(const bad of [null,undefined,"","0","+237","2370","abc"])assert.equal(diallingCode(bad),"237");
 assert.equal(diallingCode("33"),"33");assert.equal(diallingCode("1"),"1");
});

test("a saved value is shown as code and national number, and an old number without a code stays as it is",()=>{
 assert.deepEqual(splitPhone("","237"),{other:false,national:""});
 assert.deepEqual(splitPhone(null),{other:false,national:""});
 assert.deepEqual(splitPhone("+237 677112233","237"),{other:false,national:"677112233"});
 assert.deepEqual(splitPhone("+237677112233","237"),{other:false,national:"677112233"});
 assert.deepEqual(splitPhone("00237 677 11 22 33","237"),{other:false,national:"677 11 22 33"});
 assert.deepEqual(splitPhone("+2 37-677112233","237"),{other:false,national:"677112233"});
 assert.deepEqual(splitPhone("677112233","237"),{other:false,national:"677112233"},"saved before the code existed");
 assert.deepEqual(splitPhone("677 11 22 33 / 699000111","237"),{other:false,national:"677 11 22 33 / 699000111"});
 assert.deepEqual(splitPhone("+237 677112233 / +237 699000111","237"),{other:false,national:"677112233 / 699000111"});
 assert.deepEqual(splitPhone("+33 6 12 34 56 78","237"),{other:true,national:"+33 6 12 34 56 78"});
 assert.deepEqual(splitPhone("+237 677112233 / +33612345678","237"),{other:true,national:"+237 677112233 / +33612345678"});
 assert.deepEqual(splitPhone("+33 612345678","33"),{other:false,national:"612345678"},"another hospital, another code");
});

test("what is saved carries the code, and every saved form passes the desk's own phone check",()=>{
 assert.equal(joinPhone(false,"","237"),"");
 assert.equal(joinPhone(false,"   ","237"),"");
 assert.equal(joinPhone(false,"677112233","237"),"+237 677112233");
 assert.equal(joinPhone(false,"677 11 22 33","237"),"+237 677112233");
 assert.equal(joinPhone(false,"677-11.22 (33)","237"),"+237 677112233");
 assert.equal(joinPhone(false,"677112233 / 699000111","237"),"+237 677112233 / +237 699000111");
 assert.equal(joinPhone(false,"+237677112233","237"),"+237 677112233");
 assert.equal(joinPhone(false,"00237 677112233","237"),"+237 677112233");
 assert.equal(joinPhone(false,"+33612345678","237"),"+33612345678");
 assert.equal(joinPhone(true,"+33 6 12 34 56 78","237"),"+33 6 12 34 56 78");
 assert.equal(joinPhone(true,"0033612345678","237"),"+33612345678");
 assert.equal(joinPhone(true,"33612345678","237"),"+33612345678");
 assert.equal(joinPhone(true,"","237"),"");
 for(const v of ["+237 677112233","+237 677112233 / +237 699000111","+33 6 12 34 56 78","+33612345678"])assert.equal(phoneProblem(v),"",v);
 assert.equal(phoneProblem(joinPhone(false,"67abc","237")),"chars","letters are not hidden from the form's check");
 // round trip: what was saved is shown and saved again the same
 for(const v of ["+237 677112233","+237 677112233 / +237 699000111"]){const s=splitPhone(v,"237");assert.equal(joinPhone(s.other,s.national,"237"),v);}
 const foreign=splitPhone("+33 6 12 34 56 78","237");assert.equal(joinPhone(foreign.other,foreign.national,"237"),"+33 6 12 34 56 78");
});

test("a pasted full number splits itself; another country's number moves to Other",()=>{
 assert.deepEqual(typedPhone("677112233","237"),{other:false,national:"677112233"});
 assert.deepEqual(typedPhone("+237677112233","237"),{other:false,national:"677112233"});
 assert.deepEqual(typedPhone("+237 677 11 22 33","237"),{other:false,national:"677 11 22 33"});
 assert.deepEqual(typedPhone("00237677112233","237"),{other:false,national:"677112233"});
 assert.deepEqual(typedPhone("+33612345678","237"),{other:true,national:"+33612345678"});
 assert.deepEqual(typedPhone("0033612345678","237"),{other:true,national:"+33612345678"});
 for(const start of ["+","+2","+23","00","002"])assert.deepEqual(typedPhone(start,"237"),{other:false,national:start},"still typing "+start);
 assert.deepEqual(typedPhone("+3","237"),{other:true,national:"+3"});
 assert.deepEqual(typedPhone("677112233 / 699000111","237"),{other:false,national:"677112233 / 699000111"});
});

test("the remark is gentle: nine digits starting with 6 or 2 for Cameroon, 6 to 15 digits for another country",()=>{
 assert.equal(phoneRemark(false,"","237"),"");
 assert.equal(phoneRemark(false,"677112233","237"),"");
 assert.equal(phoneRemark(false,"233112233","237"),"");
 assert.equal(phoneRemark(false,"677 11 22 33","237"),"");
 assert.equal(phoneRemark(false,"67711223","237"),"national");
 assert.equal(phoneRemark(false,"6771122334","237"),"national");
 assert.equal(phoneRemark(false,"777112233","237"),"national");
 assert.equal(phoneRemark(false,"677112233 / 6990001","237"),"national");
 assert.equal(phoneRemark(true,"+33612345678","237"),"");
 assert.equal(phoneRemark(true,"+3361","237"),"international");
 assert.equal(phoneRemark(true,"+3361234567890123456","237"),"international");
 assert.equal(phoneRemark(false,"612345678","33"),"","a country without a known plan gets only the international length");
 assert.equal(phoneRemark(false,"12","33"),"international");
});
