/**
 * The stock desk after the launch test: a delivery is received on one screen and saved once, items are found by typing, a purchase requisition
 * takes as many lines as needed, the department head has Department stock in the menu and its two papers, the documents of Reports open the
 * right pages, the valuation shows a value, a gift and a loan name an item of the list, and stored purchase titles are said in French.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {itemsFound,itemName} from "../apps/web/components/stock-office/stock-item-search.ts";
import {valuation} from "../apps/web/components/stock-office/stock-valuation.ts";
import {purchaseTitle} from "../apps/web/components/stock-office/stock-words.ts";
import {STOCK_WIRES,FORM_FIELDS,FORM_RIGHT,DECIDES,RAISES,REQUISITION_LINES,itemIdentity,wireRequest} from "../apps/web/components/stock-office/stock-form-wiring.ts";
const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
const OFFICE="apps/web/components/stock-office/";
const pages=read(OFFICE+"StockDrawnPages.tsx");
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",C="33333333-3333-4333-8333-333333333333",D="44444444-4444-4444-8444-444444444444",CMD="55555555-5555-4555-8555-555555555555";

test("S3: a delivery of several lines is filled in on one screen and saved as one receipt with one command",()=>{
 const form=pages.slice(pages.indexOf("function ReceivingForm"),pages.indexOf("function useReleaseWords"));
 assert.match(form,/const multi = open\.length > 1/);
 assert.match(form,/data-receipt-lines=""/);
 // One post, one command, every filled line; a line whose "received" is empty is left out.
 assert.equal(form.split('"/receipts"').length-1,1);
 assert.match(form,/commandId: uuidV4\(\), receiptRef: vals\.receiptRef\.trim\(\),\s*lines: multi \? sent\.map\(/);
 assert.match(form,/filled: \(typed\.received \?\? ""\)\.trim\(\) !== ""/);
 assert.match(form,/const sent = rowsNow\.filter\(r => r\.filled\)/);
 // What is missing names its line; each box of a row is named with its line for a screen reader.
 assert.match(form,/lineWord\(x\.n\)/);assert.match(form,/aria-label=\{name\(what\)\}/);
 for(const k of ["received","accepted","lot","bin","expiry"])assert.ok(form.includes('box("'+k+'"'),k);
 assert.ok(!form.includes("css.tableWrap"));
});

test("S4: a stock item is found by typing its name or code, in the register forms and in receiving",()=>{
 const items=[{itemId:A,title:"Gloves, latex",titleFr:"Gants en latex",sku:"GLV-01"},{itemId:B,title:"Syringe 5 ml",sku:"SYR-05"},{itemId:C,title:"Éther",sku:"ETH-1"},{itemId:D,title:"Old gloves",sku:"X",retired:true},{title:"No id"}];
 assert.deepEqual(itemsFound(items,"glov").rows.map(r=>r.itemId),[A]);
 assert.deepEqual(itemsFound(items,"syr 5").rows.map(r=>r.itemId),[B]);
 assert.deepEqual(itemsFound(items,"ether").rows.map(r=>r.itemId),[C],"accents do not count");
 assert.deepEqual(itemsFound(items,"gants",true).rows.map(r=>r.itemId),[A]);assert.equal(itemName(items[0],true),"Gants en latex");
 assert.equal(itemsFound(items,"").rows.length,3);assert.equal(itemsFound(items,"zzz").rows.length,0);
 const many=Array.from({length:30},(_,i)=>({itemId:"id"+i,title:"Item "+String(i).padStart(2,"0"),sku:"S"+i}));
 assert.equal(itemsFound(many,"item").rows.length,20);assert.equal(itemsFound(many,"item").more,true);
 const picker=read(OFFICE+"StockItemPicker.tsx");
 assert.match(picker,/from "\.\.\/shared-pickers\/LiveBox"/);
 assert.match(pages,/f\.kind === "items" \? <StockItemPicker/);assert.match(pages,/id="receipt-stock-item"/);
 assert.ok(!pages.includes("{str(r.title)} · {str(r.sku)}</option>"),"no list of every item is left");
});

test("S5: a purchase requisition takes added lines; the contract and the service name them moreLines",()=>{
 const pr=STOCK_WIRES["purchase-requisitions/newpr"],base={item:A,packs:"2",price:"100",why:"low","$currency":"XAF"};
 const ask=more=>wireRequest(pr,"",{...base,...more},{},CMD);
 assert.deepEqual(ask({}).body,{stockItemId:A,packs:2,pricePerPackMinor:100,stockItemId2:null,packs2:null,pricePerPack2Minor:null,reason:"low",currency:"XAF",commandId:CMD});
 assert.deepEqual(ask({item2:B,packs2:"1",price2:"5",item3:C,packs3:"4",price3:"7",item4:D,packs4:"9",price4:"0"}).body.moreLines,
  [{stockItemId:C,packs:4,pricePerPackMinor:7},{stockItemId:D,packs:9,pricePerPackMinor:0}]);
 // The second line left empty: the third takes its place, so the service never gets further lines without a second item.
 const moved=ask({item2:"",packs2:"",price2:"",item3:C,packs3:"4",price3:"7"}).body;
 assert.equal(moved.stockItemId2,C);assert.equal(moved.packs2,4);assert.ok(!("moreLines" in moved));
 assert.ok(!("moreLines" in ask({item2:B,packs2:"1",price2:"5",item3:"",packs3:"",price3:""}).body),"an empty line is not sent");
 assert.equal(ask({item2:B,packs2:"1",price2:"5",item3:C,packs3:"",price3:"7"}),"fields_required");
 assert.equal(ask({item2:B,packs2:"1",price2:"5",item3:A,packs3:"1",price3:"7"}),"item_on_two_lines");
 assert.equal(ask({item2:B,packs2:"1",price2:"5",item3:C,packs3:"1",price3:"7.5"}),"unread:price3");
 assert.equal(REQUISITION_LINES,50);
 const spec=JSON.parse(read("contracts/openapi/medicuria-operations-m21-procurement-forms-v1.json")).components.schemas.RequisitionRequest;
 assert.equal(spec.properties.moreLines.maxItems,48);assert.deepEqual(spec.properties.moreLines.items.required,["stockItemId","packs","pricePerPackMinor"]);
 assert.ok(!spec.required.includes("moreLines"));
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/ProcurementFormsService.java");
 assert.match(java,/public record RequisitionLine\(UUID stockItemId, Long packs, Long pricePerPackMinor\)/);
 assert.match(java,/List<RequisitionLine> moreLines, UUID commandId\)/);
 assert.match(java,/if \(more\.size\(\) > 48\) throw new WorkflowViolation\("invalid_lines"\)/);
 const forms=read(OFFICE+"StockDrawnForms.tsx");
 assert.match(forms,/data-requisition-lines=""/);assert.ok(forms.includes('"Ajouter une ligne":"Add line"'));assert.match(forms,/notice=\{lineButtons\}/);
});

test("S7: the department head's menu has Department stock, with an icon the shell knows",()=>{
 const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json")).drawn.R29D,all=nav.sections.flatMap(s=>s.items);
 const line=all.find(i=>i.href==="/workforce/stock-requests/department-stock");
 assert.deepEqual(line,{en:"Department stock",fr:"Stock du service",icon:"Box",href:"/workforce/stock-requests/department-stock",area:"M22"});
 assert.equal(all.filter(i=>i.href===line.href).length,1);
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.match(shell.slice(shell.indexOf("DRAWN_ICONS")),/\bBox\b/);
});

test("S8: Department stock prints its list and its book through the one print engine",()=>{
 const d=read("apps/web/components/stock-requests/DepartmentStock.tsx");
 assert.match(d,/import \{printStockList\} from "\.\.\/stock-office\/StockHeadActions"/);
 assert.match(d,/data-department-stock-print-list/);assert.match(d,/data-department-stock-print-book/);
 assert.ok(d.includes('list:"Print list"')&&d.includes('list:"Imprimer la liste"')&&d.includes('book:"Print book"')&&d.includes('book:"Imprimer le livre"'));
 assert.match(d,/cols:\[w\.article,p\.unit,w\.holding,p\.level,p\.mark\]/);
 // The book is read to its end before it is printed; a paper that is not whole says so.
 assert.match(d,/getDepartmentBook\(unit,\{itemKey:article,offset:lines\.length\}\)/);assert.match(d,/note:whole\?undefined:p\.notAll\(lines\.length\)/);
 assert.ok(!/window\.print\(/.test(d));
});

test("S10: Edit item corrects the name and the category by their own step, with the version it read",()=>{
 const note=FORM_FIELDS["items/edititem"].note;
 assert.match(note[0],/code of an item never changes/);assert.match(note[1],/ne change jamais/);
 const row={title:"Gloves",stockClass:"GENERAL_SUPPLIES",itemVersion:4};
 // Nothing changed: nothing is sent.
 assert.equal(itemIdentity({n:"Gloves",cs:"GENERAL_SUPPLIES"},row),null);assert.equal(itemIdentity({},row),null);
 assert.deepEqual(itemIdentity({n:"  Gloves   size 8 ",cs:"GENERAL_SUPPLIES"},row),{title:"Gloves size 8",stockClass:"GENERAL_SUPPLIES",expectedVersion:4,confirmSimilarName:false});
 assert.deepEqual(itemIdentity({n:"Gloves",cs:"HOUSEKEEPING",same:"1"},row),{title:"Gloves",stockClass:"HOUSEKEEPING",expectedVersion:4,confirmSimilarName:true});
 // Without the version that was read nothing is sent: a change is never written over somebody else's.
 assert.equal(itemIdentity({n:"Other"},{title:"Gloves",stockClass:"GENERAL_SUPPLIES"}),"item_not_read");
 assert.equal(STOCK_WIRES["items/edititem"].prefill({title:"Gloves",stockClass:"HOUSEKEEPING"}).n,"Gloves");
 const forms=read(OFFICE+"StockDrawnForms.tsx");
 assert.match(forms,/OFFICE_ITEMS\+wid\+"\/identity"/);assert.match(forms,/stale_version:\[/);
 const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
 assert.ok(proxy.includes('"^M22/stores/office/items/"+uuid+"/identity$"'));
 const contract=JSON.parse(read("contracts/openapi/medicuria-operations-m22-stores-v1.json")).paths["/api/v1/operations/M22/stores/office/items/{itemId}/identity"].post;
 assert.equal(contract["x-required-permission"],"m22:reorder");
 assert.deepEqual(contract.requestBody.content["application/json"].schema.required,["title","stockClass","expectedVersion","commandId"]);
});

test("Who may decide is the hospital's pick of jobs: three settings, asked of the service, never an on/off switch",()=>{
 const settings=JSON.parse(read("registers/facility-settings.d/stock-approvers.json"));
 assert.deepEqual(settings.map(s=>[s.module,s.key,s.type,s.default]),[["M22","stock_decision_approvers","TEXT","STORES_MANAGER,FINANCE_MANAGER"],
  ["M22","stock_month_approvers","TEXT","STORES_MANAGER,FINANCE_MANAGER"],["M21","stock_requisition_jobs","TEXT","STORES_MANAGER,PROCUREMENT_OFFICER,PHARMACY_TECHNICIAN"]]);
 for(const s of settings)for(const k of ["labelEn","labelFr","helpEn","helpFr","allowed","allowedFr","basis"])assert.ok(String(s[k]).length>10,s.key+" "+k);
 const built=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));
 const list=Array.isArray(built)?built:built.settings;
 for(const s of settings){const b=list.find(x=>x.key===s.key&&x.module===s.module);assert.ok(b,s.key);assert.ok(Array.isArray(b.topic),s.key+" has a topic");}
 // The service reads the pick; the job comes from the verified rights and nothing of the request.
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/StockApprovers.java");
 assert.match(java,/OpeningStockService\.leaderJobs\(/);assert.match(java,/FacilitySettings\.storedOrDefault\(/);assert.match(java,/capability_denied/);
 const office=read("services/operations-core/src/main/java/org/medicuria/operations/StockOfficeService.java");
 assert.ok(office.split("StockApprovers.decider(store, jdbc, who, StockApprovers.DECISION)").length-1>=9);
 assert.equal(office.split("StockApprovers.decider(store, jdbc, who, StockApprovers.MONTH)").length-1,2);
 // The pages ask the service; the three questions are not rights of the catalogue.
 const who=read(OFFICE+"stock-who-may.ts");
 assert.match(who,/"M22\/stores\/office\/who-may"/);
 assert.equal(FORM_RIGHT["stock-counts/countok"],DECIDES);assert.equal(FORM_RIGHT["adjustments/adjok"],DECIDES);assert.equal(FORM_RIGHT["adjustments/adjno"],DECIDES);
 assert.equal(FORM_RIGHT["purchase-requisitions/newpr"],RAISES);
 assert.ok(read("apps/web/app/api/operations/proxy/[...segments]/route.ts").includes("who-may$/"));
 const doc=JSON.parse(read("contracts/openapi/medicuria-operations-m22-stores-v1.json")).paths;
 assert.ok(doc["/api/v1/operations/M22/stores/office/who-may"].get);
 assert.match(doc["/api/v1/operations/M22/stores/office/periods/sign"].post["x-required-permission"],/stock_month_approvers/);
 assert.match(doc["/api/v1/operations/M22/stores/office/donations/{donationId}/decision"].post["x-required-permission"],/stock_decision_approvers/);
});

test("The approval queue lists gifts, loans and months to sign, and the menus lead to them",()=>{
 const queue=read("apps/web/components/stores/StockApprovalQueue.tsx");
 for(const k of ["DONATION","LOAN","PERIOD"])assert.ok(queue.includes(k+':"'),k);
 assert.match(queue,/Mois à signer/);assert.match(queue,/\/workforce\/stores\/donations/);assert.match(queue,/\/workforce\/stores\/period-close/);
 const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));
 const hrefs=k=>nav.drawn[k].sections.flatMap(s=>s.items.map(i=>i.href));
 for(const h of ["approval-queue","donations","returns","period-close","loans-and-consignment","opening-stock"])assert.ok(hrefs("R29M").includes("/workforce/stores/"+h),"stores manager: "+h);
 for(const k of ["R28","R29"])assert.ok(hrefs(k).includes("/workforce/stores/opening-stock"),k);
 // The director and the administrator may be picked without holding m22:read: the line opens on the right that tells their job.
 assert.deepEqual(nav.permissions["/workforce/stores/opening-stock"],["operations","m22:read","m22:adjust","m22:disposal_approve","m22:settings_manage"]);
});

test("A refused line of a delivery is named; the usage report takes a month",()=>{
 const form=pages.slice(pages.indexOf("function ReceivingForm"),pages.indexOf("function useReleaseWords"));
 assert.match(form,/setProblemLine\(e instanceof OperationsError && e\.line \? e\.line : null\)/);assert.match(form,/lineWord\(problemLine\)/);
 const api=read("apps/web/lib/facility-configuration/api.ts");assert.match(api,/error\.line=line/);
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/ProcurementService.java");
 assert.equal(java.split("throw ofLine(e,l,several)").length-1,2);
 const tabs=read(OFFICE+"StockReportTabs.tsx");
 assert.match(tabs,/"\?month="\+month/);assert.match(tabs,/data-stock-report-month/);assert.ok(!tabs.includes("cannot be changed here yet"));
 const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");assert.match(proxy,/keys:\["month"\]/);
 const rep=JSON.parse(read("contracts/openapi/medicuria-operations-m22-stores-v1.json")).paths["/api/v1/operations/M22/stores/office/reports/{tab}"].get;
 assert.ok(rep.parameters.some(p=>p.name==="month"&&p.in==="query"));
});

test("S11 and S12: a return opens its own record; the documents of Reports open the right pages",()=>{
 assert.ok(!pages.includes('detailHref: () => "/workforce/stores/stock-transfer-and-return"'));
 assert.match(pages,/"Goods receipt note", lang === "fr" \? "Par réception" : "Per receipt", "\/workforce\/stores\/receiving-queue"\]/);
 assert.match(pages,/"Stock card", lang === "fr" \? "Par article" : "Per item", "\/workforce\/stores\/items"\]/);
});

test("S13: the stock valuation shows quantity, unit cost, value and a total for each currency, never a zero for a cost that is missing",()=>{
 const v=valuation([
  {itemId:A,title:"Gloves",sku:"G",issueUnit:"box",onHand:10,weightedAvgMinor:"250.5",stockValueMinor:"2505",costCurrency:"XAF"},
  {itemId:B,title:"Syringe",sku:"S",onHand:4,weightedAvgMinor:null,stockValueMinor:null,costCurrency:null},
  {itemId:C,title:"Masks",sku:"M",onHand:2,weightedAvgMinor:"3",stockValueMinor:"6",costCurrency:"EUR",batchesWithoutCost:1},
  {itemId:D,title:"Empty",sku:"E",onHand:0,weightedAvgMinor:"3",stockValueMinor:null,costCurrency:"XAF"}],false);
 assert.deepEqual(v.lines.map(l=>l.name),["Gloves","Masks","Syringe"]);
 assert.equal(v.lines[2].valueMinor,null);assert.equal(v.lines[2].unitCostMinor,null);
 assert.deepEqual(v.totals,[{currency:"XAF",minor:2505},{currency:"EUR",minor:6}]);
 assert.equal(v.unpriced,1);assert.equal(v.partly,1);
 const sheet=read(OFFICE+"StockValuation.tsx");
 assert.match(sheet,/wholeList\(get,"M22\/stores\/office\/items-overview"/);assert.match(sheet,/printStockList\(/);
 assert.ok(sheet.includes("This does not mean the stock is worth nothing.")&&sheet.includes("Cela ne signifie pas que le stock vaut zéro."));
 assert.match(pages,/sheet === "valuation" \? <StockValuationSheet/);
});

test("S15: a gift and a loan name an item of the list, with its batch and its bin",()=>{
 const from=pages.indexOf(" donations: {fields"),forms=pages.slice(from,pages.indexOf("commandId: uuidV4()}} : null},",pages.indexOf('"loans-and-consignment": {fields',from)));
 assert.equal(forms.split('{key: "itemId", label: ["Item", "Article"], kind: "items"}').length-1,2);
 assert.ok(!forms.includes('{key: "itemTitle"'));
 assert.match(forms,/OFFICE \+ "donations", body: \{donor: v\.donor\.trim\(\), itemId: v\.itemId, itemTitle:/);
 assert.match(forms,/OFFICE \+ "loans", body: \{kind: v\.kind \|\| "LEND", counterparty: v\.counterparty\.trim\(\), itemId: v\.itemId, itemTitle:/);
 assert.match(forms,/lot: v\.lot\.trim\(\) \|\| null, bin: v\.bin\.trim\(\) \|\| null/);
 const spec=JSON.parse(read("contracts/openapi/medicuria-operations-m22-stores-v1.json")).paths;
 for(const p of ["donations","loans"]){const props=spec["/api/v1/operations/M22/stores/office/"+p].post.requestBody.content["application/json"].schema.properties;for(const k of ["itemId","lot","bin"])assert.ok(props[k],p+" "+k);}
});

test("S16 and S17: the usage period is written in dates; stored purchase titles are said in French",()=>{
 const tabs=read(OFFICE+"StockReportTabs.tsx");
 assert.match(tabs,/Issues from \$\{dayWord\(firstOfLast\)\} to \$\{today\}/);assert.match(tabs,/Sorties du \$\{dayWord\(firstOfLast\)\} au \$\{today\}/);
 assert.equal(purchaseTitle("Reorder: 3 item(s) below reorder level","fr"),"Réapprovisionnement : 3 articles sous le seuil de commande");
 assert.equal(purchaseTitle("Reorder: 1 item(s) below reorder level","en"),"Reorder: 1 item below reorder level");
 assert.equal(purchaseTitle("Requisition: Gloves +2","fr"),"Demande d’achat : Gloves +2");assert.equal(purchaseTitle("Requisition: Gloves +2","en"),"Requisition: Gloves +2");
 assert.equal(purchaseTitle("Anything else","fr"),"Anything else");assert.equal(purchaseTitle(null,"fr"),"");
 assert.ok(pages.split("purchaseTitle(r.title, lang)").length-1>=5);
});
