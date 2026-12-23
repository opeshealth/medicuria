/** The icons of the drawings (3-nurse.html): the triage and vital signs cards, the bed beside every bed named, the words of a form or a list. */
import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
const require=createRequire(import.meta.url),ts=require("typescript"),{createElement}=require("react"),{renderToStaticMarkup}=require("react-dom/server");
const read=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const css=new Proxy({},{get:(_,k)=>String(k)});
function load(path){
 const out={exports:{}},js=ts.transpileModule(read(path),{compilerOptions:{module:"commonjs",jsx:"react-jsx",target:"es2022",esModuleInterop:true}}).outputText;
 new Function("require","module","exports",js)(n=>n.endsWith(".css")?{__esModule:true,default:css}:n==="./drawn-glyphs"?load("ui/drawn-glyphs.ts"):require(n),out,out.exports);
 return out.exports;
}
const glyphs=load("ui/drawn-glyphs.ts"),{BedMark}=load("ui/BedMark.tsx"),{WordIcon,iconFor}=load("ui/WordIcon.tsx");
const name=words=>iconFor(words).displayName;

test("the drawn icons keep the box and stroke of the app's other icons and are hidden from screen readers",()=>{
 for(const I of Object.values(glyphs)){const h=renderToStaticMarkup(createElement(I,{"aria-hidden":"true"}));assert.match(h,/viewBox="0 0 24 24"/);assert.match(h,/stroke-width="2"/);assert.match(h,/<path d="M/);}
 assert.match(renderToStaticMarkup(createElement(BedMark)),/aria-hidden="true"/);
 assert.match(renderToStaticMarkup(createElement(WordIcon,{words:"Bed"})),/aria-hidden="true"/);
});
test("the same words get the same icon in English and French",()=>{
 for(const [en,fr] of [["Ward and bed","Service et lit"],["Bed","Lit"],["Action","Action"],["Patient","Patient"],["Medicine","Médicament"],["Weight (kg)","Poids (kg)"],["Temperature (°C)","Température (°C)"],["Pain (0 to 10)","Douleur (0 à 10)"],["Reason","Motif"],["Due","Prévu"],["State","État"],["Priority","Priorité"],["Allergies","Allergies"]])assert.equal(name(en),name(fr),en+" / "+fr);
 assert.equal(name("Bed"),"Bed");assert.equal(name("Ward"),"Bed");
});
test("triage: the drawn icons, the drawn patient line and one row of vital signs",()=>{
 const t=read("nursing/NurseTriage.tsx"),again=read("nursing/NurseTriageAgain.tsx"),v=read("nursing/NurseVitalsRecord.tsx"),c=read("nursing/nurse-triage.module.css");
 for(const src of [t,again])for(const x of ["t.arrived,WalkIcon","t.main,MessageIcon","t.since,History","t.danger,AlertOctagon","t.allergies,TriangleAlert","t.pregnant,KidIcon","t.weight,ScaleIcon","t.pain,SadIcon","t.notes,NotesIcon","t.priority,Flag"])assert.ok(src.includes(x),x);
 for(const src of [t,v])for(const x of ["TemperatureIcon","ActivityBeatIcon","HeartbeatIcon","LungsIcon"])assert.ok(src.includes(x),x);
 for(const src of [t,again,v])assert.ok(src.includes('className={s.row+" "+s.vitals}'));
 assert.match(t,/patientRef\(row\.patientId\),stationName\(row\.station\)/);
 assert.match(c,/\.row\.vitals\{display:grid;grid-template-columns:repeat\(7,/);
});
test("every list, card and banner that names a bed shows the bed icon",()=>{
 for(const f of ["beds/BedBoard.tsx","beds/WardRoundsPanel.tsx","beds/NurseAssignmentsPanel.tsx","shared-pickers/pickers.tsx","hospital-areas/AreaPage.tsx","dashboards/doctor/DoctorWorklists.tsx","dashboards/doctor/drawn/DoctorInpatients.tsx","dashboards/nurse/NurseDashboard.tsx","dashboards/triage/emergency/EdCase.tsx","encounters/PatientRecord.tsx","nursing/WardRound.tsx","nursing/NurseMedicationRound.tsx","nursing/NurseDoctorOrders.tsx","wards-maternity/WardLists.tsx","wards-maternity/WardScreens.tsx","wards-maternity/WardsHome.tsx","wards-maternity/InpatientRecord.tsx","wards-maternity/MaternityDrawn.tsx"])assert.ok(read(f).includes("<BedMark/>"),f);
});
