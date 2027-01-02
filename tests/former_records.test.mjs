// 22 December 2026 (owner): the lists of the hospital's former system can be read, searched, printed and exported. Reading only, never part of today's stock or money.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {columnsShown,paperColumns,readAll,rowsPath,shown,tableOf} from "../apps/web/lib/former-records/list.ts";
import {belowZero} from "../apps/web/components/print/print-colours.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const day=d=>d.split("-").reverse().join("/");
const set={key:"orders",group:"STOCK",nameEn:"Orders",nameFr:"Commandes",noteEn:null,noteFr:null,rowCount:3,dateFrom:"2024-01-01",dateTo:"2024-02-01",sourceFile:"x",loadedBy:"x",loadedAt:"",
 columns:[{key:"c1",en:"No.",fr:"N°",type:"id",main:true},{key:"c2",en:"Date",fr:"Date",type:"date",main:true},{key:"c3",en:"Kind",fr:"Type",type:"text",words:{Medicine:"Médicament"}},{key:"c4",en:"Amount",fr:"Montant",type:"number",main:true}]};

test("the question goes to the service, empty parts left out",()=>{
 assert.equal(rowsPath("orders",{q:"  gant é ",from:"",to:"2024-02-01",sort:"c4",dir:"asc"},2,50,"VIEW"),
  "/api/operations/proxy/former-records/sets/orders/rows?q=gant+%C3%A9&to=2024-02-01&sort=c4&dir=asc&page=2&size=50&purpose=VIEW");
});
test("values: the hospital's dates, the old system's own time, numbers by language, record numbers and codes untouched",()=>{
 const [id,date,kind,amount]=set.columns;
 assert.equal(shown("2024-01-31 08:05:09",date,"en",false,day),"31/01/2024 08:05");assert.equal(shown("2024-01-31 00:00:00",date,"en",false,day),"31/01/2024");assert.equal(shown("12/2024",date,"en",false,day),"12/2024");
 assert.equal(shown(12500,amount,"en",false,day),"12,500");assert.equal(shown(12500,amount,"fr",true,day),"12500");assert.equal(shown(12500,id,"en",false,day),"12500");
 assert.equal(shown("007",id,"en",false,day),"007");assert.equal(shown(null,amount,"en",false,day),"");assert.equal(shown(0,amount,"en",false,day),"0","nought is a value");
 assert.equal(shown("Medicine",kind,"fr",false,day),"Médicament");assert.equal(shown("Medicine",kind,"en",false,day),"Medicine");
});
test("the main columns first, all of them on request",()=>{
 assert.deepEqual(columnsShown(set,false),[0,1,3]);assert.deepEqual(columnsShown(set,true),[0,1,2,3]);assert.deepEqual(columnsShown({...set,columns:set.columns.map(c=>({...c,main:undefined}))},false),[0,1,2,3]);
 assert.deepEqual(tableOf(set,[{no:1,date:null,values:[7,"2024-01-02","Medicine",1000]}],{all:false,lang:"fr",file:true,day}),{head:["N°","Date","Montant"],rows:[["7","02/01/2024","1000"]]});
});
test("a whole list is read to its end and never passed on short",async()=>{
 const data=Array.from({length:5},(_,no)=>({no,date:null,values:[]})),seen=[];
 const page=async p=>({key:"x",total:5,page:p,size:2,rows:data.slice(p*2,p*2+2)});
 assert.deepEqual((await readAll(page,(a,b)=>seen.push([a,b]))).map(r=>r.no),[0,1,2,3,4]);assert.deepEqual(seen,[[2,5],[4,5],[5,5]]);
 await assert.rejects(readAll(async p=>({...await page(p),rows:p?[]:data.slice(0,2)})),/short_read/);
 await assert.rejects(readAll(async()=>{throw new Error("down");}),/down/);
});
test("a list longer than one paper: the first rows only, and no call more than needed",async()=>{
 const asked=[],seen=[],page=async p=>{asked.push(p);return {key:"x",total:9,page:p,size:2,rows:[{no:p*2,date:null,values:[]},{no:p*2+1,date:null,values:[]}]};};
 assert.deepEqual((await readAll(page,(a,b)=>seen.push([a,b]),4)).map(r=>r.no),[0,1,2,3]);assert.deepEqual(asked,[0,1]);assert.deepEqual(seen,[[2,4],[4,4]]);
 assert.equal((await readAll(page,undefined,3)).length,3);
});
test("on paper an amount below zero is red in both languages; a record number and a discount are not",()=>{
 const wide={...set,columns:[...set.columns,{key:"c5",en:"Discount",fr:"Remise",type:"number",main:true}]};
 assert.deepEqual(paperColumns(wide,false,"fr").map(c=>[c.label,c.money]),[["N°",false],["Date",false],["Montant",true],["Remise",false]]);
 for(const lang of ["en","fr"]){const v=shown(-12500,set.columns[3],lang,false,day);assert.ok(belowZero(v,true),v);assert.ok(!belowZero(v,false));}
});
test("the proxy only reads: the lists and the rows of one list, with checked values",()=>{
 const slot=read("apps/web/app/api/operations/proxy/[...segments]/route.ts").split("proxy slot former records begin")[1].split("proxy slot former records end")[0];
 assert.match(slot,/extraGet\.push\(/);assert.doesNotMatch(slot,/extraPost|extraPut/);
 for(const k of ["q","from","to","sort","dir","page","size","purpose"])assert.ok(slot.includes('["'+k+'",/^'),k+" is checked");
});
test("the service writes nothing but its own record of reads, and the database keeps the records as they came",()=>{
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/archive/ArchiveService.java"),api=read("services/operations-core/src/main/java/org/medicuria/operations/archive/ArchiveApi.java");
 assert.deepEqual([...java.matchAll(/(?:INSERT INTO|UPDATE|DELETE FROM) (medicuria_operations\.\w+)/g)].map(m=>m[1]),["medicuria_operations.former_record_reads"]);
 assert.doesNotMatch(api,/@(?:Post|Put|Patch|Delete)Mapping/);
 const sql=read("services/operations-core/db/migration/V1322__former_system_records_archive.sql");
 assert.match(sql,/ARRAY\['former_record_sets','former_record_rows','former_record_reads'\]/);assert.match(sql,/FORCE ROW LEVEL SECURITY/);assert.match(sql,/BEFORE UPDATE OR DELETE/);assert.match(sql,/BEFORE TRUNCATE/);
 assert.deepEqual([...sql.matchAll(/^GRANT (.+?) ON/gm)].map(m=>m[1]),["INSERT"],"the service may add to the record of reads only; reading is granted in the loop");
});
test("the contract has the same two routes, for reading",()=>{
 const doc=JSON.parse(read("contracts/openapi/medicuria-operations-former-records-v1.json"));
 const base="/api/v1/operations/former-records/sets";assert.deepEqual(Object.keys(doc.paths),[base,base+"/{setKey}/rows"]);
 for(const p of Object.values(doc.paths))assert.deepEqual(Object.keys(p),["get"]);
});
test("the menus of the director, administrator, finance manager, procurement officer and storekeeper open it, in both languages",()=>{
 const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));
 for(const k of ["R38","R39","JOB-ITADMINISTRATOR","JOB-FINANCEMANAGER","R28","R29"]){
  const found=nav.drawn[k].sections.flatMap(s=>s.items).filter(i=>i.href==="/workforce/former-records");
  assert.equal(found.length,1,k);assert.equal(found[0].en,"Former system records");assert.equal(found[0].fr,"Archives de l’ancien système");assert.equal(found[0].icon,"Archive");
 }
 assert.ok(existsSync(new URL("../apps/web/app/workforce/former-records/page.tsx",import.meta.url)));
 const page=read("apps/web/components/former-records/FormerRecords.tsx");assert.match(page,/<ListOutput/);assert.match(page,/documentKind="FORMER_SYSTEM_LIST"/);
});
