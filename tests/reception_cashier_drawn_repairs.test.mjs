// Reception and cashier against the owner's drawings (22 Dec 2026): what the audit of the live screens found stays repaired.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),web=path.join(root,"apps/web");
const read=f=>readFileSync(path.join(web,"components",f),"utf8");
const ts=createRequire(path.join(web,"package.json"))("typescript");
/** One exported function of a source file, compiled alone with the values it uses. */
function only(file,start,end,names={}){
 const src=read(file),at=src.indexOf(start);assert.ok(at>=0,start);
 const js=ts.transpileModule(src.slice(at,src.indexOf(end,at)+end.length).replace(/export /g,""),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
 return new Function(...Object.keys(names),js+"\nreturn {"+[...js.matchAll(/(?:function|const) (\w+)/g)].map(m=>m[1]).filter(n=>names.want===undefined||n===names.want).join(",")+"};")(...Object.values(names));
}
test("the drawn menu decides the cashier's pages, whatever extra permissions the account holds",()=>{
 const {reportJob}=only("billing-and-cashier/DrawnPages.tsx","export function reportJob","\n}",{want:"reportJob"});
 const all=()=>true,cashier=["/workforce/billing/cashier-payment","/workforce/billing/billing-account?tab=reports"];
 assert.equal(reportJob(all,cashier),"C","a cashier account with more permissions still reads My own takings");
 assert.equal(reportJob(all,[...cashier,"/workforce/billing/billing-account?tab=approvals"]),"F");
 assert.equal(reportJob(all,[]),"F","without a drawn menu the permissions decide, as before");
 assert.equal(reportJob(p=>p==="m19:cashier",[]),"C");assert.equal(reportJob(()=>false,cashier),"B");
});
test("a point's department is read in words, in the reader's language, never as a code",()=>{
 const list=[{code:"SYNTHETIC_GENERAL_CLINIC",en:"General clinic",fr:"Médecine générale"}];
 const {departmentWord}=only("dashboards/office/ReceptionDesk.tsx","export function departmentWord","\n}",{want:"departmentWord",serviceWords:(d,l)=>"words:"+l+":"+d});
 assert.equal(departmentWord("SYNTHETIC_GENERAL_CLINIC","fr",list),"Médecine générale");
 assert.equal(departmentWord("general clinic","en",list),"General clinic");
 assert.equal(departmentWord("OTHER_CODE","en",list),"words:en:OTHER_CODE");
 assert.doesNotMatch(read("dashboards/office/ReceptionDesk.tsx"),/nameFr,p\.department\]|\?\?p\.department/,"no list falls back to the stored code");
});
test("cashier desk: My shift in the heading; a list being read never says it is empty",()=>{
 const desk=read("billing-and-cashier/cx/CashierDesk.tsx"),kit=read("billing-and-cashier/cx/Kit.tsx");
 assert.match(desk,/label=\{w\("My shift"\)\}[^\n]*flow\.go\("S07"\)/);assert.match(desk,/loading=\{unpaid\.loading\}/);
 assert.match(kit,/loading&&!rows\.length/);assert.match(kit,/w\("Loading…"\)/);
 for(const part of ["Discharge clearance","Other payment"])assert.ok(desk.includes(`title={w("${part}")}`),part+" is drawn and stays");
});
test("price list: a cashier sees no New item button; with the permission it is under More, never lost",()=>{
 const p=read("billing-and-cashier/cx/PriceListPage.tsx");
 assert.match(p,/\{canConfig&&\(!cashier\|\|headOpen==="newp"\)&&<Actions items=\{\[newItem\]\}/);
 assert.match(p,/\{canConfig&&cashier&&headOpen!=="newp"&&<PageMore always/);
});
test("receipts: the drawn chips, and Deposit or Refund approved only while such a receipt is in the list; no dollar sign",()=>{
 const r=read("billing-and-cashier/cx/ReceiptsRefunds.tsx");
 assert.match(r,/rows\.some\(p=>p\.isDeposit===true\)\?\["Deposit"\]/);
 for(const f of ["billing-and-cashier/cx/ReceiptsRefunds.tsx","billing-and-cashier/cx/Reports.tsx","dashboards/cashier/CashierHome.tsx"])assert.doesNotMatch(read(f),/<Receipt[ /]|,Receipt,/,f);
 assert.match(read("billing-and-cashier/cx/Reports.tsx"),/<Head icon=\{<ChartColumn\/>\}/);
});
test("homes: the hospital seal lies behind the cards, and the shell's own mark stays off",()=>{
 const parts=read("dashboards/cashier/FinanceHomeParts.tsx");
 assert.match(parts,/useHomeSeal\(\)/);assert.match(parts,/data-seal-home=/);
 for(const f of ["CashierHome","BillingOfficerHome","FinanceManagerHome"])assert.match(read(`dashboards/cashier/${f}.tsx`),/<HomePage name="/);
});
