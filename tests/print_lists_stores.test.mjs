// 23 December 2026 (owner): every stores list is printed on the letterhead. Answers as StockOfficeService, StockControlService, ProcurementOfficeService and StockRequestService give them.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as L from "../apps/web/lib/print-lists/stores.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const clock={zone:"Africa/Douala",format:{dateFormat:"DD/MM/YYYY",timeFormat:"24H"},now:Date.parse("2026-12-23T10:00:00Z")};
const ID=k=>"1111111"+k+"-1111-4111-8111-111111111111",text=c=>c===null||c===undefined?null:typeof c==="object"?c.text:c;
const row=(sheet,sec,i=0)=>sheet.sections[sec].rows[i].map(text),heads=(sheet,l=0)=>sheet.cols.map(c=>c.label[l]),fact=(sheet,k)=>sheet.facts.find(f=>f[0]===k)?.[1];
const plain=v=>typeof v==="string"?v.replace(/[\u202f\u00a0]/g," "):v;
const item=(k,o={})=>({itemId:ID(k),sku:"GEN-00"+k,title:"Item "+k,unit:"piece",stockClass:"GENERAL_SUPPLIES",coldChain:null,controlled:null,status:"RELEASED",retired:false,onHand:0,reserved:0,held:0,available:0,
 reorderPoint:null,maxLevel:null,titleFr:null,purchaseUnit:null,issueUnit:null,packFactor:null,barcode:null,storageCondition:null,weightedAvgMinor:null,costCurrency:null,stockValueMinor:"0",...o});
const items=[item(1,{title:"Paper A4",titleFr:"Papier A4",stockClass:"STATIONERY",onHand:50,reserved:5,held:0,available:45,reorderPoint:10,weightedAvgMinor:"2500.00",costCurrency:"XAF",stockValueMinor:"112500",purchaseUnit:"carton",packFactor:"5",barcode:"600123"}),
 item(2,{title:"Éponge",available:0,reorderPoint:4}),item(3,{title:"Bucket",onHand:3,available:3,reorderPoint:3}),item(4,{title:"Abacus",retired:true}),item(5,{title:"Zinc plate",onHand:1,available:1,coldChain:"true",stockClass:null})];
const balance=(k,o={})=>({itemId:ID(k),sku:"GEN-00"+k,title:items[k-1].title,stockClass:items[k-1].stockClass??"GENERAL_SUPPLIES",lot:"L"+k,bin:"A-0"+k,onShelf:3,reserved:0,held:0,ledgerNet:3,expiryDate:null,...o});
const balances=[balance(1,{onShelf:50,reserved:5,expiryDate:"2026-12-01"}),balance(3,{expiryDate:"2027-01-15"}),balance(5,{onShelf:1}),balance(2,{onShelf:0})];
const bins=[{bin:"A-01",store:"Main store"},{bin:"A-03",store:"Annex"}];

test("a list is read to its last page, a row that moved to the next page is kept once",async()=>{
 const all=Array.from({length:1130},(_,i)=>({itemId:String(i)})),asked=[];
 const get=async p=>{asked.push(p);const o=Number(/offset=(\d+)/.exec(p)?.[1]??0);return all.slice(o?o-1:0,(o?o-1:0)+200);};
 const rows=await L.wholeList(get,"x?scope=queue",r=>r.itemId);
 assert.equal(rows.length,1130);assert.equal(asked[0],"x?scope=queue&limit=200");assert.ok(asked.includes("x?scope=queue&limit=200&offset=800"));
 await assert.rejects(L.wholeList(async p=>{if(p.includes("offset=400"))throw new Error("unavailable");return all.slice(0,200);},"x",r=>r.itemId),"a page that fails stops the list");
 let pages=0;await L.wholeList(async()=>{pages++;return all.slice(0,200).map((r,i)=>({itemId:pages+"-"+i}));},"x",r=>r.itemId,()=>true);
 assert.equal(pages,1,"a month that is behind us ends the reading");
});
test("all stock: categories, French names and accents, unknown value left empty, total of the recorded values",()=>{
 const en=L.stockSheet(items,balances,bins,"en",clock),fr=L.stockSheet(items,balances,bins,"fr",clock);
 assert.deepEqual(heads(en),["Code","Item","Unit","Quantity","Reserved","On hold","Available","Minimum","Location","Value of stock on hand","State"]);
 assert.deepEqual(en.sections.map(s=>s.title),["General supplies","Stationery"]);assert.deepEqual(fr.sections.map(s=>s.title),["Fournitures générales","Papeterie"]);
 assert.deepEqual(en.sections[0].rows.map(r=>r[1]),["Bucket","Éponge","Zinc plate"]);
 assert.deepEqual(row(en,1),["GEN-001","Paper A4","piece",50,5,0,"45",10,"Main store: A-01","112\u202f500\u00a0XAF","In stock"]);
 assert.deepEqual(row(en,0,1).slice(6),["0",4,null,null,"Out of stock"]);assert.equal(text(fr.sections[0].rows[0][10]),"Stock bas");
 assert.equal(fr.sections[1].rows[0][1],"Papier A4");assert.equal(fact(en,"Value of stock on hand"),"112\u202f500\u00a0XAF");
 assert.ok(en.notes.some(x=>x.includes("not in the total value: 2 item(s)")));assert.ok(en.notes.some(x=>x.includes("not printed: 1")));
 const bare=L.stockSheet(items.map(r=>({...r,weightedAvgMinor:null,costCurrency:null})),null,null,"en",clock);
 assert.ok(!heads(bare).includes("Value of stock on hand"));assert.ok(bare.notes.some(x=>x.includes("locations could not be read")));
 const two=L.stockSheet([items[0],item(6,{available:1,weightedAvgMinor:"150",costCurrency:"EUR",stockValueMinor:"150"})],[],[],"en",clock);
 assert.equal(fact(two,"Value of stock on hand"),"1.50\u00a0EUR · 112\u202f500\u00a0XAF","currencies are never added together");
});
test("batches: only those in stock, expiry against the hospital's day and warning period",()=>{
 const en=L.batchSheet(balances,items,bins,30,"en",clock);
 assert.equal(en.sections.reduce((n,s)=>n+s.rows.length,0),3);
 assert.deepEqual(row(en,1),["GEN-001","Paper A4","L1","01/12/2026","piece",50,5,0,"Main store: A-01","Expired"]);
 assert.deepEqual(en.sections[0].rows.map(r=>text(r[9])),["Expiring","No expiry date"]);
 const unknown=L.batchSheet(balances,items,bins,null,"fr",clock);
 assert.equal(text(unknown.sections[0].rows[0][9]),"Valide");assert.ok(unknown.notes[0].includes("n’a pas pu être lu"));
});
test("low stock: only items at their level, a suggestion that was not read stays empty and is said",()=>{
 const level=(k,u,o={})=>({itemId:ID(k),sku:"GEN-00"+k,title:items[k-1].title,stockClass:"GENERAL_SUPPLIES",reorderPoint:4,reorderQuantity:10,maxLevel:20,version:1,usableAvailable:u,belowReorderPoint:u<=4,...o});
 const sheet=L.reorderSheet([level(3,3),level(2,0),level(5,9),level(4,0)],items,{total:2,items:[{itemId:ID(2),onOrder:5,suggestedQuantity:15}]},"en",clock);
 assert.deepEqual(row(sheet,0),["GEN-002","Éponge","piece",0,4,20,5,"15","Out of stock"]);
 assert.deepEqual(row(sheet,0,1),["GEN-003","Bucket","piece",3,4,20,null,null,"Low"]);
 assert.equal(sheet.sections[0].rows.length,2,"not the item above its level nor the one out of use");
 assert.ok(sheet.notes.some(x=>x.includes("could not be read for 1")));assert.ok(sheet.notes.some(x=>x.includes("not checked: 1")));
});
test("expired first, then expiring; the value is the recorded unit cost times the quantity",()=>{
 const x=(k,d,o={})=>({itemId:ID(k),sku:"GEN-00"+k,title:items[k-1].title,stockClass:"LINEN",lot:"L"+k,bin:"A-01",onHand:4,reserved:0,held:1,expiryDate:d,status:"EXPIRING",daysToExpiry:0,unitCostMinor:250.5,costCurrency:"XAF",...o});
 const en=L.expirySheet([x(3,"2027-01-02",{unitCostMinor:null,costCurrency:null}),x(1,"2026-12-20"),x(2,"2026-12-23")],items,90,"en",clock);
 assert.deepEqual(en.sections.map(s=>[s.title,s.rows.length]),[["Expired",1],["Expiring within 90 days",2]]);
 assert.deepEqual(row(en,0),["GEN-001","Paper A4","L1","A-01","20/12/2026","Expired (3 d)","piece",4,1,"1\u202f002\u00a0XAF"]);
 assert.deepEqual(en.sections[1].rows.map(r=>[text(r[5]),r[9]]),[["Today","1\u202f002\u00a0XAF"],["In 10 d",null]]);assert.equal(fact(en,"Value at risk"),"2\u202f004\u00a0XAF");
 assert.deepEqual(L.periodOptions(90,"fr").map(o=>o.value),["90","30","60","180","365"]);assert.equal(L.periodOptions(null,"en")[0].value,"30");
});
test("count sheet: chosen store and category, blank columns, and never the system quantity",()=>{
 const all=L.countSheet(balances,items,bins,"all","all","en",clock);
 assert.deepEqual(all.sections.map(s=>s.title),["Annex","Main store","Store not recorded"]);assert.deepEqual(row(all,1),["A-01","GEN-001","Paper A4","L1","01/12/2026","piece"," "," "]);
 assert.ok(!JSON.stringify(all).includes("50"));
 assert.equal(L.countSheet(balances,items,bins,"s:Annex","all","en",clock).sections[0].rows.length,1);assert.equal(L.countSheet(balances,items,bins,"none","all","en",clock).sections[0].rows[0][0],"A-05");
 assert.deepEqual(L.countSheet(balances,items,bins,"all","STATIONERY","fr",clock).facts.slice(0,2),[["Magasin","Tous les magasins"],["Catégorie","Papeterie"]]);
 assert.deepEqual(L.storeOptions(bins,"en").map(o=>o.value),["all","s:Annex","s:Main store","none"]);assert.deepEqual(L.categoryOptions(items,"en").map(o=>o.label),["All categories","General supplies","Stationery"]);
});
test("catalogue: pack, care and state in words",()=>{
 const en=L.catalogueSheet(items,"en",clock);
 assert.deepEqual(row(en,1),["GEN-001","Paper A4","piece","1 carton = 5 piece","600123",null,"In use"]);
 assert.deepEqual(row(en,0),["GEN-004","Abacus","piece",null,null,null,"Out of use"]);assert.equal(L.catalogueSheet(items,"fr",clock).sections[0].rows.at(-1)[5],"Chaîne du froid");
});
test("stores and locations: an empty shelf, and a store without a shelf",()=>{
 const en=L.placesSheet([{bin:"A-01",store:"Main store",storeId:ID(1),items:3,batches:4,retired:false,storeRetired:false},{bin:"B-01",store:null,storeId:"Old text",items:0,batches:0,retired:false,storeRetired:null}],[{storeId:ID(1),name:"Main store",bins:"A-01",retired:false},{storeId:ID(2),name:"Annex",bins:"",retired:true}],"en",clock);
 assert.deepEqual(en.sections.map(s=>s.title),["Annex","Main store","Store not recorded"]);
 assert.deepEqual(row(en,0),["No shelf location recorded",null,null,"Out of use"]);assert.deepEqual(row(en,1),["A-01",3,4,"In use"]);assert.deepEqual(row(en,2),["B-01",0,0,"Empty"]);assert.equal(fact(en,"Stores"),"2");
});
test("suppliers by state, no amount and no code",()=>{
 const sup=(title,status,o={})=>({supplierId:ID(1),title,status,contractState:"NO_CONTRACT",phone:null,email:null,documents:0,expiredDocuments:0,openOrders:0,approvalState:null,spendMinor:900,...o});
 const fr=L.supplierSheet([sup("Zeta","SUPPLIER_QUALIFIED"),sup("Écho","SUPPLIER_QUALIFIED",{phone:"+237 600",expiredDocuments:2,contractState:"ENDING_SOON"}),sup("New","SUPPLIER_DRAFT",{approvalState:"PENDING"}),sup("No","SUPPLIER_DRAFT",{approvalState:"REFUSED"})],"fr",clock);
 assert.deepEqual(fr.sections.map(s=>[s.title,s.rows.length]),[["Approuvés",2],["En attente d’approbation",1],["Refusés",1],["Suspendus",0],["Autres",0]]);
 assert.deepEqual(row(fr,0),["Écho","+237 600",null,"Bientôt échu","2 expiré(s)",0]);assert.ok(!JSON.stringify(fr).includes("SUPPLIER_"));
});
test("goods received and movements take the month on the hospital's clock",()=>{
 const g=(ref,at,o={})=>({receiptRef:ref,itemId:ID(1),title:"Paper",purchaseRef:"PO-1",supplierRef:ID(2),supplierTitle:null,receivedBy:ID(3),receivedAt:at,lines:2,accepted:10,refused:0,...o});
 const en=L.receiptSheet([g("G3","2026-12-31 23:30:00+00"),g("G2","2026-12-05 08:00:00.123456+00",{refused:3}),g("G1","2026-11-30 23:30:00+00"),g("G0","2026-11-30 22:30:00+00")],"2026-12","en",clock);
 assert.deepEqual(en.sections[0].rows.map(r=>r[1]),["G1","G2"]);assert.deepEqual(row(en,0,1),["05/12/2026","G2","PO-1",null,"Paper",2,10,"3"]);assert.equal(fact(en,"Month"),"December 2026");
 const m=(id,at,movement,o={})=>({movementId:id,occurredAt:at,stockClass:"STATIONERY",sku:"GEN-001",title:"Paper A4",lot:"L1",bin:"A-01",movement,quantity:5,direction:null,referenceCode:"REQ-0001",actor:ID(9),signed:5,balance:45,...o});
 const fr=L.movementSheet([m("4","2026-12-02 09:00:00+00","ISSUE",{signed:-5}),m("3","2026-12-02 08:00:00+00","RESERVE",{signed:0}),m("2","2026-11-30 23:10:00+00","RECEIVE",{referenceCode:ID(4)}),m("1","2026-11-30 20:00:00+00","RECEIVE")],items,"2026-12","fr",clock);
 assert.deepEqual(fr.sections.map(s=>s.title),["01/12/2026","02/12/2026"]);assert.deepEqual(row(fr,0),["00:10","GEN-001","Papier A4","L1","A-01","Reçu","+5",45,null]);
 assert.deepEqual(fr.sections[1].rows.map(r=>[r[5],text(r[6])]),[["Réservé",5],["Délivré","−5"]]);
 assert.equal(row(L.movementSheet([m("1","2026-12-02 08:00:00+00","ADJUST",{direction:"DECREASE",signed:-1})],items,"2026-12","en",clock),0)[5],"Correction, less");
});
// The computer that prints may stand on another clock than the hospital: the sheet must be the same on each.
test("a movement carries the hospital's time on every computer clock, at each edge of the day and month",t=>{
 const before=process.env.TZ;t.after(()=>{if(before===undefined)delete process.env.TZ;else process.env.TZ=before;});
 const at=[["2026-11-30 23:00:00+00","01/12/2026","00:00"],["2026-12-15 22:59:00+00","15/12/2026","23:59"],["2026-12-15 23:00:00+00","16/12/2026","00:00"],["2026-12-31 22:59:00+00","31/12/2026","23:59"]];
 for(const tz of ["UTC","Africa/Douala","America/New_York","Asia/Tokyo"]){process.env.TZ=tz;for(const [occurredAt,day,time] of at){
  const sheet=L.movementSheet([{movementId:"1",occurredAt,movement:"RECEIVE",quantity:5,signed:5}],items,"2026-12","en",clock);
  assert.deepEqual([sheet.sections[0]?.title,row(sheet,0)[0]],[day,time],tz+" "+occurredAt);
 }}
});
test("open orders: refused, cancelled and closed ones are out; late and part received are said",()=>{
 const o=(ref,x={})=>({itemId:ID(1),purchaseRef:ref,title:"Paper",supplierRef:"S",supplierTitle:"Zeta",state:"ORDERED",amountMinor:1000,currency:"XAF",orderedAt:"2026-12-01 08:00:00+00",decision:"ORDER_APPROVAL",dueDeliveryOn:null,firstReceivedAt:null,...x});
 const en=L.orderSheet([o("P1"),o("P2",{dueDeliveryOn:"2026-12-20"}),o("P3",{dueDeliveryOn:"2026-12-10",firstReceivedAt:"2026-12-11 08:00:00+00"}),o("P4",{decision:"ORDER_CANCEL"}),o("P5",{state:"CLOSED"}),o("P6",{decision:"ORDER_REJECTION"})],"en",clock);
 assert.deepEqual(en.sections[0].rows.map(r=>[r[0],text(r[5])]),[["P3","Part received"],["P2","Late"],["P1","Awaited"]]);
 assert.deepEqual(row(en,0,2),["P1","01/12/2026","Zeta","Paper",null,"Awaited","1\u202f000\u00a0XAF"]);assert.equal(fact(en,"Total amount"),"3\u202f000\u00a0XAF");
});
test("requests waiting: by step, most urgent first, department names or the code in plain words",()=>{
 const r=(no,status,o={})=>({requestNo:no,unitCode:"WARD_A",status,priority:"ROUTINE",neededBy:"2026-12-30",requestedBy:ID(1),createdAt:"2026-12-20 08:00:00+00",submittedAt:"2026-12-20 08:00:00+00",firstTitle:"Paper",lineCount:3,backOrderQuantity:0,...o});
 const rows=[r("REQ-0001","SUBMITTED"),r("REQ-0002","SUBMITTED",{priority:"EMERGENCY",neededBy:"2026-12-22",lineCount:1}),r("REQ-0003","APPROVED"),r("REQ-0004","ISSUED"),r("REQ-0005","PART_ISSUED")];
 const fr=L.requestSheet(rows,[{unitCode:"WARD_A",en:"Ward A",fr:"Salle A",members:[]}],"fr",clock);
 assert.deepEqual(row(fr,0),["REQ-0002","Salle A","Paper","Urgence","20/12/2026","22/12/2026 (dépassé)"]);assert.deepEqual(row(fr,0,1),["REQ-0001","Salle A","Paper et 2 autres","Normal","20/12/2026","30/12/2026"]);
 assert.equal(fact(fr,"Demandes en attente"),"4","the rest still owed is served by the store; an issued request is not");assert.equal(L.requestSheet(rows,null,"en",clock).sections[0].rows[0][1],"Ward a");
});
test("empty answers give empty sheets, every sheet has both languages, class names follow the shared list",()=>{
 for(const l of ["en","fr"])for(const s of [L.stockSheet([],[],[],l,clock),L.batchSheet([],[],[],90,l,clock),L.reorderSheet([],[],null,l,clock),L.expirySheet([],[],90,l,clock),L.countSheet([],[],[],"all","all",l,clock),L.catalogueSheet([],l,clock),L.placesSheet([],[],l,clock),L.supplierSheet([],l,clock),L.receiptSheet([],"2026-12",l,clock),L.movementSheet([],[],"2026-12",l,clock),L.orderSheet([],l,clock),L.requestSheet([],[],l,clock)]){
  assert.equal(s.sections.reduce((n,x)=>n+x.rows.length,0),0);for(const c of s.cols)assert.ok(c.label[0]&&c.label[1]&&c.width);
  assert.ok(s.cols.reduce((n,c)=>n+parseInt(c.width),0)<=100);}
 for(const c of JSON.parse(read("apps/web/lib/stores-stock-classes.json")).classes)assert.deepEqual(L.STOCK_CLASSES[c.id],[c.en,c.fr]);
 assert.equal(plain(L.stockSheet(items,balances,bins,"fr",clock).sections[1].rows[0][9]),"112 500 XAF");
});
test("the definitions ask only for what the proxy lets through",()=>{
 const def=read("apps/web/components/print-lists/lists/stores.ts"),route=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
 const paged=new RegExp(/const pagedLists=\/(.+)\/;/.exec(route)[1].replace(/\\\//g,"/"));
 for(const p of ["M22/stores/office/items-overview","M22/stores/office/batch-reconciliation","M22/stores/office/stores-bins","M22/stores/office/ledger","M22/stores/reports/reorder","M22/stores/reports/expiry","M21/procurement/office/suppliers","M21/procurement/office/receipts","M21/procurement/office/orders"])assert.ok(paged.test(p),p);
 const ids=[...def.matchAll(/\{id:"([a-z-]+)",title:\["/g)].map(m=>m[1]).filter(x=>x!=="stores");
 assert.equal(new Set(ids).size,13);/* the twelve lists and the applied opening stock file (V1870) */for(const m of def.matchAll(/ref:"([^"]+)"/g))assert.match(m[1],/^[A-Z]{2,6}$/);
});
