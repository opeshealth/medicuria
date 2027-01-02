// The laboratory's printable lists: what the services answer, turned into the sheet that is printed.
// Run: node --test tests/print_lists_laboratory.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {analyserList,controlPlan,controlRuns,criticalLimits,labPrices,labStockList,outsideLabs,panels,sampleGuide,sentOut,testCatalogue,testRanges} from "../apps/web/lib/print-lists/laboratory.ts";
import {listPaper} from "../apps/web/components/print-lists/paper.ts";

const say=c=>c==null||c===""?"–":typeof c==="object"?c.text||"–":String(c);
const tone=c=>c&&typeof c==="object"?c.tone:undefined;
const flat=sheet=>sheet.sections.flatMap(x=>x.rows.map(r=>r.map(say)));
const row=(sheet,name)=>sheet.sections.flatMap(x=>x.rows).find(r=>say(r[0])===name||say(r[1])===name);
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
 assert.deepEqual(x.cols.map(c=>c.label[0]),["Test","Result line","LOINC code","Specimen","Sex","Age","Unit","Low","Normal","High","Critical low","Critical high","Time to result"]);
 assert.deepEqual(k.map(say),["Potassium","K","–","Serum","All","All ages","mmol/L","below 3.5","3.5 to 5.1","above 5.1","below 2.5","above 6.5","45 min"]);
 assert.deepEqual(k.slice(7,12).map(tone),["danger","normal","danger","critical","critical"]);
 const [hb,wbc]=x.sections[1].rows;
 assert.equal(say(hb[8]),"12.0 to 17.0");assert.equal(say(hb[10]),"below 7.0");assert.deepEqual([say(hb[11]),tone(hb[11])],["Not set","muted"]);
 assert.deepEqual(wbc.map(say),["Full blood count","WBC","–","Blood","–","–","–","–","To be written","–","Not set","Not set","2 h"]);
 assert.equal(x.legend.length,4);
 assert.ok(x.facts.some(f=>f[1]==="2 of 4"));
 assert.ok(x.notes.some(n=>n.startsWith("1 approved")),"a range of a retired test is counted, not printed");
 assert.ok(!JSON.stringify(x).includes("Retired test"));
});
test("ranges: a LOINC code is printed only when the code system is LOINC",()=>{
 const code=(terminologySystem,terminologyCode)=>say(testRanges({tests:[T("K","Potassium",null,"SERUM",["K"],{terminologySystem,terminologyCode})],refs,crits,lang:"en"}).sections[0].rows[0][2]);
 assert.equal(code("http://loinc.org","2823-3"),"2823-3");
 for(const other of ["urn:medicuria:hospital-local","urn:medicuria:cm-national-lab","http://loinc.org.example",null])assert.equal(code(other,"K-1"),"–");
});
test("ranges: a value equal to a critical limit keeps its own words",()=>{
 const own=[L("CRITICAL_LIMIT","K","K","mmol/L","2.5","6.5",{includesLower:true,includesUpper:true})],at=lang=>flat(testRanges({tests:[tests[1]],refs,crits:own,lang}))[0].slice(10,12);
 assert.deepEqual(at("en"),["at or below 2.5","from 6.5"]);assert.deepEqual(at("fr"),["jusqu’à 2.5","à partir de 6.5"]);
});
test("ranges: what is not recorded is an empty box to write in on the verification copy, and words on the ordinary one",()=>{
 const sheet=testRanges({tests,refs,crits,lang:"en"}),paper=check=>listPaper({sheet,title:"R",id:"lab-ranges",reference:"RNG-1",date:"2026-12-23",lang:"en",check}).sections.find(q=>q.type==="table").rows.find(r=>r[2]==="WBC").slice(1).map(c=>c&&typeof c==="object"?c.text:c);
 assert.deepEqual([3,8,9,11,12].map(i=>paper(true)[i-1]),["\u00a0","\u00a0","To be written","\u00a0","\u00a0"]);
 assert.deepEqual([3,8,9,11,12].map(i=>paper(false)[i-1]),["–","–","To be written","Not set","Not set"]);
});
test("ranges and catalogue: no money, in any word",()=>{
 for(const lang of ["en","fr"])for(const x of [testRanges({tests,refs,crits,lang}),testCatalogue({tests,refs,crits,lang})])assert.doesNotMatch(JSON.stringify(x),/price|prix|XAF|FCFA|5\u202f000/i);
});
test("ranges: one line for each group of patients once the service gives groups",()=>{
 const own=[L("REFERENCE_INTERVAL","K","K","mmol/L","3","5",{appliesToSex:"FEMALE",ageFromDays:null,ageToDays:null}),L("REFERENCE_INTERVAL","K","K","mmol/L","4","6",{appliesToSex:null,ageFromDays:0,ageToDays:28}),refs[2]];
 const x=testRanges({tests:[tests[1]],refs:own,crits,lang:"fr"});
 assert.deepEqual(flat(x).map(r=>[r[4],r[5],r[8],r[10]]),[["Tous","Tous les âges","3.5 à 5.1","sous 2.5"],["Femmes","Tous les âges","3 à 5","sous 2.5"],["Tous","De 0 jours à 28 jours","4 à 6","sous 2.5"]]);
});
test("ranges: a one-sided range is written in words, and two tests of one name carry their code",()=>{
 const x=testRanges({tests:[T("A","Glucose",null,"BLOOD",["GLU"]),T("B","Glucose",null,"SERUM",["GLU"])],refs:[L("REFERENCE_INTERVAL","A","GLU","mmol/L",null,"5")],crits:[],lang:"fr"});
 assert.deepEqual(flat(x).map(r=>[r[0],r[8]]),[["Glucose (A)","5 ou moins"],["Glucose (B)","À écrire"]]);
});
test("catalogue and ranges: what waits for approval is printed and says so; an approved value is never replaced by a proposal",()=>{
 const P={status:"PROPOSED"},more=[...tests,T("CULT","Culture","MICROBIOLOGY","PUS",["A","B","C"],P),T("K","Potassium, new name","BIOCHEMISTRY","SERUM",["K"],{...P,version:2})];
 const some=[...refs,L("REFERENCE_INTERVAL","FBC","WBC","G/L","4","10",P),L("REFERENCE_INTERVAL","FBC","WBC","G/L","4","11",{...P,version:2}),L("REFERENCE_INTERVAL","K","K","mmol/L","1","9",{...P,version:2})];
 const x=testRanges({tests:more,refs:some,crits,lang:"en"}),rows=x.sections.flatMap(q=>q.rows);
 const wbc=rows.find(r=>say(r[1])==="WBC");assert.deepEqual([say(wbc[8]),tone(wbc[8])],["4 to 11 · waiting for approval","high"]);
 assert.deepEqual(rows.filter(r=>say(r[1])==="K").map(r=>[say(r[0]),say(r[8]),tone(r[8])]),[["Potassium","3.5 to 5.1","normal"]]);
 const cult=rows.filter(r=>say(r[0]).startsWith("Culture"));assert.deepEqual(cult.map(r=>[say(r[0]),tone(r[0]),say(r[1])]),[["Culture · waiting for approval","high","3 result lines"]]);
 assert.ok(x.legend.some(l=>l.tone==="high"));assert.ok(rows.every(r=>r.length===x.cols.length));
 const c=testCatalogue({tests:more,refs:some,crits,lang:"fr"});
 assert.ok(flat(c).some(r=>r[1]==="Culture · en attente d’approbation"));assert.ok(!JSON.stringify(c).includes("new name"));
 assert.ok(c.facts.some(f=>f[0]==="En attente d’approbation"&&f[1]==="1"));
});
test("critical limits: only the approved ones, and the count of lines without one",()=>{
 const x=criticalLimits({tests,crits,lang:"fr"});
 assert.deepEqual(flat(x),[["Potassium","K","mmol/L","Tous","Critique bas sous 2.5","Critique haut au-dessus de 6.5"],["Full blood count","HB","g/dL","Tous","Critique bas sous 7.0","Non fixé"]]);
 assert.equal(x.facts[2][1],"2");
});
test("catalogue: sample, tube, unit and time, without a price",()=>{
 const x=testCatalogue({tests,refs,crits,lang:"en"});
 assert.deepEqual(row(x,"Full blood count").map(say),["FBC","Full blood count","Blood","EDTA, purple cap","3 mL","2","g/dL","2 h"]);
 assert.deepEqual(row(x,"Potassium").map(say),["K","Potassium","Serum","–","–","1","mmol/L","45 min"]);
 assert.equal(x.cols.length,8);assert.equal(testCatalogue({tests,refs,crits,lang:"fr"}).sections[0].title,"Biochimie");
});
test("tubes: grouped by sample and tube, a missing tube is said",()=>{
 const x=sampleGuide({tests,lang:"fr"});
 assert.deepEqual(x.sections.map(q=>q.title),["Écouvillon · récipient non renseigné","Sang · EDTA, purple cap","Sérum · récipient non renseigné"]);
 assert.deepEqual(x.sections[1].rows[0].map(say),["Full blood count","3 mL","Mix gently","Hématologie"]);
});
test("prices: a test without a price says so in red, never 0; cents and two currencies are kept",()=>{
 const x=labPrices({tests,prices,lang:"en"});
 assert.equal(say(row(x,"Potassium")[4]),"No price");assert.equal(x.facts[2][1],"1");assert.equal(x.notes.length,1);
 const two=labPrices({tests,prices:[prices[0],{testCode:"K",amountMinor:1250,currency:"EUR"},{testCode:"MAL",amountMinor:null,currency:"EUR"}],lang:"en"});
 assert.equal(say(row(two,"Potassium")[4]),"12.50\u00a0EUR");assert.equal(say(row(two,"Full blood count")[4]),"5\u202f000\u00a0XAF");assert.equal(say(row(two,"Écouvillon test")[4]),"No price");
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
 assert.deepEqual(flat(x)[0],["2026-12-21 08:00","Niveau 1","A7","10.1 g/dL","10 g/dL","± 0.5","Échoué","Repeated"]);assert.equal(x.alerts.length,0);
 const full=controlRuns({runs:Array.from({length:200},()=>run("2026-12-20T08:00:00Z","PASSED")),analyzers:undefined,lang:"en",fmt});
 assert.equal(full.sections[0].title,"XN");assert.equal(full.alerts.length,1);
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
 for(const lang of ["en","fr"])for(const x of [testRanges({tests,refs,crits,lang}),testCatalogue({tests,refs,crits,lang}),criticalLimits({tests,crits,lang}),sampleGuide({tests,lang}),labPrices({tests,prices,lang}),panels({tests,refs,lang}),
  testRanges({tests:[],refs:[],crits:[],lang}),labPrices({tests:[],prices:[],lang}),analyserList({analyzers:[],lang,fmt}),controlRuns({runs:[],analyzers:[],lang,fmt}),controlPlan({summary:null,lang}),outsideLabs({labs:[],lang}),sentOut({sendouts:[],lang,fmt,currency:null})]){
  for(const q of x.sections)for(const r of q.rows)assert.equal(r.length,x.cols.length);
  for(const c of x.cols)assert.ok(c.label[0]&&c.label[1]);
  assert.ok(x.cols.reduce((n,c)=>n+parseFloat(c.width),0)<=100);
 }
});
