// The laboratory's printable lists: what the services answer, turned into the sheet that is printed.
// Run: node --test tests/print_lists_laboratory.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {analyserList,controlPlan,controlRuns,criticalLimits,labPrices,labStockList,outsideLabs,panels,sampleGuide,sentOut,testCatalogue,testRanges} from "../apps/web/lib/print-lists/laboratory.ts";

const say=c=>c==null||c===""?"–":typeof c==="object"?c.text:String(c);
const tone=c=>c&&typeof c==="object"?c.tone:undefined;
const flat=sheet=>sheet.sections.flatMap(x=>x.rows.map(r=>r.map(say)));
const row=(sheet,name)=>sheet.sections.flatMap(x=>x.rows).find(r=>say(r[0])===name);
const fmt={day:v=>v.split("-").reverse().join("/"),time:v=>v.slice(0,16).replace("T"," "),today:"2026-12-23"};

// GET /api/v1/clinical/lab/config/TEST | REFERENCE_INTERVAL | CRITICAL_LIMIT (LabConfigService.list): numbers of a range are strings.
const T=(testCode,display,sectionCode,specimenTypeCode,requiredAnalytes,more={})=>({configId:"c-"+testCode,kind:"TEST",testCode,display,sectionCode,specimenTypeCode,requiredAnalytes,readyInMinutes:null,containerText:null,volumeMl:null,collectionNote:null,status:"ACTIVE",version:1,...more});
const L=(kind,testCode,analyteCode,unit,lowerBound,upperBound,more={})=>({kind,testCode,analyteCode,unit,lowerBound,upperBound,status:"ACTIVE",version:1,...more});
const tests=[
 T("FBC","Full blood count","HEMATOLOGY","BLOOD",["HB","WBC"],{containerText:"EDTA, purple cap",volumeMl:"3",readyInMinutes:120,collectionNote:"Mix gently"}),
 T("K","Potassium","BIOCHEMISTRY","SERUM",["K"],{readyInMinutes:45}),
 T("MAL","Écouvillon test",null,"SWAB",["PARASITES"]),
 T("OLD","Retired test","HEMATOLOGY","BLOOD",["X"],{status:"RETIRED"}),
];
const refs=[L("REFERENCE_INTERVAL","FBC","HB","g/dL","12.0","17.0"),L("REFERENCE_INTERVAL","FBC","HB","g/dL","1","2",{status:"RETIRED"}),L("REFERENCE_INTERVAL","K","K","mmol/L","3.5","5.1"),L("REFERENCE_INTERVAL","OLD","X","u","1","2")];
const crits=[L("CRITICAL_LIMIT","FBC","HB","g/dL","7.0",null),L("CRITICAL_LIMIT","K","K","mmol/L","2.5","6.5"),L("CRITICAL_LIMIT","K","K","mmol/L","1","9",{status:"PROPOSED"})];
const prices=[{testCode:"FBC",amountMinor:5000,currency:"XAF",chargeCode:"C1"},{testCode:"FBC",amountMinor:1,currency:"XAF",chargeCode:"C1"}];

test("ranges: every line with its words and colours, by section, and nothing made up",()=>{
 const x=testRanges({tests,refs,crits,lang:"en"});
 assert.deepEqual(x.sections.map(q=>q.title),["Biochemistry","Hematology","Section not recorded"]);
 const k=row(x,"Potassium");
 assert.deepEqual(k.map(say),["Potassium","K","mmol/L","Everyone","Low below 3.5","3.5 – 5.1","High above 5.1","Critical low below 2.5","Critical high above 6.5"]);
 assert.deepEqual(k.slice(4).map(tone),["low","normal","high","danger","danger"]);
 const [hb,wbc]=x.sections[1].rows;
 assert.equal(say(hb[5]),"12.0 – 17.0");assert.equal(say(hb[7]),"Critical low below 7.0");assert.deepEqual([say(hb[8]),tone(hb[8])],["Not set","muted"]);
 assert.deepEqual(wbc.map(say),["Full blood count","WBC","–","–","–","Not set","–","Not set","Not set"]);
 assert.equal(x.legend.length,5);assert.equal(x.cols.length,9);
 assert.ok(x.facts.some(f=>f[1]==="2 of 4"));
 assert.ok(x.notes.some(n=>n.startsWith("1 approved")),"a range of a retired test is counted, not printed");
 assert.ok(!JSON.stringify(x).includes("Retired test"));
});
test("ranges: one line for each group of patients once the service gives groups",()=>{
 const own=[L("REFERENCE_INTERVAL","K","K","mmol/L","3","5",{appliesToSex:"FEMALE",ageFromDays:null,ageToDays:null}),L("REFERENCE_INTERVAL","K","K","mmol/L","4","6",{appliesToSex:null,ageFromDays:0,ageToDays:28}),refs[2]];
 const x=testRanges({tests:[tests[1]],refs:own,crits,lang:"fr"});
 assert.deepEqual(flat(x).map(r=>[r[3],r[5],r[7]]),[["Tous","3.5 – 5.1","Critique bas sous 2.5"],["Femmes","3 – 5","Critique bas sous 2.5"],["De 0 jours à 28 jours","4 – 6","Critique bas sous 2.5"]]);
});
test("ranges: a one-sided range is written in words, and two tests of one name carry their code",()=>{
 const x=testRanges({tests:[T("A","Glucose",null,"BLOOD",["GLU"]),T("B","Glucose",null,"SERUM",["GLU"])],refs:[L("REFERENCE_INTERVAL","A","GLU","mmol/L",null,"5")],crits:[],lang:"fr"});
 assert.deepEqual(flat(x).map(r=>[r[0],r[5]]),[["Glucose (A)","5 ou moins"],["Glucose (B)","Non fixé"]]);
});
test("critical limits: only the approved ones, and the count of lines without one",()=>{
 const x=criticalLimits({tests,crits,lang:"fr"});
 assert.deepEqual(flat(x),[["Potassium","K","mmol/L","Tous","Critique bas sous 2.5","Critique haut au-dessus de 6.5"],["Full blood count","HB","g/dL","Tous","Critique bas sous 7.0","Non fixé"]]);
 assert.equal(x.facts[2][1],"2");
});
test("catalogue: sample, tube, unit, time and price; refused prices leave the column out and say so",()=>{
 const x=testCatalogue({tests,refs,crits,prices,lang:"en"});
 assert.deepEqual(row(x,"Full blood count").map(say),["Full blood count","Blood","EDTA, purple cap","3 mL","2","g/dL","2 h","5\u202f000"]);
 assert.deepEqual(row(x,"Potassium").map(say),["Potassium","Serum","–","–","1","mmol/L","45 min","–"]);
 assert.deepEqual(x.cols.at(-1).label,["Price (XAF)","Prix (XAF)"]);
 const none=testCatalogue({tests,refs,crits,prices:null,lang:"fr"});
 assert.equal(none.cols.length,7);assert.equal(none.sections[0].rows[0].length,7);assert.match(none.notes[0],/^Les prix ne figurent pas/);
 assert.equal(none.sections[0].title,"Biochimie");
});
test("tubes: grouped by sample and tube, a missing tube is said",()=>{
 const x=sampleGuide({tests,lang:"fr"});
 assert.deepEqual(x.sections.map(q=>q.title),["Écouvillon · récipient non renseigné","Sang · EDTA, purple cap","Sérum · récipient non renseigné"]);
 assert.deepEqual(x.sections[1].rows[0].map(say),["Full blood count","3 mL","Mix gently","Hématologie"]);
});
test("prices: a test without a price is a dash, never 0; cents and two currencies are kept",()=>{
 const x=labPrices({tests,prices,lang:"en"});
 assert.equal(say(row(x,"Potassium")[3]),"–");assert.equal(x.facts[2][1],"1");assert.equal(x.notes.length,1);
 const two=labPrices({tests,prices:[prices[0],{testCode:"K",amountMinor:1250,currency:"EUR"},{testCode:"MAL",amountMinor:null,currency:"EUR"}],lang:"en"});
 assert.equal(say(row(two,"Potassium")[3]),"12.50\u00a0EUR");assert.equal(say(row(two,"Full blood count")[3]),"5\u202f000\u00a0XAF");assert.equal(say(row(two,"Écouvillon test")[3]),"–");
});
test("panels: only the tests with several results, each line once",()=>{
 const x=panels({tests,refs,lang:"en"});
 assert.deepEqual(x.sections,[{title:"Full blood count · Hematology · Blood",rows:[["HB","g/dL"],["WBC",null]]}]);
});
test("stock: lots by expiry, undated stock and empty items are not hidden",()=>{
 const item=(itemId,title,onHand,more={})=>({itemId,sku:"S"+itemId,title,titleFr:null,unit:"box",issueUnit:null,onHand,reorderPoint:null,retired:false,...more});
 const lot=(itemId,l,days,expiryDate,onHand)=>({itemId,sku:"S"+itemId,title:"x",lot:l,bin:"A1",onHand,reserved:0,held:0,expiryDate,daysToExpiry:days,status:days<0?"EXPIRED":"EXPIRING"});
 const lots=[lot("1","L3",400,"2028-01-27",4),lot("1","L1",-3,"2026-12-20",2),lot("1","L2",10,"2027-01-02",3),lot("9","Z",10,"2027-01-02",3)];
 const x=labStockList({items:[item("1","CRP reagent",10,{titleFr:"Réactif CRP",reorderPoint:20}),item("2","EDTA tube",0),item("3","Old reagent",0,{retired:true}),item("9","Bed sheet",3)],lots,warned:[lots[1],lots[2]],reorder:[{itemId:"1",belowReorderPoint:true}],words:["REAGENT","TUBE"],lang:"fr",fmt});
 assert.deepEqual(flat(x),[["EDTA tube","–","–","–","0","box","–","Rupture de stock"],["Réactif CRP","L1","20/12/2026","A1","2","box","20","Périmé · Stock bas"],["Réactif CRP","L2","02/01/2027","A1","3","box","20","Expire bientôt · Stock bas"],["Réactif CRP","L3","27/01/2028","A1","4","box","20","Stock bas"],["Réactif CRP","–","Non renseignée","–","1","box","20","Stock bas"]]);
 assert.deepEqual(x.facts.map(f=>f[1]),["2","1","1","1","1"]);assert.equal(x.notes.length,1);
 assert.equal(labStockList({items:[],lots:[],warned:[],reorder:[],words:undefined,lang:"en",fmt}).notes.length,2);
});
test("analysers: state, last control and overdue service in words",()=>{
 const x=analyserList({analyzers:[{analyzerCode:"XN",display:"Sysmex XN",locationText:null,status:"OUT_OF_SERVICE",lastQcOutcome:"FAILED",lastQcAt:"2026-12-22T08:00:00Z",nextServiceOn:"2026-12-01"},{analyzerCode:"C1",display:"Cobas",locationText:"Room 2",status:"ONLINE",lastQcOutcome:null,lastQcAt:null,nextServiceOn:null}],lang:"fr",fmt});
 assert.deepEqual(flat(x),[["Cobas","Room 2","En ligne","–","–","–"],["Sysmex XN","–","Hors service","Échoué","2026-12-22 08:00","En retard : 01/12/2026"]]);
});
test("controls: by analyser, newest first; a full answer says that older ones are missing",()=>{
 const run=(observedAt,outcome)=>({analyzerCode:"XN",controlLevel:"LEVEL_1",controlLot:"A7",measuredValue:"10.1",targetValue:"10",tolerance:"0.5",unit:"g/dL",outcome,note:null,actionTaken:"Repeated",observedAt});
 const x=controlRuns({runs:[run("2026-12-20T08:00:00Z","PASSED"),run("2026-12-21T08:00:00Z","FAILED")],analyzers:[{analyzerCode:"XN",display:"Sysmex XN"}],lang:"fr",fmt});
 assert.equal(x.sections[0].title,"Sysmex XN");
 assert.deepEqual(flat(x)[0],["2026-12-21 08:00","Niveau 1","A7","10.1 g/dL","10 g/dL","± 0.5","Échoué","Repeated"]);assert.equal(x.notes.length,0);
 const full=controlRuns({runs:Array.from({length:200},()=>run("2026-12-20T08:00:00Z","PASSED")),analyzers:undefined,lang:"en",fmt});
 assert.equal(full.sections[0].title,"XN");assert.equal(full.notes.length,1);
});
test("control plan: what is due today is said",()=>{
 const x=controlPlan({summary:{analyzersPlanned:1,analyzersDone:0,controlsDue:1,plan:[{analyzerCode:"XN",analyzerName:"Sysmex XN",controlLevel:"LEVEL_2",controlName:null,targetValue:null,tolerance:null,unit:null,daily:true,todayOutcome:null}]},lang:"en"});
 assert.deepEqual(flat(x),[["Level 2","–","–","–","Yes","Due"]]);assert.deepEqual(x.facts.map(f=>f[1]),["1","1","0 of 1"]);
});
test("outside laboratories and send-outs: words, late results, no patient",()=>{
 const x=outsideLabs({labs:[{name:"Zeta",testsDone:null,telephone:null,status:"PROPOSED"},{name:"Centre Pasteur",testsDone:"PCR",telephone:"+237 222",status:"ACTIVE"}],lang:"fr"});
 assert.deepEqual(flat(x),[["Centre Pasteur","PCR","+237 222","Approuvé"],["Zeta","–","–","En attente d’approbation"]]);
 const y=sentOut({sendouts:[{sendoutNo:"SO-1",patientId:"p-secret",testText:"HIV PCR",outsideLabName:"Centre Pasteur",reasonCode:"NOT_DONE_ON_SITE",resultDueOn:"2026-12-20",quotedPrice:"15000.00",status:"SENT",requestedAt:"2026-12-18T08:00:00Z",events:[]}],lang:"en",fmt,currency:"XAF"});
 assert.deepEqual(flat(y),[["2026-12-18 08:00","SO-1","HIV PCR","Not done on site","Late: 20/12/2026","15\u202f000","Sent"]]);
 assert.ok(!JSON.stringify(y).includes("p-secret"));
});
test("every list: as many cells as columns, both languages, and empty answers do not break it",()=>{
 for(const lang of ["en","fr"])for(const x of [testRanges({tests,refs,crits,lang}),testCatalogue({tests,refs,crits,prices,lang}),criticalLimits({tests,crits,lang}),sampleGuide({tests,lang}),labPrices({tests,prices,lang}),panels({tests,refs,lang}),
  testRanges({tests:[],refs:[],crits:[],lang}),labPrices({tests:[],prices:[],lang}),analyserList({analyzers:[],lang,fmt}),controlRuns({runs:[],analyzers:[],lang,fmt}),controlPlan({summary:null,lang}),outsideLabs({labs:[],lang}),sentOut({sendouts:[],lang,fmt,currency:null})]){
  for(const q of x.sections)for(const r of q.rows)assert.equal(r.length,x.cols.length);
  for(const c of x.cols)assert.ok(c.label[0]&&c.label[1]);
  assert.ok(x.cols.reduce((n,c)=>n+parseFloat(c.width),0)<=100);
 }
});
