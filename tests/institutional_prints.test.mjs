// 2 January 2027 (owner): every institutional list prints clean, coloured only where it means something, and can be verified by hand, alone or all in one print.
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import test from "node:test";
import {listPaper,togetherPaper} from "../apps/web/components/print-lists/paper.ts";
import {LIST_CSS} from "../apps/web/components/print/print-list-css.ts";
import {ListReadError} from "../apps/web/components/print-lists/read.ts";
import {readTogether,referenceOf} from "../apps/web/components/print-lists/together.ts";
import {medicinePricesSheet} from "../apps/web/lib/print-lists/pharmacy.ts";
import {labPrices} from "../apps/web/lib/print-lists/laboratory.ts";
import {examSheet} from "../apps/web/lib/print-lists/imaging.ts";
import {takeCurrencyNames} from "../apps/web/lib/currency-words.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const sheet=(rows,more={})=>({cols:[{label:["Item","Article"]},{label:["Quantity","Quantité"],align:"right"},{label:["State","État"]}],sections:[{title:"Group",rows}],...more});
const paper=(o={})=>listPaper({sheet:sheet([["Gloves",-4,{text:"Out of stock",tone:"danger"}],["Masks",12,null]]),title:"All stock",id:"stock",reference:"STK-1",date:"02/01/2027",lang:"en",...o});
const table=d=>d.sections.find(s=>s.type==="table");

test("a list has no seal, fill or rounding behind its words; only the grid and the words in colour",()=>{
 assert.match(LIST_CSS,/:is\(\.mc-lh-wm,\.mp-mark\)\{display:none\}/);
 assert.doesNotMatch(LIST_CSS,/gradient|box-shadow|text-shadow|opacity|rgba\(|blur/);
 for(const [,v] of LIST_CSS.matchAll(/background(?:-color)?:([^;}]+)/g))assert.equal(v,"none");
 for(const [,v] of LIST_CSS.matchAll(/border-radius:([^;}]+)/g))assert.equal(v,"0");
 for(const line of LIST_CSS.split("\n"))assert.match(line,/^\.mp-root\.mp-list/,"patient documents and receipts keep their look");
});
test("a quantity below zero is red, a state keeps its word and its colour",()=>{
 const t=table(paper());assert.deepEqual(t.rows[0][2],{text:-4,negative:true});assert.equal(t.rows[1][2],"12");assert.equal(t.rows[0][3].tone,"danger");assert.equal(t.rows[0][3].text,"Out of stock");
 assert.ok(!t.check);assert.equal(t.note,"Total: 2 lines");
});
test("the verification copy: a square, room for the correction, A4, the boxes to sign, in both languages",()=>{
 for(const [lang,title,last] of [["en","Verification copy",["Name","Job","Date","Signature"]],["fr","Exemplaire de vérification",["Nom","Fonction","Date","Signature"]]]){
  const d=paper({check:true,lang}),t=table(d);
  assert.equal(d.status,title);assert.equal(d.paper,"A4");assert.equal(t.check,true);assert.deepEqual(t.columns.slice(-2).map(c=>c.label),["Correct","Correction"]);
  for(const r of t.rows){assert.equal(r.length,t.columns.length);assert.deepEqual(r.at(-2),{box:true});}
  assert.deepEqual(d.sections.at(-1).signs[0].lines,last);
 }
});
test("an incomplete list says so as a warning above the table",()=>{
 assert.deepEqual(paper({sheet:sheet([["a",1,null]],{alerts:["Not complete"]})}).warnings,[{text:"Not complete",tone:"critical"}]);assert.equal(paper().warnings,undefined);
});
const def=(id,load,more={})=>({id,title:[id,id+" fr"],say:["",""],ref:"AB",icon:null,load,...more}),at=new Date("2027-01-02T09:00:00Z");
test("several lists: read one after the other, and one that fails or is refused is named, never printed as empty",async()=>{
 const keep=globalThis.fetch,steps=[],order=[];globalThis.fetch=async()=>new Response("{}",{status:403});
 try{
  const ok=def("stock",async c=>{order.push(c.param.which);return sheet([["a",1,null]]);},{together:{which:"all"},params:[{key:"which",label:["",""],kind:"choice",options:()=>[{value:"some",label:""},{value:"all",label:""}]}]});
  const parts=await readTogether([{def:ok,group:"Stores"},{def:def("wards",async()=>{throw new ListReadError("unavailable");}),group:"Wards"},{def:def("staff",async()=>{throw Error("must not be read");}),group:"People",refused:"forbidden"},{def:ok,group:"Stores"}],{lang:"en",signal:new AbortController().signal,at,onStep:(n,t)=>steps.push(n+t)});
  assert.deepEqual(order,["all","all"],"the whole list, not its first choice");assert.deepEqual(steps,["1stock","2wards","3staff","4stock"]);
  const d=togetherPaper({parts,reference:referenceOf("LISTS",at),date:"x",lang:"en",check:true}),cover=table(d);
  assert.equal(cover.rows.length,4);assert.match(cover.rows[1].at(-1).text,/^Not printed\. It could not be read completely/);assert.match(cover.rows[2].at(-1).text,/may not see it/);assert.equal(cover.rows[0][4],1);
  assert.equal(d.sections.filter(s=>s.type==="sheet").length,2);assert.match(d.warnings[0].text,/^2 lists/);assert.match(d.number,/^LISTS-\d{8}-\d{4}-\d{2}$/);
 }finally{globalThis.fetch=keep;}
});
test("a price list writes the hospital's name of the currency, and a missing price in red",()=>{
 takeCurrencyNames({items:[{code:"XAF",en:"FCFA",fr:"FCFA"}]});
 try{
  const lab=labPrices({tests:[{testCode:"K",display:"Potassium",status:"ACTIVE"},{testCode:"NA",display:"Sodium",status:"ACTIVE"}],prices:[{testCode:"K",amountMinor:15000,currency:"XAF"}],lang:"en"});
  assert.equal(lab.cols.at(-1).label[0],"Price (FCFA)");assert.deepEqual(lab.sections[0].rows.map(r=>r.at(-1)),["15\u202f000",{text:"No price",tone:"danger"}]);
  const med=medicinePricesSheet({lang:"fr",today:"2027-01-02",formulary:["A","B"].map(c=>({id:c,status:"APPROVED",productCode:c,productDisplayEn:"MED "+c,formulation:"pack B/12"})),prices:[{productCode:"A",amountMinor:4350,currency:"XAF",chargeCode:"C"}]});
  assert.deepEqual(med.sections[0].rows.map(r=>r.at(-1)),["4\u202f350\u00a0FCFA",{text:"Sans prix",tone:"danger"}]);
  const f={dateFormat:"DD/MM/YYYY",timeFormat:"24H",zone:"Africa/Douala",now:at.getTime()},exams=[{refCode:"IMG-1",examEn:"Skull",examFr:null,modality:"Radiography",modalityCode:"DX"}];
  const x=examSheet("en",f,exams,[{chargeCode:"C",currency:"XAF",unitPriceMinor:15000,sourceCodes:["IMG-1"]}],[{code:"XAF",minor_digits:0,status:"ACTIVE"}]);
  assert.equal(x.cols.at(-1).label[1],"Prix (FCFA)");assert.doesNotMatch(JSON.stringify([lab,med,x]),/XAF/);
 }finally{takeCurrencyNames({items:[]});}
});
test("every institutional list named in the registry exists",()=>{
 const dir="apps/web/components/print-lists/lists/",ids=readdirSync(new URL("../"+dir,import.meta.url)).flatMap(f=>[...read(dir+f).matchAll(/\bid:"([a-z0-9-]+)"/g)].map(m=>m[1]));
 const set=[...read("apps/web/components/print-lists/registry.ts").match(/INSTITUTIONAL=new Set\(\[([\s\S]*?)\]\)/)[1].matchAll(/"([^"]+)"/g)].map(m=>m[1]);
 assert.ok(set.length>=40);assert.deepEqual(set.filter(x=>!ids.includes(x)),[]);
});
