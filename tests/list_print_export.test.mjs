// 22 December 2026 (owner): the pharmacy sees every medicine and prints or exports the list on the letterhead; the store's items and the price list too.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {allPages} from "../apps/web/lib/all-pages.ts";
import {amountOf,csvOf,pageOf,separatorFor} from "../apps/web/lib/list-output.ts";
import {dispensePrices,genericOf,inPick,medicineRows,medicineTable,quantityText,searchText,stockValue} from "../apps/web/lib/pharmacy/medicine-list.ts";
import {isAllowed} from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";
import {atReorder,inItemPick,itemTable} from "../apps/web/lib/stock-requests/item-list.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");

const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",C="33333333-3333-4333-8333-333333333333",D="44444444-4444-4444-8444-444444444444";
const entries=[{id:A,code:"MED-1",name:"Alpha 500mg",form:"B/10"},{id:B,code:"SHARED",name:"Beta",form:"TAB/1"},{id:C,code:"SHARED",name:"Gamma",form:"AMP/1"},{id:D,code:"MED-4",name:"Délta",form:""}];
const batch=(productCode,onHand,o={})=>({batchId:"b"+Math.random(),productCode,unit:"box",status:"ACTIVE",expiryDate:"2028-01-01",onHand:String(onHand),reserved:"0",...o});
const rows=(batches,o={})=>medicineRows({entries,batches,references:[],prices:null,today:"2026-12-22",expiresSoon:d=>d<="2027-03-22",nameOf:c=>"Code "+c,...o});
const one=(list,name)=>list.find(r=>r.name===name);

test("a list longer than one answer is read to its end, and an older service that repeats a page ends it",async()=>{
 const all=Array.from({length:312},(_,i)=>({id:String(i)})),asked=[];
 const got=await allPages(async(o,l)=>{asked.push(o);return all.slice(o,o+l);},r=>r.id,100);
 assert.equal(got.length,312);assert.deepEqual(asked,[0,100,200,300]);
 let calls=0;assert.equal((await allPages(async()=>{calls++;return all.slice(0,100);},r=>r.id,100)).length,100);assert.equal(calls,2);
 await assert.rejects(allPages(async o=>{if(o)throw new Error("down");return all.slice(0,100);},r=>r.id,100),/down/,"never half a list as if it were whole");
});
test("every medicine has a line, with or without stock, and stock of no listed medicine keeps its own",()=>{
 const list=rows([batch("MED-1",5),batch(B.toUpperCase(),2),batch("SHARED",7),batch("OLD-9",1)]);
 assert.equal(list.length,6);
 assert.equal(one(list,"Délta").state,"Out of stock");assert.equal(quantityText(one(list,"Délta").total),"0");
 assert.deepEqual(one(list,"Beta").available,{box:2});assert.deepEqual(one(list,"Gamma").available,{},"a shared code is not guessed");
 assert.deepEqual(one(list,"Code SHARED").total,{box:7});assert.equal(one(list,"Code OLD-9").listed,false);
 assert.equal(one(list,"Beta").ref,B);assert.equal(one(list,"Alpha 500mg").ref,"MED-1");
});
test("available, total, expired and nearest expiry are kept apart, unit by unit",()=>{
 const r=one(rows([batch("MED-1",10,{reserved:"3"}),batch("MED-1",4,{expiryDate:"2026-12-22"}),batch("MED-1",6,{status:"QUARANTINED",expiryDate:"2027-02-01"}),batch("MED-1",30,{unit:"tablet"})]),"Alpha 500mg");
 assert.deepEqual(r.available,{box:7,tablet:30});assert.deepEqual(r.total,{box:20,tablet:30});assert.deepEqual(r.expired,{box:4,tablet:0});
 assert.equal(r.nearest,"2027-02-01");assert.equal(r.state,"Expiring");assert.equal(quantityText(r.available),"7 box + 30 tablet");assert.equal(quantityText({TABLET:94,UNIT:37},true,"en"),"94 tablets + 37 units","on the page the unit is a word");assert.equal(quantityText({TABLET:94,UNIT:37},true,"fr"),"94 comprimés + 37 unités");
 assert.equal(one(rows([batch("MED-1",4,{expiryDate:"2026-01-01"})]),"Alpha 500mg").state,"Expired");
});
test("the choices of the print: in stock, expired or expiring, at or below the reorder level",()=>{
 const references=[{productCode:"MED-1",reorderLevel:"10",medicineClass:"Class one",strength:"500 mg"},{productCode:"MED-4",reorderLevel:"1"}];
 const list=rows([batch("MED-1",10),batch(B,3,{expiryDate:"2027-01-10"})],{references}),names=p=>list.filter(r=>inPick(r,p)).map(r=>r.name);
 assert.equal(names("all").length,4);assert.deepEqual(names("stock"),["Alpha 500mg","Beta"]);assert.deepEqual(names("expiry"),["Beta"]);
 assert.deepEqual(names("reorder"),["Alpha 500mg","Délta"],"a medicine with a level and no batch is short too");
 assert.equal(one(list,"Alpha 500mg").medicineClass,"Class one");assert.match(searchText(one(list,"Délta")),/delta/);assert.equal(genericOf("Alpha 500mg"),"Alpha");
});
test("a price column only when asked, from billing's prices in force, by code or entry id",()=>{
 const money=(m,c)=>amountOf(m,c),prices=dispensePrices([{productCode:"med-1",amountMinor:1500,currency:"XAF"},{productCode:"MED-1",amountMinor:1400,currency:"XAF"},{productCode:C,amountMinor:200,currency:"XAF"},{productCode:"SHARED",amountMinor:300,currency:"XAF"}],money);
 const list=rows([],{prices});
 assert.equal(one(list,"Alpha 500mg").price.amount,"1500");assert.equal(one(list,"Gamma").price.amount,"200");assert.equal(one(list,"Beta").price,null);assert.equal(one(list,"Délta").price,null);
 const table=o=>medicineTable({rows:list,lang:"en",word:x=>x,form:x=>x,day:x=>x,...o});
 assert.ok(!table({priced:false}).head.includes("Price"));
 const file=table({priced:true,file:true});assert.equal(file.rows[0][file.head.indexOf("Price")],"1500");assert.equal(file.rows[0][file.head.indexOf("Currency")],"XAF");
 for(const t of [table({priced:true}),file,medicineTable({rows:list,priced:true,lang:"fr",word:x=>x,form:x=>x,day:x=>x})])for(const r of t.rows)assert.equal(r.length,t.head.length);
});
test("the store's items: out of use, without stock and at the reorder point",()=>{
 const items=[{sku:"S1",title:"Gloves",titleFr:"Gants",unit:"box",available:0,onHand:2,reorderPoint:5,stockValueMinor:300,costCurrency:"XAF"},{sku:"S2",title:"Gauze",available:9,reorderPoint:null},{sku:"S3",title:"Old",available:1,reorderPoint:5,retired:true}];
 assert.deepEqual(items.map(atReorder),[true,false,false]);assert.equal(items.filter(r=>inItemPick(r,"stock")).length,2);
 const t=itemTable({rows:items,valued:true,file:true,lang:"fr",money:(m,c)=>amountOf(m,c)});
 assert.equal(t.rows[0][1],"Gants");assert.equal(t.rows[0].at(-2),"300");assert.equal(t.rows[1].at(-2),"");assert.equal(t.rows[2][9],"Inactif");for(const r of t.rows)assert.equal(r.length,t.head.length);
});
test("the file keeps a formula as text and the page says which rows it shows",()=>{
 assert.equal(csvOf(["a"],[["=1+1"]],separatorFor("fr")),'\uFEFF"a"\r\n"\'=1+1"');assert.equal(separatorFor("fr"),";");
 assert.deepEqual(pageOf([1,2,3],1,2),{rows:[3],page:1,pages:2,from:3,to:3});
});
test("the pages offer the print and the export, with one shared panel and the one print preview",()=>{
 const out=read("apps/web/components/print/ListOutput.tsx");assert.match(out,/printDocument\(docFromList\(/);assert.match(out,/csvOf\(/);
 for(const [f,kind] of [["lab/LabTestListOutput.tsx","LAB_TEST_LIST"],["pharmacy/drawn/MedicineList.tsx","MEDICINE_LIST"],["stock-office/StockItemsOutput.tsx","STOCK_ITEM_LIST"]]){
  const src=read("apps/web/components/"+f);assert.match(src,/<ListOutput/,f);assert.ok(src.includes('documentKind="'+kind+'"'),f);}
 const list=read("apps/web/components/pharmacy/drawn/MedicineList.tsx");
 assert.match(list,/useMayRead\("medicinePrices"\)/,"prices are asked only with the right to read them");
 assert.equal(isAllowed("GET","medicine-prices"),true);assert.equal(isAllowed("POST","medicine-prices"),false);
 const grants=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>/^(?:pharmacist|pharmtech)\|operations\|/.test(l));
 assert.equal(grants.length,2,"one row for each persona");for(const g of grants)assert.deepEqual(g.split("|")[3].split(",").filter(p=>p.startsWith("m19:")),["m19:medicine_price_read","m19:counter_sale"],"medicine prices, the sale at the counter and nothing else of billing");
 assert.match(read("apps/web/components/billing-and-cashier/PriceListPrint.tsx"),/csvOf\(/);
 const api=read("apps/web/lib/stock-requests/api.ts");assert.doesNotMatch(api,/LIST_LIMIT/);assert.equal((api.match(/whole</g)||[]).length,4);
});

test("the value of a batch is its packs at the selling price; stock in tablets is never priced per box",()=>{
 const same=c=>({ID1:"Alpha",A1:"Alpha",B1:"Beta"})[c]??c,batch=(batchId,productCode,unit,onHand)=>({batchId,productCode,unit,onHand});
 const v=stockValue([batch("x","ID1","UNIT","40.0000"),batch("y","A1","TABLET","94"),batch("z","B1","UNIT","2")],[{productCode:"A1",amountMinor:50,currency:"XAF"},{productCode:"A1",amountMinor:10,currency:"XAF"}],same);
 assert.deepEqual(v.of.get("x"),{minor:2000,currency:"XAF"});assert.equal(v.of.has("y"),false);assert.equal(v.total.get("XAF"),2000);assert.equal(v.unpriced,2);
});
