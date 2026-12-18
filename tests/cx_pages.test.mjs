// The drawn cashier, billing officer and finance manager pages (apps/web/components/billing-and-cashier/cx, 13 Dec 2026): the drawing's own CSS,
// every drawn word in French, money only added (POST), nobody deciding their own request, and the drawn page as the only UI on its route.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync,readdirSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const dir=path.join(root,"apps/web/components/billing-and-cashier/cx");
const read=f=>readFileSync(path.join(dir,f),"utf8");
const pages=readdirSync(dir).filter(f=>f.endsWith(".tsx"));

test("every drawn word has its French",()=>{
 const words=read("words.ts");
 const fr=new Set([...words.matchAll(/^\s*"((?:[^"\\]|\\.)*)":"/gm)].map(m=>m[1]));
 for(const line of words.split("\n"))for(const m of line.matchAll(/,"((?:[^"\\]|\\.)*)":"/g))fr.add(m[1]);
 const missing=[];
 for(const f of pages)for(const m of read(f).matchAll(/\bw\("((?:[^"\\]|\\.)*)"\)/g))if(!fr.has(m[1]))missing.push(f+": "+m[1]);
 assert.deepEqual(missing,[]);
});
test("the drawing's own sheet (through Dw1) is the only styling of the drawn pages; the app adds only its overrides",()=>{
 for(const f of pages){const s=read(f);
  assert.doesNotMatch(s,/drawn\.module\.css|DrawnKit|styles\.\w+/,f+" uses old styling");
  if(f!=="Kit.tsx")assert.doesNotMatch(s,/style=\{\{(?!color:"var\(--muted\)")/,f+" has inline styling beyond the drawn muted text (chart sizes in Kit.tsx are data)");}
 const kit=read("Kit.tsx");
 assert.match(kit,/import \{Dw1\} from "\.\.\/\.\.\/drawn\/Dw1";/);assert.match(kit,/<Dw1>/);
 assert.ok(!existsSync(path.join(dir,"cx.module.css")),"the module copy of the drawing's CSS is gone");
 const sheet=readFileSync(path.join(root,"apps/web/styles/drawn/1-cashier-billing-finance.css"),"utf8");
 for(const sel of [".dw-1 .cx-head",".dw-1 .cx-kpi",".dw-1 .cx-chips",".dw-1 .cx-panel","#cx-preview .pv-bar"])assert.ok(sheet.includes(sel),sel);
 const css=read("cx-overrides.css");
 for(const sel of [".dw-1 .cx-chips button",".dw-1 #cx-preview",".dw-1 .mcv-bar"])assert.ok(css.includes(sel),sel);
 assert.doesNotMatch(css,/box-shadow:(?!none)/,"flat: no shadows");
});
test("money is only added: payments, refunds, shifts and decisions are POSTs; nothing edits or deletes",()=>{
 for(const f of pages)assert.doesNotMatch(read(f),/"(PUT|PATCH|DELETE)"/,f);
 const desk=read("CashierDesk.tsx"),rr=read("ReceiptsRefunds.tsx"),sh=read("MyShift.tsx"),ap=read("Approvals.tsx");
 assert.match(desk,/call<Row>\("POST","payments",/);assert.match(desk,/"payments\/batch"/);
 assert.match(rr,/"payments\/"\+str\(p\.paymentId\)\+"\/refunds"/);assert.match(rr,/"refunds\/"\+str\(refund\.refundId\)\+"\/settle"/);
 assert.match(sh,/"shifts\/"\+str\(current\?\.shiftId\)\+"\/close"/);assert.match(sh,/expectedVersion/);
 assert.match(ap,/r\.path\+"\/decision"/);
});
test("nobody decides their own request; a refusal needs its reason",()=>{
 const ap=read("Approvals.tsx");
 assert.match(ap,/const mine=r\.requestedByMe===true\|\|r\.capturedByMe===true/);assert.match(ap,/disabled:mine\?w\("You asked for it: another person decides\."\)/);
 assert.match(ap,/if\(v\.d==="REJECT"&&!v\.n\?\.trim\(\)\)return w\("Give the reason for refusing"\)/);
 const pl=read("PriceListPage.tsx");assert.match(pl,/disabled=\{r\.proposedByMe===true\|\|!flow\.can\("m19:config_approve"\)\}/);
});
test("the drawn page is the only UI on its route for the drawn jobs; the old Price list, Reports and Help are deleted",()=>{
 const bench=readFileSync(path.join(dir,"../BillingWorkbench.tsx"),"utf8");
 assert.match(bench,/S04:CashierDesk,S05:ReceiptsRefunds,S06:ReceiptsRefunds,S07:MyShift,verify:CheckDocument,prices:PriceListPage,reports:DrawnReports,help:DrawnHelp,approvals:DrawnApprovals/);
 assert.match(bench,/if\(DrawnPage\)return <BillingFlow\.Provider value=\{flow\}><DrawnPage\/><\/BillingFlow\.Provider>;/);
 for(const x of ["<PriceList/>","<ReportsScreen/>","<HelpScreen/>","<PriceInsight/>"])assert.ok(!bench.includes(x),x);
 const sc=readFileSync(path.join(dir,"../Screens.tsx"),"utf8");assert.doesNotMatch(sc,/export function PriceList\(/);
 const dp=readFileSync(path.join(dir,"../DrawnPages.tsx"),"utf8");assert.doesNotMatch(dp,/export function (ReportsScreen|HelpScreen)/);
});
test("a drawn control without a backend stays drawn, disabled, with its reason for screen readers",()=>{
 const kit=read("Kit.tsx");assert.match(kit,/aria-describedby/);
 assert.match(read("CashierDesk.tsx"),/discount-requests/,"whole-bill discount is wired to the billing service");
 assert.match(read("MyShift.tsx"),/BANK_DEPOSIT/,"deposit to bank is wired to the ledger transfers");
});
