// Hospital statistician: wards whose figures come from a paper register. Zero, missing and not applicable stay apart, and the ward that has not sent its totals is named.
// Run: node --test tests/statistics_paper_registers.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const web=join(dirname(fileURLToPath(import.meta.url)),"..","apps/web");
const imp=p=>import(pathToFileURL(join(web,p)).href);
const {applyPaperRegisters,paperWardCodes}=await imp("lib/statistics/paper.mjs");
const table=await imp("lib/statistics/table.mjs");
const csv=await imp("lib/statistics/csv.mjs");

const FROM="2026-11-01",TO="2026-11-30";
/** Acceptance test 4: MED reports zero deaths, SURG keeps a paper register, OPD-ONLY gives no inpatient care. */
function inpatient(){
 return {area:"inpatient",from:FROM,to:TO,zone:"Africa/Douala",cutoff:"2026-12-01T08:00:00Z",
  indicators:[
   {key:"inpatient.deaths",en:"Deaths",fr:"Décès",unit:"COUNT",counts:"EVENTS"},
   {key:"inpatient.admissions",en:"Admissions",fr:"Admissions",unit:"COUNT",counts:"EVENTS"}],
  rows:[
   {indicator:"inpatient.deaths",breakdown:{},value:"0",numerator:null,denominator:null,status:"OBSERVED"},
   {indicator:"inpatient.deaths",breakdown:{ward:"MED"},value:"0",numerator:null,denominator:null,status:"OBSERVED"},
   {indicator:"inpatient.deaths",breakdown:{ward:"SURG"},value:"0",numerator:null,denominator:null,status:"OBSERVED"},
   {indicator:"inpatient.deaths",breakdown:{ward:"OPD-ONLY"},value:null,numerator:null,denominator:null,status:"NOT_APPLICABLE"},
   {indicator:"inpatient.admissions",breakdown:{},value:"14",numerator:null,denominator:null,status:"OBSERVED"},
   {indicator:"inpatient.admissions",breakdown:{ward:"MED"},value:"12",numerator:null,denominator:null,status:"OBSERVED"},
   {indicator:"inpatient.admissions",breakdown:{ward:"SURG"},value:"2",numerator:null,denominator:null,status:"OBSERVED"}],
  notCaptured:[],quality:[]};
}
const entry=(over={})=>({id:"e1",area:"inpatient",indicatorKey:"inpatient.deaths",breakdown:{ward:"SURG"},periodStart:FROM,periodEnd:TO,registerName:"Surgical ward register",
 value:"2",coverage:"FULL",status:"REVIEWED",enteredAt:"2026-12-01T09:00:00Z",...over});
const shown=(responses,lang)=>{
 const rows=table.flatRows(responses,"Example Hospital",lang);
 const of=(key,ward)=>rows.find(r=>r.indicatorKey===key&&(r.dims.ward??"")===ward);
 return {rows,of,cell:(key,ward)=>table.displayValue(of(key,ward),lang),note:(key,ward)=>table.noteLabel(of(key,ward).note,lang)};
};

test("acceptance 4: zero, missing and not applicable are shown apart, and the outstanding ward is named",()=>{
 const {responses,outstanding}=applyPaperRegisters([inpatient()],["SURG"],[]);
 const en=shown(responses,"en"),fr=shown(responses,"fr");
 assert.equal(en.cell("inpatient.deaths","MED"),"0");
 assert.equal(en.cell("inpatient.deaths","SURG"),"Missing");
 assert.equal(en.cell("inpatient.deaths","OPD-ONLY"),"Not applicable");
 assert.equal(fr.cell("inpatient.deaths","MED"),"0");
 assert.equal(fr.cell("inpatient.deaths","SURG"),"Manquant");
 assert.equal(fr.cell("inpatient.deaths","OPD-ONLY"),"Sans objet");
 assert.equal(en.of("inpatient.deaths","SURG").value,"","a missing figure has no value, never 0");
 assert.deepEqual([...new Set(outstanding.map(o=>o.ward))],["SURG"]);
 assert.deepEqual(outstanding.find(o=>o.indicatorKey==="inpatient.deaths"),
  {area:"inpatient",indicatorKey:"inpatient.deaths",indicatorLabel:{en:"Deaths",fr:"Décès"},ward:"SURG"});
 // The facility total keeps its value and says that it is partial.
 assert.equal(en.cell("inpatient.deaths",""),"0");
 assert.equal(en.note("inpatient.deaths",""),"Partial: 1 ward not yet reported");
 assert.equal(fr.note("inpatient.deaths",""),"Partiel : 1 unité n'a pas encore transmis ses totaux");
 assert.equal(en.note("inpatient.deaths","MED"),"");
});

test("acceptance 4: once the paper total of the outstanding ward is entered and reviewed, it is shown with its label",()=>{
 const {responses,outstanding}=applyPaperRegisters([inpatient()],["SURG"],[entry(),entry({id:"e2",indicatorKey:"inpatient.admissions",value:"5"})]);
 const en=shown(responses,"en"),fr=shown(responses,"fr");
 assert.equal(en.cell("inpatient.deaths","SURG"),"2");
 assert.equal(en.note("inpatient.deaths","SURG"),"From the paper register");
 assert.equal(fr.note("inpatient.deaths","SURG"),"Repris du registre papier");
 assert.deepEqual(outstanding,[]);
 assert.equal(en.cell("inpatient.deaths","MED"),"0");
 assert.equal(en.cell("inpatient.deaths","OPD-ONLY"),"Not applicable");
 assert.equal(en.note("inpatient.deaths",""),"","a total with every ward in is not partial");
 const row=responses[0].rows.find(r=>r.indicator==="inpatient.deaths"&&r.breakdown.ward==="SURG");
 assert.equal(row.status,"OBSERVED");assert.equal(row.source,"PAPER_REGISTER");assert.equal(row.reviewed,true);
});

test("an entry not yet reviewed is shown and says so; a rejected one is ignored; the latest entry wins",()=>{
 let r=applyPaperRegisters([inpatient()],["SURG"],[entry({status:"ENTERED"})]);
 let en=shown(r.responses,"en");
 assert.equal(en.cell("inpatient.deaths","SURG"),"2");
 assert.equal(en.note("inpatient.deaths","SURG"),"From the paper register, not yet reviewed");
 assert.equal(shown(r.responses,"fr").note("inpatient.deaths","SURG"),"Repris du registre papier, pas encore vérifié");
 assert.equal(r.responses[0].rows.find(x=>x.breakdown.ward==="SURG").reviewed,false);
 assert.deepEqual(r.outstanding.map(o=>o.indicatorKey),["inpatient.admissions"]);

 r=applyPaperRegisters([inpatient()],["SURG"],[entry({status:"REJECTED"})]);
 assert.equal(shown(r.responses,"en").cell("inpatient.deaths","SURG"),"Missing");
 assert.equal(r.outstanding.length,2);

 r=applyPaperRegisters([inpatient()],["SURG"],[
  entry({id:"old",value:"2",enteredAt:"2026-12-01T09:00:00Z"}),
  entry({id:"new",value:"3",status:"ENTERED",enteredAt:"2026-12-02T09:00:00Z"}),
  entry({id:"bad",value:"9",status:"REJECTED",enteredAt:"2026-12-03T09:00:00Z"})]);
 en=shown(r.responses,"en");
 assert.equal(en.cell("inpatient.deaths","SURG"),"3");
 assert.equal(en.note("inpatient.deaths","SURG"),"From the paper register, not yet reviewed");
});

test("an entry counts only for the same indicator, ward and period",()=>{
 for(const other of [{periodStart:"2026-10-01",periodEnd:"2026-10-31"},{periodEnd:"2026-11-29"},{breakdown:{ward:"MED"}},{breakdown:{}},{breakdown:{ward:"SURG",sex:"female"}},
  {indicatorKey:"inpatient.discharges"},{breakdown:null}]){
  const r=applyPaperRegisters([inpatient()],["SURG"],[entry(other)]);
  assert.equal(shown(r.responses,"en").cell("inpatient.deaths","SURG"),"Missing",JSON.stringify(other));
 }
 // A value the service sends as a number is still text, and a day sent with a time still names the day.
 const r=applyPaperRegisters([inpatient()],["SURG"],[entry({value:7,periodStart:FROM+"T00:00:00Z"})]);
 assert.equal(shown(r.responses,"en").cell("inpatient.deaths","SURG"),"7");
});

test("wards that are not on a paper register are untouched, and nothing given is changed",()=>{
 const given=[inpatient()],wards=["SURG"],entries=[entry()];
 const before=JSON.stringify([given,wards,entries]);
 const {responses}=applyPaperRegisters(given,wards,entries);
 assert.equal(JSON.stringify([given,wards,entries]),before);
 assert.notEqual(responses[0],given[0]);
 for(const ward of ["MED","OPD-ONLY"])for(const key of ["inpatient.deaths","inpatient.admissions"]){
  const a=given[0].rows.find(x=>x.indicator===key&&x.breakdown.ward===ward),b=responses[0].rows.find(x=>x.indicator===key&&x.breakdown.ward===ward);
  assert.deepEqual(b,a);
 }
 // No paper ward at all: the same figures, no marker, nothing outstanding.
 const none=applyPaperRegisters(given,[],entries);
 assert.deepEqual(none.responses,given);assert.deepEqual(none.outstanding,[]);
 assert.deepEqual(applyPaperRegisters(null,null,null),{responses:[],outstanding:[]});
});

test("an electronic count of a paper ward is never shown: its record is incomplete",()=>{
 const {responses,outstanding}=applyPaperRegisters([inpatient()],["SURG"],[]);
 const en=shown(responses,"en");
 assert.equal(en.cell("inpatient.admissions","SURG"),"Missing");
 assert.equal(en.cell("inpatient.admissions",""),"14");
 assert.equal(en.note("inpatient.admissions",""),"Partial: 1 ward not yet reported");
 assert.equal(outstanding.length,2,"one line per indicator and ward, none twice");
 const two=applyPaperRegisters([inpatient(),inpatient()],["SURG","MED","SURG"],[]);
 assert.equal(two.outstanding.length,4);
 assert.equal(shown([two.responses[0]],"en").note("inpatient.deaths",""),"Partial: 2 wards not yet reported");
 assert.equal(shown([two.responses[0]],"fr").note("inpatient.deaths",""),"Partiel : 2 unités n'ont pas encore transmis leurs totaux");
});

test("the row keeps a code, the files hold the words of their language, and reading a file back gives the code again",()=>{
 const {responses}=applyPaperRegisters([inpatient()],["SURG"],[entry()]);
 const en=table.flatRows(responses,"Example Hospital","en"),fr=table.flatRows(responses,"Example Hospital","fr");
 assert.equal(table.digest(en),table.digest(fr));
 assert.notEqual(table.digest(en),table.digest(table.flatRows([inpatient()],"Example Hospital","en")));
 assert.equal(en.find(r=>r.dims.ward==="SURG"&&r.indicatorKey==="inpatient.deaths").note,"PAPER_REGISTER");
 for(const lang of ["en","fr"]){
  const cells=table.tableCells(en,lang);
  const at=cells.columns.indexOf("note");
  // No internal code is written to a file: the note cell is what the screen and the printout say.
  for(const line of cells.rows)assert.doesNotMatch(line.join("|"),/PAPER_REGISTER|PARTIAL_WARDS|OBSERVED|NOT_APPLICABLE/,lang);
  assert.ok(cells.rows.some(line=>line[at]===table.noteLabel("PAPER_REGISTER",lang)),lang);
  const back=table.rowsFromCells(cells.columns,cells.rows);
  assert.equal(table.agreement(en,back).equal,true,lang);
  assert.equal(back.find(r=>r.dims.ward==="SURG"&&r.indicatorKey==="inpatient.deaths").note,"PAPER_REGISTER",lang);
  assert.equal(table.digest(back),table.digest(en),lang);
 }
 const partial=table.flatRows(applyPaperRegisters([inpatient()],["SURG","MED"],[]).responses,"Example Hospital","en");
 const text=csv.statCsv(partial,{lang:"en"}),texte=csv.statCsv(partial,{lang:"fr"});
 assert.doesNotMatch(text+texte,/PAPER_REGISTER|PARTIAL_WARDS/);
 assert.match(text,/Partial: 2 wards not yet reported/);assert.match(text,/,Missing,/);
 assert.match(texte,/Partiel : 2 unités n'ont pas encore transmis leurs totaux/);assert.match(texte,/,Manquant,/);
 assert.equal(table.agreement(partial,csv.parseCsv(texte).rows).equal,true);
 assert.match(csv.statCsv(en,{}),/From the paper register/,"English when no language is given");
 // The words of a not-captured reason are still found through the same function.
 assert.equal(table.noteLabel("NO_SOURCE_FIELD","en"),table.reasonLabel("NO_SOURCE_FIELD","en"));
 assert.equal(table.noteLabel("","fr"),"");
});

test("the ward codes of the setting: the stored list of codes, cleaned",()=>{
 assert.deepEqual(paperWardCodes({settings:[{key:"stat_paper_register_wards",type:"CODES",value:[{code:"SURG",en:"Surgery",fr:"Chirurgie"},{code:"OPD-ONLY",en:"x",fr:"x"},{code:"SURG",en:"y",fr:"y"}]}]}),["SURG","OPD-ONLY"]);
 assert.deepEqual(paperWardCodes({settings:[{key:"stat_paper_register_wards",type:"CODES",value:[]}]}),[]);
 assert.deepEqual(paperWardCodes({settings:[{key:"export_ttl_hours",type:"INTEGER",value:24}]}),[]);
 assert.deepEqual(paperWardCodes({settings:[{key:"stat_paper_register_wards",value:[{code:"has space"},{code:""},{code:7},null,"MAT.1"]}]}),["MAT.1"]);
 assert.deepEqual(paperWardCodes(null),[]);
});
