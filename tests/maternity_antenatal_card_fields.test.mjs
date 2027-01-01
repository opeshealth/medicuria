// Launch test MA2 (28 December 2026): the antenatal visit had only pressure, weight, fundal height, fetal heart and a note. A standard antenatal card
// also keeps the urine protein, the haemoglobin, the dose of malaria prevention and of tetanus vaccine, iron, and how the baby lies. They are optional
// boxes on the same form, kept by the maternity service (V1631) and shown with each visit.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {HAEMOGLOBIN_MAX,HAEMOGLOBIN_MIN,MALARIA_DOSES,PRESENTATION,TETANUS_DOSES,URINE_PROTEIN,cardBody,cardLine,cardProblem,choices,doseChoices} from "../apps/web/lib/maternity/antenatal-card.ts";

// Line ends differ between a Windows checkout and the build machine: every source is read with plain line ends.
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const J="services/clinical-core/src/main/java/org/medicuria/nursing/";
const jdbc=read(J+"MaternityJdbc.java"),handler=read(J+"MaternityHttpHandler.java"),sql=read("services/clinical-core/db/migration/V1631__m10_antenatal_card_fields.sql"),undo=read("services/clinical-core/db/undo/U1631__m10_antenatal_card_fields.sql");
const forms=read("apps/web/components/wards-maternity/maternity-forms.ts"),page=read("apps/web/components/wards-maternity/MaternityDrawn.tsx");
const contract=JSON.parse(read("contracts/openapi/medicuria-maternity-v1.json"));

test("an empty box is sent as empty, a filled one as its value",()=>{
 assert.deepEqual(cardBody({}),{urineProtein:null,haemoglobinGdl:null,malariaPreventionDose:null,tetanusDose:null,ironFolateGiven:null,presentation:null});
 assert.deepEqual(cardBody({urine:"PLUS_2",hb:"10,5",iptp:"2",td:"1",iron:"1",lie:"BREECH"}),{urineProtein:"PLUS_2",haemoglobinGdl:10.5,malariaPreventionDose:2,tetanusDose:1,ironFolateGiven:true,presentation:"BREECH"});
 assert.equal(cardBody({iron:""}).ironFolateGiven,null,"an unticked box is not a recorded refusal");
});

test("a haemoglobin outside the service's limits is said before anything is sent, in both languages",()=>{
 for(const ok of ["","2","10.1","10.5","25"])assert.equal(cardProblem({hb:ok},"en"),null,ok);
 for(const bad of ["1.9","25.1","10.55","abc"])assert.match(cardProblem({hb:bad},"en"),/Haemoglobin goes from 2 to 25 g\/dL/,bad);
 assert.match(cardProblem({hb:"40"},"fr"),/L'hémoglobine va de 2 à 25 g\/dL/);
});

test("the list of visits says what was tested and given, in English and French, and nothing for an old visit",()=>{
 assert.equal(cardLine({},"en"),"");assert.equal(cardLine({urineProtein:null,haemoglobinGdl:null,ironFolateGiven:null},"fr"),"");
 const all={urineProtein:"PLUS_1",haemoglobinGdl:10.5,malariaPreventionDose:2,tetanusDose:1,ironFolateGiven:true,presentation:"CEPHALIC"};
 assert.equal(cardLine(all,"en"),"Urine protein + · Hb 10.5 g/dL · Malaria prevention (SP) dose 2 · Tetanus vaccine dose 1 · Iron and folic acid given · Head first (cephalic)");
 assert.equal(cardLine(all,"fr"),"Protéines urinaires + · Hb 10.5 g/dL · Prévention du paludisme (SP) dose 2 · Vaccin antitétanique dose 1 · Fer et acide folique donnés · Tête en bas (céphalique)");
 assert.equal(cardLine({urineProtein:"UNKNOWN_CODE"},"en"),"","a code this page does not know is not shown as if it were words");
});

test("the choices and the limits of the page are those of the service and of the database",()=>{
 assert.match(jdbc,new RegExp('URINE_PROTEIN=List\\.of\\('+Object.keys(URINE_PROTEIN).map(k=>'"'+k+'"').join(",")+'\\)'));
 assert.match(jdbc,new RegExp('PRESENTATION=List\\.of\\('+Object.keys(PRESENTATION).map(k=>'"'+k+'"').join(",")+'\\)'));
 assert.match(jdbc,new RegExp('range\\(malariaPreventionDose,1,'+MALARIA_DOSES+',"invalid_visit"\\)'));
 assert.match(jdbc,new RegExp('range\\(tetanusDose,1,'+TETANUS_DOSES+',"invalid_visit"\\)'));
 assert.match(jdbc,new RegExp('BigDecimal\\.valueOf\\('+HAEMOGLOBIN_MIN+'\\)\\)<0\\|\\|haemoglobinGdl\\.compareTo\\(BigDecimal\\.valueOf\\('+HAEMOGLOBIN_MAX+'\\)\\)>0'));
 assert.ok(sql.includes("urine_protein IN ("+Object.keys(URINE_PROTEIN).map(k=>"'"+k+"'").join(",")+")"));
 assert.ok(sql.includes("presentation IN ("+Object.keys(PRESENTATION).map(k=>"'"+k+"'").join(",")+")"));
 assert.ok(sql.includes("haemoglobin_g_dl BETWEEN "+HAEMOGLOBIN_MIN+" AND "+HAEMOGLOBIN_MAX));
 assert.ok(sql.includes("malaria_prevention_dose BETWEEN 1 AND "+MALARIA_DOSES));assert.ok(sql.includes("tetanus_dose BETWEEN 1 AND "+TETANUS_DOSES));
 const body=contract.paths["/pregnancies/{pregnancyId}/visits"].post.requestBody.content["application/json"].schema;
 assert.deepEqual(body.required,["commandId","bloodPressure","weightKg","nextVisitOn"],"every card field is optional");
 assert.deepEqual(body.properties.urineProtein.enum,[...Object.keys(URINE_PROTEIN),null]);assert.deepEqual(body.properties.presentation.enum,[...Object.keys(PRESENTATION),null]);
 assert.equal(body.properties.malariaPreventionDose.maximum,MALARIA_DOSES);assert.equal(body.properties.tetanusDose.maximum,TETANUS_DOSES);
 assert.equal(body.properties.haemoglobinGdl.minimum,HAEMOGLOBIN_MIN);assert.equal(body.properties.haemoglobinGdl.maximum,HAEMOGLOBIN_MAX);
 assert.deepEqual(doseChoices("en",3),[["1","Dose 1"],["2","Dose 2"],["3","Dose 3"]]);
 assert.deepEqual(choices("fr",PRESENTATION)[1],["BREECH","Siège"]);
});

test("the service takes the six fields as optional, keeps them and answers them with each visit",()=>{
 for(const f of ["urineProtein","haemoglobinGdl","malariaPreventionDose","tetanusDose","ironFolateGiven","presentation"]){
  assert.match(handler,new RegExp('case "pregnancies/visits"->\\{allow\\(b,Set\\.of\\("commandId","bloodPressure","weightKg","nextVisitOn"\\),Set\\.of\\([^)]*"'+f+'"'),f);
  assert.ok(jdbc.slice(jdbc.indexOf("String VISIT="),jdbc.indexOf("public Map<String,Object> visits(")).includes('\\"'+f+'\\"')||f==="presentation",f);
 }
 const insert=jdbc.slice(jdbc.indexOf("INSERT INTO maternity_antenatal_visits"),jdbc.indexOf('event(c,a,"maternity_visit",id,1,"visit_recorded"'));
 for(const col of ["urine_protein","haemoglobin_g_dl","malaria_prevention_dose","tetanus_dose","iron_folate_given","presentation"]){assert.ok(insert.includes(col),col);assert.ok(sql.includes("ADD COLUMN "+col+" "),col);assert.ok(undo.includes("DROP COLUMN IF EXISTS "+col),col);}
 const names=insert.slice(insert.indexOf("(")+1,insert.indexOf(") VALUES")).replace(/"\s*\+"/g,"").split(","),marks=insert.match(/VALUES \(([?,]+)\)/)[1].split(",");
 assert.equal(names.length,24);assert.equal(marks.length,names.length,"one value for each column");
 assert.match(undo,/RAISE EXCEPTION 'U1631 stopped/,"the undo refuses to lose what was recorded");
 // The earlier way of recording a visit (the phone, the tests) still works: no card.
 assert.match(jdbc,/return recordVisit\(a,command,pregnancy,bp,weightKg,fundal,fhr,note,next,AntenatalCard\.EMPTY,now\);/);
});

test("the boxes are on the antenatal visit form, optional, in English and French, and the visit sends and shows them",()=>{
 const visit=forms.slice(forms.indexOf('case "visit":'),forms.indexOf('case "reading":'));
 for(const name of ["lie","urine","hb","iptp","td","iron"]){
  const field=visit.match(new RegExp('\\{name:"'+name+'",label:pick\\(l,"[^"]+","[^"]+"\\)[^}]*\\}'));
  assert.ok(field,name);assert.doesNotMatch(field[0],/required/,name+" is optional");
 }
 assert.ok(visit.indexOf('name:"fhr"')<visit.indexOf('name:"lie"')&&visit.indexOf('name:"iron"')<visit.indexOf('name:"note"'),"between the measurements and the note");
 assert.match(page,/const wrong=cardProblem\(v,locale\);if\(wrong\)return wrong;/);
 assert.match(page,/nextVisitOn:v\.next,\.\.\.cardBody\(v\)\}/);
 assert.equal(page.split('why("Tests and prevention","Examens et prévention")').length-1,2,"on the screen and on the paper");
 assert.match(page,/cardLine\(x,locale\)\|\|"—"/);
});
