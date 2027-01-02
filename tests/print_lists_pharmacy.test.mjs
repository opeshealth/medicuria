// 23 December 2026 (owner): "everything must be printable". The pharmacy's lists, from answers as the services give them.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {BLANK,batchesSheet,controlledSheet,countSheet,expirySheet,formularySheet,lowStockSheet,medicinesSheet,placesOf,suppliersSheet} from "../apps/web/lib/print-lists/pharmacy.ts";
import {policy,scopedQuery} from "../apps/web/lib/pharmacy/proxy-policy.ts";
import {isAllowed as contentAllowed} from "../apps/web/lib/content/proxy-policy.ts";
import {isAllowed as billingAllowed} from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";

const id=k=>`${String(k).repeat(8)}-1111-4111-8111-111111111111`,today="2026-12-23";
const use=(c,price)=>`St. Padre Pio Hospital pharmacy price list 2025-2026, page 1. Category: ${c}. Selling price ${price} FCFA per B/12.`;
const entry=(k,code,en,o={})=>({id:id(k),status:"APPROVED",entryKey:code,productCode:code,productDisplayEn:en,productDisplayFr:null,formulation:"pack B/12",route:"ORAL",permittedUse:use("TABLETS, CAPSULES, SACHETS",9999),restrictions:["NOT_HIGH_ALERT"],...o});
const formulary=[entry(1,"PPH-1","ZINC 20MG TABS"),entry(2,"PPH-2","ACLAV 1G/125MG SACHTS"),entry(3,"PPH-3","ÉRYTHRO SYR",{formulation:"pack BTLE/1",permittedUse:use("SYRUPS AND SUSPENSIONS",1),productDisplayFr:"ÉRYTHRO SIROP"}),
 entry(4,"PPH-4","MORPHINE 10MG INJ",{formulation:"pack not stated",route:"PARENTERAL",permittedUse:"Severe pain",restrictions:["HIGH_ALERT"]}),entry(5,"PPH-5","OLD NAME",{status:"SUPERSEDED"}),entry(6,"PPH-6","NEW ONE",{status:"DRAFT"})];
const batch=(code,no,exp,onHand,o={})=>({batchId:id(9),productCode:code,batchNo:no,expiryDate:exp,unit:"UNIT",status:"ACTIVE",useFirst:false,locationCode:"MAIN_SHELVES",onHand,reserved:onHand===null?null:"0",available:onHand,reorderLevel:null,medicineCodes:[code],medicineCandidates:[],...o});
const stock=[batch("PPH-1","Z1","2028-01-31","1200",{reserved:"200"}),batch("PPH-1","Z0","2026-12-23","5"),batch("PPH-2","A1","2027-01-10","7",{locationCode:"FRIDGE"}),batch("PPH-3","E1","2026-12-01","3"),batch(id(5),"X1","2027-05-01","2",{medicineCodes:[id(5)]}),batch("PPH-4","M1","2028-01-01",null,{locationCode:null})];
const references=[{productCode:"PPH-1",strength:"20 mg",medicineClass:"Minerals",reorderLevel:"1500"}];
const prices=[{productCode:"PPH-1",amountMinor:4350,currency:"XAF",chargeCode:"C1"}];
const read=(o={})=>({lang:"en",today,soonDays:90,formulary,stock,references,prices,...o});
const text=c=>c&&typeof c==="object"?c.text:c,flat=x=>x.sections.flatMap(y=>y.rows),at=x=>x.cols.findIndex(c=>["Medicine","Supplier"].includes(c.label[0])),names=x=>flat(x).map(r=>text(r[at(x)])),find=(x,name)=>flat(x).find(r=>text(r[at(x)])===name).map(text);
const sound=x=>{for(const r of flat(x))assert.equal(r.length,x.cols.length);
 const all=JSON.stringify(x);assert.doesNotMatch(all,/[0-9a-f]{8}-[0-9a-f]{4}-/i,"no internal id");assert.doesNotMatch(all,/HIGH_ALERT|PARENTERAL|MAIN_SHELVES|SUPPLIER_|FCFA|undefined|NaN/,"no code, no price from the import text");
 assert.ok(x.facts.length);for(const [k,v] of x.facts)assert.ok(k&&v);return x;};

test("available medicines: groups, order, quantities, expiry, price and state",()=>{
 const x=sound(medicinesSheet(read(),"available","form"));
 assert.deepEqual(x.cols.map(c=>c.label[0]),["Code","Medicine","Strength","Form and pack","Available","Unit","Minimum","Nearest expiry","Selling price","State"]);
 assert.deepEqual(x.sections.map(y=>y.title),["Tablets, capsules and sachets","Other medicines"]);
 assert.deepEqual(names(x),["ACLAV 1G/125MG SACHTS","ZINC 20MG TABS","OLD NAME"],"the expired-only syrup is not available");
 assert.deepEqual(find(x,"ZINC 20MG TABS"),["PPH-1","ZINC 20MG TABS","20 mg","Sold per box of 12","1\u202f000","unit","1\u202f500","31/01/2028","4\u202f350\u00a0XAF","Low stock"]);
 assert.deepEqual(find(x,"ACLAV 1G/125MG SACHTS").slice(2),["1G/125MG","Sold per box of 12","7","unit",null,"10/01/2027","No price","Expires soon"]);
});
test("all medicines, French, by class and by letter; a refused price or reference is said, never shown as zero",()=>{
 const x=sound(medicinesSheet(read({lang:"fr",prices:null,references:null}),"all","form"));
 assert.ok(!x.cols.some(c=>c.label[0]==="Selling price"));assert.match(x.notes.join(" "),/prix sont omis/);assert.match(x.notes.join(" "),/référence approuvée/);
 assert.deepEqual(x.sections.map(y=>y.title),["Comprimés, gélules et sachets","Sirops et suspensions","Autres médicaments"]);
 assert.equal(find(x,"ÉRYTHRO SIROP").at(-1),"Périmé seulement");assert.equal(find(x,"ÉRYTHRO SIROP")[4],"0");
 const m=find(x,"MORPHINE 10MG INJ");assert.equal(m[3],null,"a pack that is not stated is not recorded");assert.equal(m[7],null);assert.equal(m.at(-1),"En rupture");
 assert.deepEqual(medicinesSheet(read(),"all","class").sections.map(y=>y.title),["Minerals","Class not recorded"]);
 assert.deepEqual(medicinesSheet(read(),"all","letter").sections.map(y=>y.title),["A","E","M","O","Z"],"É stands with E");
});
test("batches: expired in words and tone, a batch without a balance has no invented quantity",()=>{
 const x=sound(batchesSheet(read(),"stock"));assert.equal(flat(x).length,5);
 const z=flat(x).find(r=>r[2]==="Z0");assert.deepEqual(z.at(-1),{text:"Expired",tone:"danger"},"the last day is already too late");
 assert.deepEqual(flat(x).filter(r=>r[1]==="ZINC 20MG TABS").map(r=>r[2]),["Z0","Z1"],"the oldest first");assert.equal(flat(x).find(r=>r[2]==="A1")[4],"Fridge");
 const all=sound(batchesSheet(read({lang:"fr"}),"all")),m=find(all,"MORPHINE 10MG INJ");assert.equal(m[5],null);assert.equal(m[4],null);assert.equal(m.at(-1),"Sans stock");
 assert.equal(text(flat(batchesSheet(read({stock:[batch("PPH-1","Q","2029-01-01","1",{status:"QUARANTINED"}),]}),"stock"))[0].at(-1)),"In quarantine");
});
test("expired and expiring: every batch is in one section, up to the chosen day",()=>{
 const x=sound(expirySheet(read(),30));assert.deepEqual(x.sections.map(y=>[y.title,y.rows.length]),[["Expired",2],["Expires in 1 to 30 days",1]]);
 assert.equal(text(x.sections[0].rows[0][4]),"Expired 22 days ago");assert.equal(text(x.sections[0].rows[1][4]),"Last day today");assert.equal(text(x.sections[1].rows[0][4]),"18 days left");
 const y=sound(expirySheet(read({lang:"fr"}),180));assert.deepEqual(y.sections.map(z=>z.rows.length),[2,1,0,0,1]);assert.equal(y.sections[4].title,"Périme dans 91 à 180 jours");
});
test("low stock: nothing usable, then at or below the approved level",()=>{
 const x=sound(lowStockSheet(read()));assert.deepEqual(x.sections.map(y=>y.rows.map(r=>r[0])),[["ÉRYTHRO SYR","MORPHINE 10MG INJ"],["ZINC 20MG TABS"]]);
 assert.deepEqual(find(x,"ZINC 20MG TABS").slice(2),["1\u202f000","unit","1\u202f500","5","Low stock"]);assert.equal(find(x,"MORPHINE 10MG INJ")[4],null);assert.match(x.notes[0],/reorder level: 3\./);
});
test("controlled: only what the hospital classified, and how many are not classified",()=>{
 const rules=[{configKey:"PPH-4",status:"ACTIVE",body:{controlled:true,witnessRequired:true,maxDispenseQuantity:"10",unit:"AMPOULE"}},{configKey:"PPH-1",status:"ACTIVE",body:{controlled:false,witnessRequired:false}},{configKey:"PPH-2",status:"PROPOSED",body:{controlled:true}}];
 const x=sound(controlledSheet(read({rules,lang:"fr"})));assert.deepEqual(names(x),["MORPHINE 10MG INJ"]);assert.deepEqual(find(x,"MORPHINE 10MG INJ").slice(6),["10 × ampoule","Obligatoire"]);assert.match(x.notes[1],/ : 2\.$/);
 assert.equal(flat(controlledSheet(read({rules:[]}))).length,0);
});
test("formulary: approved entries only, plain words, no import text as permitted use",()=>{
 const x=sound(formularySheet({formulary,lang:"en",today}));assert.equal(flat(x).length,4);
 assert.deepEqual(find(x,"MORPHINE 10MG INJ"),["PPH-4","MORPHINE 10MG INJ","10MG",null,"By injection (the prescriber chooses how)","Severe pain","High alert"]);assert.equal(find(x,"ZINC 20MG TABS")[5],null);
 assert.match(x.notes[0],/medicines: 3\./);assert.match(x.notes[1],/: 1\.$/);
 const y=sound(formularySheet({formulary:[formulary[0]],lang:"fr",today}));assert.ok(!y.cols.some(c=>c.label[0]==="Permitted use"));assert.equal(flat(y)[0][4],"Par voie orale");
});
test("suppliers: words for every state, an unknown one stays empty",()=>{
 const rows=[{supplierId:id(1),title:"Zed",status:"SUPPLIER_SUSPENDED",contractState:"NO_CONTRACT",phone:null,email:null,orders:0,expiredDocuments:2},{supplierId:id(2),title:"Alpha",status:"SUPPLIER_QUALIFIED",contractState:"ENDING_SOON",phone:"+237 600000000",email:"a@example.org",orders:12,expiredDocuments:0},{supplierId:id(3),title:"Mid",status:"SOMETHING"}];
 const x=sound(suppliersSheet({rows,lang:"fr",today}));assert.deepEqual(names(x),["Alpha","Mid","Zed"]);
 assert.deepEqual(find(x,"Alpha"),["Alpha","+237 600000000","a@example.org","Approuvé","Contrat bientôt échu","12","0"]);assert.deepEqual(find(x,"Mid").slice(1),[null,null,null,null,null,null]);assert.equal(find(x,"Zed").at(-1),"2 périmés");
});
test("count sheet: empty cells to write in, one place at a time, the system figure only when asked",()=>{
 assert.deepEqual(placesOf(stock,"fr"),[{value:"",label:"Tous les emplacements"},{value:"MAIN_SHELVES",label:"Rayons principaux"},{value:"FRIDGE",label:"Réfrigérateur"}]);
 const x=sound(countSheet(read(),"",false));assert.deepEqual(x.sections.map(y=>y.title),["Fridge","Main shelves"]);assert.ok(!x.cols.some(c=>c.label[0]==="In the system"));for(const r of flat(x))assert.deepEqual(r.slice(-2),[BLANK,BLANK]);
 const y=sound(countSheet(read(),"FRIDGE",true));assert.equal(flat(y).length,1);assert.equal(flat(y)[0][4],"7");
});
test("a large pharmacy stays fast",()=>{
 const f=Array.from({length:460},(_,i)=>entry(1,"C"+i,"MED "+i+" 5MG",{id:String(i).padStart(8,"0")+"-1111-4111-8111-111111111111"})),b=Array.from({length:2300},(_,i)=>batch("C"+i%460,"L"+i,"2028-01-01","3"));
 const at=performance.now();for(const go of [()=>medicinesSheet(read({formulary:f,stock:b}),"all","form"),()=>batchesSheet(read({formulary:f,stock:b}),"all"),()=>countSheet(read({formulary:f,stock:b}),"",false)])go();
 assert.equal(flat(batchesSheet(read({formulary:f,stock:b}),"all")).length,2300);assert.ok(performance.now()-at<3000);
});
test("every address the lists read is open in its proxy",()=>{
 const src=readFileSync(new URL("../apps/web/components/print-lists/lists/pharmacy.ts",import.meta.url),"utf8");
 for(const p of [...src.matchAll(/PHARMACY_API\+"([^"]+)"/g)].map(m=>m[1]))assert.ok(policy("GET",p),p);assert.ok(scopedQuery("GET",new URLSearchParams()));
 assert.ok(contentAllowed("GET","formulary"));assert.ok(billingAllowed("GET","medicine-prices"));assert.match(src,/M21\/procurement\/office\/suppliers/);
});
