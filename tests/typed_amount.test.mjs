/** An amount typed as "25.000", "25,000" or "25 000" is never kept as 25: it is read as twenty-five thousand or refused. Needs no database or browser. */
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {existsSync,readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith(".")&&ctx.parentURL)for(const e of [".ts",".tsx"]){const u=new URL(spec+e,ctx.parentURL);if(existsSync(fileURLToPath(u)))return next(u.href,ctx);}
 return next(spec,ctx);
}});
const {typedMinor,typedMajor,amountDigits,numberUnread}=await import("../apps/web/lib/typed-amount.ts");
const {ratesDocument}=await import("../apps/web/components/hr/pay/ratesDoc.ts");
const SPACED=["25000","25 000","25\u00a0000","25\u202f000"," 25000 "];
const WRONG=["25.000","25,000","1.250.000","25.5","2 5","-5","1e3","abc",""];

test("a currency without decimals: every kind of space is read, a point or a comma is refused",()=>{
 for(const x of SPACED){assert.deepEqual([typedMinor(x,"XAF").ok,typedMinor(x,"XAF").minor],[true,25000],x);assert.equal(typedMajor(x,"XAF"),"25000",x);}
 for(const x of WRONG){assert.equal(typedMinor(x,"XAF").ok,false,x);assert.equal(typedMajor(x,"XAF"),null,x);}
 assert.equal(typedMinor("1 250 000","XAF").minor,1250000);
});
test("a currency with two decimals keeps them, and three figures after the point are still refused",()=>{
 assert.equal(typedMinor("12,50","EUR").minor,1250);assert.equal(typedMinor("1 250.5","EUR").minor,125050);assert.equal(typedMajor("12,50","EUR"),"12.50");
 for(const x of ["25.000","25,000"]){assert.equal(typedMinor(x,"EUR").ok,false);assert.equal(typedMajor(x,"EUR"),null);}
});
test("without a known currency nothing is turned into minor units, and pay still refuses thousands written with a point",()=>{
 assert.equal(amountDigits(null),null);assert.equal(typedMinor("25000",null).ok,false);
 assert.equal(typedMajor("25.000",null),null);assert.equal(typedMajor("25000",null),"25000");
});
test("the ceiling of the pay rates is not kept as a thousandth",()=>{
 const v={cnpsCap:"750 000",cnpsEmp:"4.2",cnpsEr:"4.2",family:"7",accident:"1.75",cfcEmp:"1",cfcEr:"1.5",fne:"1",cac:"10",ot1:"20",ot2:"30",ot3:"40",otNight:"50",otSun:"40",proExp:"30",allowance:"500 000",taxFrom:"62 000",irpp:"166 667 ; 10\n35",rav:"50 000 ; 0\n750",tdl:"0"};
 const cap=JSON.stringify(ratesDocument({rules:{components:[]},currency:"XAF"},v));
 assert.ok(cap.includes("31500.0000"),cap);
 assert.throws(()=>ratesDocument({rules:{components:[]},currency:"XAF"},{...v,cnpsCap:"750.000"}));
 // The rules in use may list the surtax first, counted on the pay: the new ones count it on the income tax, after it.
 const list=ratesDocument({rules:{components:[{code:"CAC",kind:"DEDUCTION",type:"PERCENT_OF_GROSS",rate:"0.1"}]},currency:"XAF"},v).components,by=code=>list.find(c=>c.code===code);
 assert.deepEqual(by("CAC"),{code:"CAC",kind:"DEDUCTION",type:"PERCENT_OF_COMPONENT",of:"IRPP",rate:"0.1"});
 assert.ok(list.indexOf(by("CAC"))>list.indexOf(by("IRPP"))&&list.indexOf(by("IRPP"))>list.indexOf(by("CNPS")));
 assert.deepEqual(by("IRPP").less,{share:"0.3",components:["CNPS"],amount:"41666.6667"});assert.equal(by("IRPP").fromGross,"62000");
 assert.deepEqual(by("RAV").bands,[{upTo:"50000",amount:"0"},{amount:"750"}]);assert.equal(by("CNPS_PF").cap,"52500.0000");assert.equal(by("CNPS_AT").cap,undefined);
});
test("the forms that take money use the one reader",()=>{
 const src=f=>readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8");
 for(const f of ["components/drawn-support/register/connect-cases.ts","components/drawn-support/register/connect-transport.ts","components/stock-office/StockDrawnPages.tsx",
  "components/hr/pay/kit.tsx","components/hr/pay/ratesDoc.ts","components/hr/Employment.tsx","components/hr/people/forms.ts","components/hr/people/Decisions.tsx","components/lab/drawn/LabAnalyserSendout.tsx","lib/programmes/drawn/connectors.ts"])assert.match(src(f),/typed-amount/,f);
 assert.doesNotMatch(src("components/drawn-support/register/connect-transport.ts"),/Number\(str\(input\.f2\)/);
 assert.doesNotMatch(src("components/imaging-drawn/ImagingDrawnPages.tsx"),/Math\.round\(n\*10\*\*d\)/);
});
test("a number that cannot be read is named, with how to write it, in both languages",()=>{
 assert.equal(numberUnread("en","Price",true),"Price: this number cannot be read. Write a whole number, without a point or a comma: 5000 or 5 000.");
 assert.match(numberUnread("fr","Prix",true),/^Prix : .*nombre entier, sans point ni virgule : 5000 ou 5 000\.$/);
 assert.match(readFileSync(new URL("../apps/web/components/drawn-work/DrawnKit.tsx",import.meta.url),"utf8"),/badInput\)\{setErr\(numberUnread/);
});
