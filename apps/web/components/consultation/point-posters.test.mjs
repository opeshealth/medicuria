// Check-in point printouts: only known facts are printed, both languages always, the team by name, A4 white.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {POSTER_TEXT,bilingual,placeCells,pointTeam,sheetCss} from "./point-posters.ts";

const point={nameEn:"General medicine",nameFr:"Médecine générale",department:"Outpatients",staff:[]};

test("block, floor and door print only when known, in that order, never guessed",()=>{
 assert.deepEqual(placeCells(point,null),[]);
 assert.deepEqual(placeCells(point,"  ").map(c=>c.key),[]);
 assert.deepEqual(placeCells(point,"3B").map(c=>[c.key,c.value]),[["door","3B"]]);
 assert.deepEqual(placeCells({...point,block:"A",floor:"Ground floor"},"3").map(c=>c.key),["block","floor","door"]);
 assert.deepEqual(placeCells({...point,block:7,floor:""},"3").map(c=>c.key),["door"],"a non-text block is not printed");
 const door=placeCells(point,"3")[0];assert.equal(door.en,"Door");assert.equal(door.fr,"Porte");
 const floor=placeCells({...point,floor:"Ground floor",floorFr:"Rez-de-chaussée"},null)[0];assert.equal(floor.valueFr,"Rez-de-chaussée");
 assert.equal(placeCells({...point,floorFr:"Rez-de-chaussée"},null).length,0,"a French name alone prints nothing");
});

test("the door card names the doctor and the assisting nurse from the point's staff",()=>{
 assert.deepEqual(pointTeam([]),{doctor:null,nurse:null});
 assert.deepEqual(pointTeam([{role:"DOCTOR",displayName:"Dr A"},{role:"NURSE",displayName:"B"},{role:"TRIAGE_OFFICER",displayName:"C"},{role:"DOCTOR",displayName:" "}]),{doctor:"Dr A",nurse:"B"});
 assert.equal(pointTeam([{role:"DOCTOR",displayName:"Dr A"},{role:"DOCTOR",displayName:"Dr D"}]).doctor,"Dr A, Dr D");
});

test("every line is printed in both languages, the reader's first",()=>{
 assert.deepEqual(bilingual("en","scan"),["Scan to get your queue number","Scannez pour obtenir votre numéro"]);
 assert.deepEqual(bilingual("fr","noPhone"),[POSTER_TEXT.noPhone.fr,POSTER_TEXT.noPhone.en]);
 for(const [k,v] of Object.entries(POSTER_TEXT))assert.ok(v.en&&v.fr&&v.en!==v.fr||k==="door"&&v.en!==v.fr,k);
});

test("the poster is A4 and the door card stands on A5; each rule stays on the sheet, with the colours of the paper",()=>{
 for(const kind of ["poster","card"]){
  const css=sheetCss(kind);
  assert.doesNotMatch(css,/@page|@media|shadow|gradient|#[0-9a-fA-F]{3}/,"the page itself is the print engine's");assert.match(css,/var\(--navy\)/);
  for(const rule of css.split("\n"))assert.match(rule,/^\.mp-point[ {]/,rule);
 }
 assert.match(sheetCss("card"),/width:120mm/,"the door card keeps its smaller size");
 const src=readFileSync(new URL("./PointPosters.tsx",import.meta.url),"utf8");
 assert.match(src,/\{width:210,height:297\}:\{width:148,height:210\}/);assert.match(src,/bare:true/);
});

test("the poster tells people without a phone to go to reception; the old QR poster's facts stay printed",()=>{
 const src=readFileSync(new URL("./PointPosters.tsx",import.meta.url),"utf8");
 assert.match(src,/noPhone/);assert.match(src,/hospitalName/);assert.match(src,/sealBase64/);assert.match(src,/profile\.address/);assert.match(src,/point\.code/);
 assert.match(src,/data-sheet="poster"/);assert.match(src,/data-sheet="card"/);
});
