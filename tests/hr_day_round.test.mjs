/** Amounts of HR records, words of debts, and the two questions before work by job is turned off. No database or browser. */
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {existsSync,readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith(".")&&ctx.parentURL)for(const e of [".ts",".tsx"]){const u=new URL(spec+e,ctx.parentURL);if(existsSync(fileURLToPath(u)))return next(u.href,ctx);}
 return next(spec,ctx);
}});
const web="../apps/web/",read=f=>readFileSync(new URL(web+f,import.meta.url),"utf8");
const {createSpec,actionSpec,recordFields}=await import(web+"components/hr/people/forms.ts");
const {col,fieldOpt}=await import(web+"lib/hr/people/model.ts");
const {questions,WORK_BY_JOB_TEXT}=await import(web+"lib/signing/work-by-job.ts");
const {stopsWith}=await import(web+"lib/facility-configuration/facility-settings.ts");

async function answering(answers,step){
 const was=globalThis.fetch,sent=[];
 globalThis.fetch=async(url,init)=>{sent.push({url:String(url),body:init?.body?JSON.parse(init.body):null});const a=answers.length>1?answers.shift():answers[0];
  if(a==="lost")throw new TypeError("network");return new Response(JSON.stringify(a[1]),{status:a[0],headers:{"content-type":"application/json"}});};
 try{return {result:await step(),sent};}finally{globalThis.fetch=was;}
}
const env=lang=>({lang,t:(en,fr)=>lang==="fr"?fr:en,role:"officer",openForm(){},say(){}});
test("an amount of an HR record is read or refused with the name of its field, and nothing is sent",async()=>{
 const c=col("bonuses");
 const ok=await answering([[201,{}]],()=>createSpec(c,env("en"),{}).run({staff:"s",amount:"25 000"},"k"));
 assert.equal(ok.sent[0].body.fields.amount,"25000");
 for(const lang of ["en","fr"]){
  const no=await answering([[201,{}]],()=>createSpec(c,env(lang),{}).run({staff:"s",amount:"25.000"},"k"));
  assert.equal(no.sent.length,0);assert.equal(no.result.ok,false);
  assert.ok(no.result.details[0].startsWith(c.fields.find(f=>f.k==="amount").l[lang==="fr"?1:0]+": "));
 }
 const step=await answering([[200,{}]],()=>actionSpec(col("missions"),{k:"claim",l:["x","x"],from:[],inputs:["spent"]},{id:"r",version:1,f:{}},env("en"),()=>{}).run({spent:"25.000"},"k"));
 assert.equal(step.sent.length,0,"a step on a record too");
});
test("only amounts are read as money: a dose or hours keep their decimals",()=>{
 assert.equal(recordFields(col("dosimetry"),{dose:"0.125"},env("en")).dose,"0.125");
 assert.equal(recordFields(col("callbacks"),{hours:"2.5",allowance:"5 000"},env("en")).allowance,"5000");
 assert.equal(recordFields(col("callbacks"),{hours:"2.5"},env("en")).hours,"2.5");
});
test("advances and court orders are shown in words",()=>{
 const f=col("advances").fields.find(x=>x.k==="kind");
 for(const [v,en,fr] of [["ADVANCE","Salary advance","Avance sur salaire"],["COURT_ORDER","Court attachment","Saisie sur salaire"],["LOAN","Staff loan","Prêt au personnel"]])assert.deepEqual([fieldOpt(f,v,"en"),fieldOpt(f,v,"fr")],[en,fr]);
 assert.deepEqual(f.opts.map(o=>o[0]),["ADV","LOAN"],"the form offers no court order");
});
test("turning work by job off names doses and doctors' signatures and asks twice; turning it on asks once",()=>{
 for(const l of ["en","fr"]){
  assert.equal(questions(true,l).length,1);const off=questions(false,l);assert.equal(off.length,2);
  assert.match(off[1].message,l==="fr"?/doses.*signatures des médecins/i:/doses.*doctors’ signatures/i);
  assert.equal(WORK_BY_JOB_TEXT[l].stopped.length,3);
 }
 const page=read("components/signing/WorkByJobSetting.tsx");
 assert.match(page,/questions\(next,lang\)/);assert.match(page,/if\(i\+1<all\.length\)setAsking\(i\+2\);else void save\(\)/);
});
test("the settings list says the same and asks a second time",()=>{
 const s=JSON.parse(read("lib/facility-configuration/facility-settings.json")),all=Array.isArray(s)?s:s.settings,w=all.find(x=>x.key==="authority.workByJobAllowed").web.write;
 assert.match(stopsWith(w,{workByJobAllowed:true},{workByJobAllowed:false},"en"),/Doses and doctors' signatures stop/);
 assert.match(stopsWith(w,{workByJobAllowed:true},{workByJobAllowed:false},"fr"),/signatures des médecins/);
 assert.equal(stopsWith(w,{workByJobAllowed:false},{workByJobAllowed:true},"en"),"");
 assert.match(read("components/facility-configuration/SettingsRegister.tsx"),/if\(stops\)ok=await inFrontConfirm/);
});
