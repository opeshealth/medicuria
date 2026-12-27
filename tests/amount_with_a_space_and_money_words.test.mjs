/** Findings of the test round of 26 December 2026: "25 000" was refused on the billing pages, a remittance could never be saved, and money pages showed codes. */
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {existsSync,readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith(".")&&ctx.parentURL)for(const e of [".ts",".tsx"]){const u=new URL(spec+e,ctx.parentURL);if(existsSync(fileURLToPath(u)))return next(u.href,ctx);}
 return next(spec,ctx);
}});
const file=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8"),web=p=>file("apps/web/"+p);
const {ageLabels}=await import("../apps/web/lib/billing-and-cashier/hospital-choices.ts");
const {toMinor,unreadAmount}=await import("../apps/web/lib/billing-and-cashier/amount.ts");
const {chargeKind,costCentreName}=await import("../apps/web/lib/billing-and-cashier/charge-kind.ts");
const {leaveWords,knownLeave}=await import("../apps/web/lib/hr/leave-words.ts");
const {dictionaries}=await import("../apps/web/lib/billing-and-cashier/i18n.ts");

test("the billing reader takes any space between thousands and still refuses a point or a comma",()=>{
 for(const x of ["25000","25 000","25\u00a0000","25\u202f000"])assert.deepEqual(toMinor(x,0),{ok:true,minor:25000,decimals:0},x);
 assert.equal(toMinor("1 234.50",2).minor,123450);
 for(const x of ["25.000","25,000","2 5","25 00"])assert.equal(toMinor(x,0).ok,false,x);
});
test("a filled amount that cannot be read is named, an empty, a zero or a good one is not",()=>{
 const f=[{k:"a",label:"Amount",type:"money"},{k:"s",label:"Supplier",type:"text"}],XAF={XAF:0};
 assert.equal(unreadAmount(f,{a:"25.000",s:"x"},XAF),"Amount");
 for(const a of ["","0","25 000"])assert.equal(unreadAmount(f,{a,s:"2.5"},XAF),null,a);
 // Another currency of the list has decimals: the form refuses, and the reason is still said.
 assert.equal(unreadAmount(f,{a:"25.5"},{XAF:0,EUR:2}),null);assert.equal(unreadAmount(f,{a:"25.5"},{XAF:0,EUR:2},"Amount"),"Amount");
 assert.equal(unreadAmount(f,{a:"0"},XAF,"Amount"),null);assert.equal(unreadAmount(f,{a:"25000"},XAF,"Supplier"),null);
 assert.equal(unreadAmount(f,{a:"5"},{}),null,"no currency list: the form says that itself");
});
test("the one billing form says it before it sends and after a refusal, in both languages",()=>{
 const kit=web("components/billing-and-cashier/cx/Kit.tsx");
 assert.match(kit,/const miss=required\(\)\|\|amountSaid\(\)/);assert.match(kit,/setErr\(amountSaid\(r\)\|\|r\)/);assert.match(kit,/AMOUNT_WORDS\[lang==="fr"\?"fr":"en"\]/);
 for(const l of ["en","fr"])for(const k of ["amount.format","amount.whole"])assert.match(dictionaries[l][k],/25 000/,l+k);
});
test("the ages of supplier bills are French in French",()=>{
 assert.match(web("components/billing-and-cashier/cx/words.ts"),/\n "Not due":/);assert.match(web("components/billing-and-cashier/cx/Books.tsx"),/ageLabels\(limits,lang==="fr",1\)/);
 for(const age of ageLabels([30,60],true,1))assert.match(age,/jours$/);
});
test("the director reads what was billed, whose budget and which leave in words",()=>{
 assert.deepEqual(["en","fr"].map(l=>chargeKind("TRIAGE_ARRIVAL",l)),["Consultation fee","Frais de consultation"]);
 for(const k of Object.keys(dictionaries.en).filter(k=>k.startsWith("folios.src")))for(const l of ["en","fr"])assert.equal(chargeKind(k.slice(10),l),dictionaries[l][k],k);
 for(const l of ["en","fr"]){assert.doesNotMatch(chargeKind("MANUAL",l),/MANUAL/);assert.doesNotMatch(chargeKind("NEW_KIND",l),/_|NEW/);}
 assert.deepEqual([costCentreName("CASHIER","en"),costCentreName("PHARMACY","fr"),costCentreName("Bureau 12","fr")],["Cashier","Pharmacie","Bureau 12"]);
 assert.deepEqual([leaveWords("UNPAID","en"),leaveWords("UNPAID","fr"),knownLeave("UNPAID"),knownLeave("RAMADAN")],["Unpaid leave","Congé sans solde",true,false]);
 const d=p=>web("components/analytics/director/"+p);
 assert.match(d("Money.tsx"),/chargeKind\(r\.dims\.service,L\)/);assert.doesNotMatch(d("Money.tsx"),/showMoney/);
 assert.match(d("documents.tsx"),/costCentreName\(b\.costCentre,L\)/);assert.match(d("pieces.tsx"),/leaveWords\(leave\[1\],L\)/);
});

test("the stack connects remittance matching to the insurance module with a client that may only read, once",()=>{
 assert.match(file("deploy/synthetic/compose.e2e.yaml"),/MEDICURIA_PROGRAMMES_OWNER_M20_ORIGIN: https:\/\/insurance-api-synthetic\.test:8443/);
 const links=file("deploy/synthetic/init/round3-links.sh"),part=links.slice(links.indexOf("  ID=medicuria-synthetic-programmes-m20"),links.indexOf("# Who the reminders reach"));
 const dir=mkdtempSync(join(tmpdir(),"m20-"));
 try{
  mkdirSync(join(dir,"issuer"));writeFileSync(join(dir,"issuer/service_clients"),"");writeFileSync(join(dir,"clients.json"),'{"issuer":"https://i.test","facility":"f","targets":[{"dir":"m02"}]}\n');
  const block='set -eu\nOUT=.\nPEERS=./clients.json\nCELL=c\nFACILITY=f\nhex() { echo abc; }\nuuid() { echo u1; }\nif true; then\n'+part;
  writeFileSync(join(dir,"run.sh"),block);
  for(let i=0;i<2;i++)execFileSync("bash",["run.sh"],{cwd:dir});
  assert.equal(readFileSync(join(dir,"issuer/service_clients"),"utf8"),"medicuria-synthetic-programmes-m20|abc|medicuria-synthetic-insurance|c|f|m20:read|u1\n");
  assert.deepEqual(JSON.parse(readFileSync(join(dir,"clients.json"),"utf8")).targets,[{dir:"m02"},{dir:"programmes-owners",module:"M20",client:"medicuria-synthetic-programmes-m20",secret:"abc",audience:"medicuria-synthetic-insurance"}]);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
