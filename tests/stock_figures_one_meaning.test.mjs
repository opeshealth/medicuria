// The same stock word means the same on a home and on its paper; the blood register offers the hospital's own products.
// Run: node --test tests/stock_figures_one_meaning.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {registerHooks} from "node:module";
import {fileURLToPath} from "node:url";
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith(".")&&ctx.parentURL)for(const e of [".ts",".tsx"]){const u=new URL(spec+e,ctx.parentURL);if(existsSync(fileURLToPath(u)))return next(u.href,ctx);}
 return next(spec,ctx);
}});
const web="../apps/web/",read=p=>readFileSync(new URL(web+p,import.meta.url),"utf8");
const {WAITING,isOpenOrder,stillToServe}=await import(web+"lib/print-lists/stores.ts");
const {medicinesShort,storesShort}=await import(web+"components/analytics/director/stock-short.ts");
const {withOffered}=await import(web+"components/drawn-support/register/offered.ts");

test("an order that was refused or cancelled is no open order, on the paper and on the homes",()=>{
 assert.deepEqual([{state:"ORDERED"},{state:"ORDERED",decision:"ORDER_APPROVAL"},{state:"ORDERED",decision:"ORDER_CANCEL"},{state:"ORDERED",decision:"ORDER_REJECTION"},{state:"RECEIVED"}].map(isOpenOrder),[true,true,false,false,false]);
 assert.match(read("components/stock-office/StockOfficePages.tsx"),/o\.filter\(isOpenOrder\)/);
 assert.equal(read("components/stock-office/StockHomeQueues.tsx").match(/keep:isOpenOrder/g).length,2);
});
test("goods are received only against an order that is still open",()=>{
 const src=read("components/stock-office/StockDrawnPages.tsx");assert.equal(src.match(/filter\(isOpenOrder\)/g).length,2);
});
test("the equipment register says where the machines of the departments are followed",async()=>{
 const {SPEC_18}=await import(web+"components/support-clinics/spec-18.ts"),[en,fr]=SPEC_18.screens.assets.sub;
 assert.match(en,/laboratory, imaging and sterilisation are followed in their own registers/);assert.match(fr,/laboratoire, de l’imagerie et de la stérilisation/);
});
test("open requests: still to be served by the store, part issued included, issued counted apart",()=>{
 assert.deepEqual([...WAITING].sort(),["APPROVED","HEAD_APPROVAL","PART_ISSUED","PICKED","SUBMITTED"]);
 assert.equal(stillToServe({status:"ISSUED"}),false);
 assert.match(read("components/stock-office/StockOfficePages.tsx"),/rows\.filter\(stillToServe\)/);
 assert.equal(read("components/stock-office/StockHomeQueues.tsx").match(/filter\(stillToServe\)/g).length,2);
 assert.match(read("components/stock-office/StockHomeQueues.tsx"),/to confirm on receipt`,`et \$\{v\("confirm"\)\} à confirmer à la réception/);
});
test("the director reads cupboards, store and medicines as three figures; what is refused is said, never zero",()=>{
 assert.equal(storesShort([{belowReorderPoint:true},{belowReorderPoint:false}]),1);
 const book=[{id:"E1",status:"APPROVED",productCode:"PARA",productDisplayEn:"Paracetamol"},{id:"E0",status:"SUPERSEDED",productCode:"PARA"}];
 assert.equal(medicinesShort(book,[{productCode:"E1",status:"ACTIVE",onHand:"5",reserved:"0",unit:"BOX",expiryDate:"2028-01-01"}],[{productCode:"PARA",reorderLevel:"5"}],"2026-12-27"),1);
 const home=read("components/analytics/director/Home.tsx"),report=read("components/analytics/director/Reports.tsx");
 for(const src of [home,report])for(const w of ["Ward cupboards below their level","Armoires de service sous leur seuil","Store items at or below their reorder level","Medicines at or below their reorder level"])assert.ok(src.includes(w),w);
 assert.match(home,/notCounted\(stockShort\.medicines,"M13"\)/);assert.match(report,/typeof stockShort\.stores==="number"\?String\(stockShort\.stores\):notRead/);
});
test("the blood register offers, sends and names the products of the hospital",async()=>{
 Object.defineProperty(globalThis,"navigator",{value:{onLine:true},configurable:true});
 const sent=[],products=[{code:"PACKED_RED_CELLS",en:"Packed red cells",fr:"Culot globulaire"},{code:"CRYOPRECIPITATE",en:"Cryoprecipitate",fr:"Cryoprécipité"}];
 const request={requestId:"44444444-4444-4444-8444-444444444444",patientRef:"33333333-3333-4333-8333-333333333333",product:"CRYOPRECIPITATE",units:2,urgency:"ROUTINE",indication:"x",status:"REQUESTED",version:1,createdAt:"2026-12-25T08:00:00Z"};
 globalThis.fetch=async(url,init)=>{
  const route=new URL(String(url),"https://local.test").pathname.replace("/api/blood-bank/proxy/","");
  if(init?.method==="POST"){sent.push({route,body:JSON.parse(init.body)});return Response.json({});}
  return route==="request-options"?Response.json({products}):route==="requests"?Response.json([request]):["units","donors","policy-rows"].includes(route)?Response.json([]):Response.json({error:"x"},{status:503});
 };
 const {BLOOD}=await import(web+"components/drawn-support/register/connect-blood.ts"),{SPEC16}=await import(web+"components/drawn-support/register/spec16.ts");
 const r=await BLOOD.requests.read(),screen=withOffered(SPEC16.screens.find(s=>s.id==="requests"),r.ctx),field=screen.f.find(f=>f.k==="f2");
 assert.deepEqual(field.o.map(o=>o.l.fr),["Culot globulaire","Cryoprécipité"]);
 assert.equal(field.o.find(o=>o.v===r.rows[0].v.f2).l.fr,"Cryoprécipité","the row is read in words, not by its code");
 assert.ok(field.drawn.some(o=>o.v==="Platelets"),"an older record keeps its words");
 const bags=(await BLOOD.intake.read()).ctx.offered.f2;assert.ok(bags.some(o=>o.v==="Whole blood"),"the bag of a donor is still received");
 assert.equal((await BLOOD.units.create({f0:"BAG 9",f1:"Cryoprecipitate",f2:"O+",f3:"2027-01-30",f4:""})).ok,true);
 assert.equal(sent.at(-1).body.productCode,"CRYOPRECIPITATE");
});
