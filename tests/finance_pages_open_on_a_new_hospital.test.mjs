// The finance and insurance pages open on a new hospital: a slow first answer is asked again, a refusal is said as what it is, an empty list says
// who fills it, and a job is offered no insurance step the service would refuse. The rights themselves are the service's and are not changed here.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {READ_FAILED,readFailed} from "../apps/web/lib/billing-and-cashier/read-failed.ts";
import {call} from "../apps/web/lib/billing-and-cashier/client.ts";
import {api} from "../apps/web/lib/insurance/client.ts";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";

// Node has a navigator that does not say whether it is online.
Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true});
const web=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n"),cx=f=>web("components/billing-and-cashier/cx/"+f);

test("a read without an answer is asked once more; a save and a refusal never are",async()=>{
 const before=globalThis.fetch;let sent=0,answers=[];
 globalThis.fetch=async()=>{sent++;const a=answers.shift();return Response.json(a.body,{status:a.status});};
 const start=(...a)=>{sent=0;answers=a;},ok={status:200,body:[]};
 try{
  for(const [send,down] of [[call,"billing_unavailable"],[api,"insurance_unavailable"]]){
   const late={status:503,body:{error:down}};
   start(late,ok);assert.equal((await send("GET","things")).ok,true);assert.equal(sent,2);
   start({status:403,body:{error:"forbidden"}});assert.equal((await send("GET","things")).ok,false);assert.equal(sent,1);
   start(late,ok);assert.equal((await send("POST","things",{body:{a:down}})).ok,false);assert.equal(sent,1,"a save is never sent again by itself");
  }
 }finally{globalThis.fetch=before;}
});
test("a refused, switched off or late page says so, in both languages",()=>{
 assert.equal(readFailed({kind:"forbidden",code:"forbidden"}),READ_FAILED.job);
 assert.equal(readFailed({kind:"forbidden",code:"workforce_grant_not_current"}),READ_FAILED.arriving);
 assert.equal(readFailed({kind:"forbidden",code:"workforce_shift_inactive"}),READ_FAILED.shift);
 assert.equal(readFailed({kind:"unauthorized"}),READ_FAILED.signIn);
 assert.equal(readFailed({kind:"unavailable",code:"module_not_authorized"}),READ_FAILED.off);
 assert.equal(readFailed({kind:"unavailable",code:"billing_unavailable"}),READ_FAILED.silent);
 const words=cx("words.ts");for(const s of Object.values(READ_FAILED))assert.ok(words.includes('"'+s+'":"'),s);
 for(const f of ["Accounts","Approvals","BillingGaps","Books","ConsultationFee","PriceListPage","Reports","Setup"])assert.ok(!cx(f+".tsx").includes("The billing service is not answering"),f);
});
test("an empty list says who fills it, and every such sentence has its French",()=>{
 assert.match(cx("Kit.tsx"),/\{empty\(f\)&&<small id=\{id\(f\.k\)\+"-none"\}>\{f\.none\}<\/small>\}/);
 const words=cx("words.ts");
 for(const f of ["Books.tsx","Insurance.tsx"]){const said=[...cx(f).matchAll(/w\("((?:No |This insurer has no )[^"]*yet\.[^"]+)"\)|const NO_\w+="([^"]+)"/g)].map(m=>m[1]??m[2]);
  assert.ok(said.length>=2,f);for(const s of said)assert.ok(words.includes('"'+s+'":"'),s);}
});
test("each job is offered the insurance steps its rights allow",()=>{
 const of=permissions=>featureStatuses({insurance:{ok:true,permissions}});
 const finance=of(["m20:read","m20:settle","m20:auth_record","m20:payer_activate"]);
 const officer=of(["m20:read","m20:coverage","m20:cancel","m20:claim_prepare","m20:claim_validate","m20:settle","m20:appeal","m20:appeal_record"]);
 for(const r of ["coverAdd","insuranceCancel","claimPrepare","claimCheck","claimAppeal","appealAnswer"]){assert.equal(finance["read."+r],"role",r);assert.notEqual(officer["read."+r],"role",r);}
 assert.equal(officer["read.claimConfirm"],"role");assert.notEqual(finance["read.claimMoney"],"role");
 const page=cx("Insurance.tsx"),names=web("lib/app-shell/viewer-access.ts");
 for(const m of page.matchAll(/may\("(\w+)"\)/g)){assert.ok(names.includes('|"'+m[1]+'"'),m[1]);assert.ok(("read."+m[1]) in finance,m[1]);}
});
