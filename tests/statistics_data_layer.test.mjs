// Hospital statistician: the web data layer (area registry, proxy policy, flat table, CSV, XLSX, RMA template, analytics proxy additions).
// Run: node --test tests/statistics_data_layer.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const web=join(root,"apps/web");
const imp=p=>import(pathToFileURL(join(web,p)).href);
const read=p=>readFileSync(join(web,p),"utf8");
const areas=await imp("lib/statistics/areas.mjs");
const policy=await imp("lib/statistics/proxy-policy.mjs");
const table=await imp("lib/statistics/table.mjs");
const csv=await imp("lib/statistics/csv.mjs");
const xlsx=await imp("lib/statistics/xlsx.mjs");
const rma=await imp("lib/statistics/rma.mjs");
const analyticsPolicy=await imp("lib/analytics/proxy-policy.ts");
const draft=JSON.parse(read("lib/statistics/rma-template.draft.json"));
const uuid="3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b";

/** One inpatient response and one finance response, with every status the contract defines. */
function sample(){
 const inpatient={area:"inpatient",from:"2026-11-01",to:"2026-11-30",zone:"Africa/Douala",cutoff:"2026-12-08T11:02:00Z",
  indicators:[
   {key:"inpatient.admissions",en:"Admissions",fr:"Admissions",unit:"COUNT",counts:"EVENTS"},
   {key:"inpatient.deaths",en:"Deaths",fr:"Décès",unit:"COUNT",counts:"PEOPLE"},
   {key:"inpatient.bed_occupancy",en:"Bed occupancy",fr:"Taux d'occupation des lits",unit:"PERCENT",counts:"BED_DAYS"},
   {key:"inpatient.average_stay",en:"Average length of stay",fr:"Durée moyenne de séjour",unit:"DAYS",counts:"BED_DAYS"},
   {key:"inpatient.neonatal_cots",en:"Neonatal cots in use",fr:"Berceaux néonatals occupés",unit:"COUNT",counts:"ITEMS"}],
  rows:[
   {indicator:"inpatient.admissions",breakdown:{},value:"1250",numerator:null,denominator:null,status:"OBSERVED"},
   {indicator:"inpatient.admissions",breakdown:{sex:"female",ward:"MED"},value:"12",numerator:null,denominator:null,status:"OBSERVED"},
   {indicator:"inpatient.admissions",breakdown:{ward:"=SUM(A1)"},value:"3",numerator:null,denominator:null,status:"OBSERVED"},
   {indicator:"inpatient.deaths",breakdown:{},value:"0",numerator:null,denominator:null,status:"OBSERVED"},
   {indicator:"inpatient.bed_occupancy",breakdown:{},value:"72.5",numerator:"870",denominator:"1200",status:"OBSERVED"},
   {indicator:"inpatient.bed_occupancy",breakdown:{ward:"ICU"},value:null,numerator:"0",denominator:"0",status:"UNDEFINED"},
   {indicator:"inpatient.average_stay",breakdown:{},value:null,numerator:null,denominator:null,status:"MISSING"},
   {indicator:"inpatient.neonatal_cots",breakdown:{},value:null,numerator:null,denominator:null,status:"NOT_APPLICABLE"}],
  notCaptured:[{key:"inpatient.external_transfers",en:"Transfers to another facility",fr:"Transferts vers un autre établissement",reason:"NO_SOURCE_FIELD"}],
  quality:[{key:"inpatient.discharge_without_outcome",en:"Stays ended without a confirmed outcome",fr:"Séjours terminés sans issue confirmée",count:3}]};
 const finance={area:"finance",from:"2026-11-01",to:"2026-11-30",zone:"Africa/Douala",cutoff:"2026-12-08T11:02:05Z",
  indicators:[{key:"finance.revenue_collected",en:"Revenue collected",fr:"Recettes encaissées",unit:"AMOUNT",counts:"MONEY"}],
  rows:[{indicator:"finance.revenue_collected",breakdown:{currency:"XAF"},value:"1500000.50",numerator:null,denominator:null,status:"OBSERVED"}],
  notCaptured:[],quality:[]};
 return [inpatient,finance];
}
const facility="Hôpital \"Exemple\" <Douala> & annexe";
const find=(rows,key,breakdown="")=>rows.find(r=>r.indicatorKey===key&&r.breakdown===breakdown);

// ---------- areas ----------
test("the registry maps seventeen endpoint areas to their service and one upstream path each",()=>{
 assert.equal(Object.keys(areas.ENDPOINT_AREAS).length,17);
 assert.equal(areas.upstreamPath("staff"),"/api/v1/hr/statistics/staff");
 assert.equal(areas.upstreamPath("inpatient"),"/api/v1/clinical/statistics/inpatient");
 assert.equal(areas.upstreamPath("quality"),"/api/v1/clinical/statistics/quality");
 assert.equal(areas.upstreamPath("blood"),"/api/v1/operations/statistics/blood");
 assert.equal(areas.upstreamPath("finance"),"/api/v1/operations/statistics/finance");
 assert.equal(areas.upstreamPath("pharmacy"),"/api/v1/pharmacy/statistics/pharmacy");
 assert.equal(areas.upstreamPath("appointments"),"/api/v1/scheduling/statistics/appointments");
 assert.equal(areas.upstreamPath("referrals"),"/api/v1/referrals/statistics/referrals");
 assert.equal(areas.upstreamPath("programmes"),"/api/v1/programmes/statistics/programmes");
 assert.equal(areas.upstreamPath("specialty"),"/api/v1/specialty/statistics/specialty");
 assert.equal(areas.upstreamPath("patients"),null);
 assert.equal(areas.upstreamPath("__proto__"),null);
 assert.equal(areas.areaService("surgery"),"operations");
 assert.equal(areas.isArea("constructor"),false);
});

test("the twelve reporting areas carry the exact English names, French names with accents and registered endpoint areas",()=>{
 assert.deepEqual(areas.REPORTING_AREAS.map(a=>a.en),["Attendance and outpatient consultations","Triage and emergency","Inpatient census and bed use",
  "Morbidity and mortality","Maternity, newborn and child health","Laboratory","Imaging and ultrasound","Pharmacy and tracer medicines",
  "Surgery, procedures and blood services","Referrals and counter-referrals","Public-health programmes","Management, finance and coverage"]);
 assert.deepEqual(areas.reportingArea("attendance_outpatient_consultations").areas,["outpatient","appointments"]);
 assert.deepEqual(areas.reportingArea("maternity_newborn_child_health").areas,["maternity","specialty"]);
 assert.deepEqual(areas.reportingArea("surgery_procedures_blood").areas,["surgery","blood"]);
 assert.equal(areas.reportingArea("nothing"),null);
 for(const a of areas.REPORTING_AREAS){assert.ok(a.fr.length>3,a.id);for(const e of a.areas)assert.ok(areas.isArea(e),e);}
 assert.equal(areas.reportingArea("morbidity_mortality").fr,"Morbidité et mortalité");
 assert.equal(areas.reportingArea("referrals_counter_referrals").fr,"Références et contre-références");
 assert.equal(areas.reportingArea("public_health_programmes").fr,"Programmes de santé publique");
});

// ---------- proxy policy ----------
test("the statistics proxy allows only registered areas",()=>{
 for(const a of Object.keys(areas.ENDPOINT_AREAS))assert.equal(policy.isStatArea(a),true,a);
 for(const a of ["","patients","Inpatient","inpatient/..","inpatient%2f","__proto__","toString",null,undefined,["inpatient"],7])assert.equal(policy.isStatArea(a),false,String(a));
});

test("the statistics proxy accepts only a safe period and zone",()=>{
 const q=s=>policy.statQuery(new URLSearchParams(s));
 const ok=q("from=2026-11-01&to=2026-11-30&zone=Africa/Douala");
 assert.equal(ok.ok,true);
 assert.equal(ok.query.toString(),"from=2026-11-01&to=2026-11-30&zone=Africa%2FDouala");
 assert.equal(q("from=2026-11-01&to=2026-11-30").ok,true);
 assert.equal(q("from=2026-11-01&to=2026-11-01&zone=UTC").ok,true);
 assert.equal(q("from=2024-01-01&to=2024-12-31&zone=America/Argentina/Buenos_Aires").ok,true);
 assert.equal(q("from=2026-11-01&to=2026-11-30&zone=Etc/GMT%2B1").ok,true);
 for(const bad of ["","from=2026-11-01","to=2026-11-30","from=2026-11-30&to=2026-11-01","from=2026-02-30&to=2026-03-01","from=2026-1-1&to=2026-1-2",
  "from=2025-01-01&to=2026-01-02","from=2026-11-01&from=2026-11-02&to=2026-11-30","from=2026-11-01T00:00&to=2026-11-30"])
  assert.deepEqual(q(bad),{ok:false,error:"invalid_period"},bad);
 for(const bad of ["zone=../etc","zone=Africa/Douala%0A","zone=Africa//Douala","zone=/Douala","zone=Africa/Douala%3Fx%3D1","zone=a%20b","zone=","zone="+"A".repeat(70),"zone=UTC&zone=UTC"])
  assert.deepEqual(q("from=2026-11-01&to=2026-11-30&"+bad),{ok:false,error:"invalid_zone"},bad);
 assert.deepEqual(q("from=2026-11-01&to=2026-11-30&patient=1"),{ok:false,error:"unsupported_filter"});
});

test("the upstream address is built from the one table and a validated https origin",()=>{
 const env={MEDICURIA_CLINICAL_API_ORIGIN:"https://clinical.internal:8443",MEDICURIA_OPS_API_ORIGIN:"https://ops.internal",MEDICURIA_PHARMACY_API_ORIGIN:"http://pharmacy.internal",
  MEDICURIA_SCHEDULING_API_ORIGIN:"https://user:pw@scheduling.internal",MEDICURIA_REFERRAL_API_ORIGIN:"https://referrals.internal/base",MEDICURIA_PROGRAMMES_API_ORIGIN:"not a url"};
 assert.equal(policy.statOrigin("inpatient",env),"https://clinical.internal:8443");
 assert.equal(policy.statOrigin("finance",env),"https://ops.internal");
 for(const a of ["pharmacy","appointments","referrals","programmes","specialty","patients"])assert.equal(policy.statOrigin(a,env),null,a);
 const query=policy.statQuery(new URLSearchParams("from=2026-11-01&to=2026-11-30&zone=Africa/Douala")).query;
 assert.equal(policy.statUpstream("inpatient",query,"https://clinical.internal:8443"),"https://clinical.internal:8443/api/v1/clinical/statistics/inpatient?from=2026-11-01&to=2026-11-30&zone=Africa%2FDouala");
 assert.equal(policy.statUpstream("patients",query,"https://clinical.internal:8443"),null);
 assert.equal(policy.statServiceName("blood"),"operations");
 assert.equal(policy.statServiceName("patients"),null);
});

test("only the listed upstream statuses pass through, a disabled module's 503 included",()=>{
 for(const s of [200,400,401,403,404,503])assert.equal(policy.statPassThrough(s),true,String(s));
 for(const s of [201,204,301,302,409,422,429,500,502,504])assert.equal(policy.statPassThrough(s),false,String(s));
});

test("the statistics route is GET only, exchanges the session for the service token and never caches",()=>{
 const src=read("app/api/statistics/[area]/route.ts");
 assert.match(src,/export async function GET/);
 assert.doesNotMatch(src,/export async function (POST|PUT|PATCH|DELETE)/);
 assert.match(src,/session=request\.cookies\.get\(OPS_COOKIE\.token\)\?\.value/);assert.match(src,/serviceBearer\(session,service\)/);
 assert.match(src,/isStatArea/);assert.match(src,/statQuery/);assert.match(src,/statPassThrough/);
 assert.match(src,/"Cache-Control":"no-store"/);
 assert.match(src,/redirect:"error"/);
 assert.match(src,/statistics_unavailable/);
});

// ---------- flat rows ----------
test("flat rows carry the exact columns, one per facility, period, area, indicator and breakdown",()=>{
 const rows=table.flatRows(sample(),facility,"en");
 assert.equal(rows.length,10);
 const r=find(rows,"inpatient.admissions","ward=MED; sex=female");
 assert.deepEqual(r,{facility,periodStart:"2026-11-01",periodEnd:"2026-11-30",cutoff:"2026-12-08T11:02:00Z",area:"inpatient",indicatorKey:"inpatient.admissions",
  indicator:"Admissions",breakdown:"ward=MED; sex=female",dims:{ward:"MED",sex:"female"},value:"12",numerator:"",denominator:"",unit:"COUNT",counts:"EVENTS",status:"OBSERVED",note:""});
 assert.equal(find(rows,"inpatient.admissions").breakdown,"");
 assert.equal(table.flatRows(sample(),facility,"fr").find(x=>x.indicatorKey==="inpatient.deaths").indicator,"Décès");
 const sheet=table.tableCells(rows);
 assert.deepEqual(sheet.columns,["facility","periodStart","periodEnd","cutoff","area","indicatorKey","indicator","breakdown","breakdown.ward","breakdown.sex","breakdown.currency",
  "value","numerator","denominator","unit","counts","status","note"]);
 assert.equal(sheet.rows.length,10);
 assert.deepEqual(table.rowsFromCells(sheet.columns,sheet.rows),rows);
});

test("an indicator the service cannot produce is a row with no value, the status NOT_CAPTURED and the reason as note",()=>{
 const r=find(table.flatRows(sample(),facility,"fr"),"inpatient.external_transfers");
 assert.equal(r.value,"");assert.equal(r.status,"NOT_CAPTURED");assert.equal(r.note,"NO_SOURCE_FIELD");
 assert.equal(r.indicator,"Transferts vers un autre établissement");assert.equal(r.area,"inpatient");
});

test("status labels in English and French",()=>{
 assert.deepEqual(["OBSERVED","MISSING","NOT_APPLICABLE","UNDEFINED","NOT_CAPTURED"].map(s=>table.statusLabel(s,"en")),["Recorded","Missing","Not applicable","Undefined","Not captured"]);
 assert.deepEqual(["OBSERVED","MISSING","NOT_APPLICABLE","UNDEFINED","NOT_CAPTURED"].map(s=>table.statusLabel(s,"fr")),["Enregistré","Manquant","Sans objet","Non défini","Non saisi"]);
 assert.equal(table.statusLabel("SOMETHING_NEW","en"),"Missing");
});

test("a real zero shows 0; missing, not applicable, undefined and not captured show their label, never 0 and never blank",()=>{
 const rows=table.flatRows(sample(),facility,"en");
 assert.equal(table.displayValue(find(rows,"inpatient.deaths"),"en"),"0");
 assert.equal(table.displayValue(find(rows,"inpatient.average_stay"),"en"),"Missing");
 assert.equal(table.displayValue(find(rows,"inpatient.neonatal_cots"),"en"),"Not applicable");
 assert.equal(table.displayValue(find(rows,"inpatient.bed_occupancy","ward=ICU"),"en"),"Undefined");
 assert.equal(table.displayValue(find(rows,"inpatient.external_transfers"),"en"),"Not captured");
 assert.equal(table.displayValue(find(rows,"inpatient.average_stay"),"fr"),"Manquant");
 assert.equal(table.displayValue(find(rows,"inpatient.external_transfers"),"fr"),"Non saisi");
 // An observed row that arrives without a value is not a zero either.
 assert.equal(table.displayValue({...find(rows,"inpatient.deaths"),value:""},"en"),"Missing");
 for(const r of rows){const shown=table.displayValue(r,"en");assert.ok(shown.length>0);if(r.value!=="0")assert.notEqual(shown,"0");}
});

test("a percentage carries its sign, an amount its currency, and French uses a decimal comma",()=>{
 const rows=table.flatRows(sample(),facility,"en");
 assert.equal(table.displayValue(find(rows,"inpatient.bed_occupancy"),"en"),"72.5%");
 assert.equal(table.displayValue(find(rows,"inpatient.bed_occupancy"),"fr"),"72,5 %");
 assert.equal(table.displayValue(find(rows,"inpatient.admissions"),"en"),"1\u202f250");
 assert.equal(table.displayValue(find(rows,"inpatient.admissions"),"fr"),"1\u202f250");
 assert.equal(table.displayValue(find(rows,"finance.revenue_collected","currency=XAF"),"en"),"1\u202f500\u202f000.50 XAF");
 assert.equal(table.displayValue(find(rows,"finance.revenue_collected","currency=XAF"),"fr"),"1\u202f500\u202f000,50 XAF");
});

test("agreement finds a changed figure, a changed status, a missing row and an extra row",()=>{
 const a=table.flatRows(sample(),facility,"en");
 assert.deepEqual(table.agreement(a,table.flatRows(sample(),facility,"fr")),{equal:true,differences:[]});
 assert.equal(table.agreement(a,[...a].reverse()).equal,true);
 const changed=a.map(r=>r.indicatorKey==="inpatient.deaths"?{...r,value:"1"}:r);
 const d=table.agreement(a,changed);
 assert.equal(d.equal,false);assert.equal(d.differences.length,1);
 assert.deepEqual({area:d.differences[0].area,indicatorKey:d.differences[0].indicatorKey,breakdown:d.differences[0].breakdown,field:d.differences[0].field,a:d.differences[0].a,b:d.differences[0].b},
  {area:"inpatient",indicatorKey:"inpatient.deaths",breakdown:"",field:"value",a:"0",b:"1"});
 assert.equal(table.agreement(a,a.map(r=>r.indicatorKey==="inpatient.deaths"?{...r,value:"",status:"MISSING"}:r)).differences.length,2);
 assert.equal(table.agreement(a,a.slice(1)).differences[0].field,"row");
 assert.equal(table.agreement(a.slice(1),a).equal,false);
 assert.equal(table.agreement(a,[...a,a[0]]).equal,false);
 // The same number written two ways (a spreadsheet drops trailing zeros) still agrees; a zero never agrees with an empty value.
 assert.equal(table.agreement(a,a.map(r=>r.value==="72.5"?{...r,value:"72.50"}:r)).equal,true);
 assert.equal(table.agreement(a,a.map(r=>r.indicatorKey==="inpatient.deaths"?{...r,value:""}:r)).equal,false);
});

test("SHA-256 is correct and the digest is stable under row reordering and language, and changes with a figure",()=>{
 for(const text of ["","abc","Décès & naissances","x".repeat(1000)])
  assert.equal(table.sha256Hex(text),createHash("sha256").update(text,"utf8").digest("hex"),text.slice(0,12));
 const a=table.flatRows(sample(),facility,"en");
 const d=table.digest(a);
 assert.match(d,/^[0-9a-f]{64}$/);
 assert.equal(table.digest([...a].reverse()),d);
 assert.equal(table.digest(table.flatRows(sample(),facility,"fr")),d);
 assert.notEqual(table.digest(a.map(r=>r.indicatorKey==="inpatient.deaths"?{...r,value:"1"}:r)),d);
 assert.notEqual(table.digest(a.slice(1)),d);
});

// ---------- CSV ----------
test("CSV: byte order mark, CRLF, neutralised formula cells, and reading it back agrees with the source rows",()=>{
 const rows=table.flatRows(sample(),facility,"fr");
 const meta={title:"Statistiques d'hospitalisation",period:"2026-11-01 / 2026-11-30",facility,generated:"2026-12-08T11:05:00Z",digest:table.digest(rows),notes:["Line one","=cmd|' /C calc'!A0"]};
 const text=csv.statCsv(rows,meta);
 assert.ok(text.startsWith("﻿"));
 assert.ok(text.endsWith("\r\n"));
 assert.equal(text.replaceAll("\r\n","").includes("\n"),false);
 assert.ok(text.includes("\r\n'=cmd|' /C calc'!A0\r\n"));
 assert.ok(text.includes("ward='=SUM(A1)")===false);
 assert.ok(text.includes(",'=SUM(A1),"));
 const back=csv.parseCsv(text);
 assert.equal(back.meta[0][0],"Statistiques d'hospitalisation");
 assert.ok(back.meta.some(m=>m.join(" ").includes(meta.digest)));
 assert.deepEqual(back.columns,table.tableCells(rows).columns);
 assert.deepEqual(table.agreement(rows,back.rows),{equal:true,differences:[]});
 assert.deepEqual(back.rows,rows);
 assert.equal(table.digest(back.rows),meta.digest);
});

test("CSV records with quotes, commas and line breaks inside a cell are read back whole",()=>{
 assert.deepEqual(csv.parseCsvRecords('﻿a,"b ""x"", c","line1\r\nline2"\r\n,,\r\nlast'),[["a",'b "x", c',"line1\r\nline2"],["","",""],["last"]]);
});

// ---------- XLSX ----------
test("CRC-32 of 123456789 is CBF43926",()=>{
 assert.equal(xlsx.crc32(new TextEncoder().encode("123456789")),0xCBF43926);
 assert.equal(xlsx.crc32(new Uint8Array(0)),0);
});

test("the workbook is a valid stored zip: signature, entries, CRCs, sizes and end record",()=>{
 const bytes=xlsx.xlsxBytes({sheets:[{name:"Data",rows:[["a","1"],["b","2"]],header:true},{name:"Second",rows:[]}],meta:{title:"T & <t>",created:"2026-12-08T11:05:00Z"}});
 assert.ok(bytes instanceof Uint8Array);
 assert.deepEqual([...bytes.slice(0,4)],[0x50,0x4B,0x03,0x04]);
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const end=bytes.length-22;
 assert.equal(view.getUint32(end,true),0x06054b50);
 const names=["[Content_Types].xml","_rels/.rels","docProps/core.xml","xl/workbook.xml","xl/_rels/workbook.xml.rels","xl/styles.xml","xl/worksheets/sheet1.xml","xl/worksheets/sheet2.xml"];
 assert.equal(view.getUint16(end+8,true),names.length);
 assert.equal(view.getUint16(end+10,true),names.length);
 const cdSize=view.getUint32(end+12,true),cdOffset=view.getUint32(end+16,true);
 assert.equal(cdOffset+cdSize,end);
 assert.equal(view.getUint16(end+20,true),0);
 // Walk the central directory by hand and check each local header against it.
 let p=cdOffset;const seen=[];
 for(let i=0;i<names.length;i++){
  assert.equal(view.getUint32(p,true),0x02014b50);
  assert.equal(view.getUint16(p+10,true),0,"stored");
  const crc=view.getUint32(p+16,true),csize=view.getUint32(p+20,true),usize=view.getUint32(p+24,true),n=view.getUint16(p+28,true),local=view.getUint32(p+42,true);
  const name=new TextDecoder().decode(bytes.slice(p+46,p+46+n));seen.push(name);
  assert.equal(csize,usize,name);
  assert.equal(view.getUint32(local,true),0x04034b50,name);
  assert.equal(view.getUint16(local+8,true),0,name);
  assert.equal(view.getUint32(local+14,true),crc,name);
  assert.equal(view.getUint32(local+18,true),csize,name);
  assert.equal(view.getUint32(local+22,true),usize,name);
  const ln=view.getUint16(local+26,true),le=view.getUint16(local+28,true);
  assert.equal(new TextDecoder().decode(bytes.slice(local+30,local+30+ln)),name);
  assert.equal(xlsx.crc32(bytes.slice(local+30+ln+le,local+30+ln+le+usize)),crc,name);
  p+=46+n+view.getUint16(p+30,true)+view.getUint16(p+32,true);
 }
 assert.equal(p,end);
 assert.deepEqual(seen,names);
 const entries=xlsx.zipEntries(bytes);
 const text=n=>new TextDecoder().decode(entries.find(e=>e.name===n).data);
 assert.match(text("docProps/core.xml"),/<dc:title>T &amp; &lt;t&gt;<\/dc:title>/);
 assert.match(text("docProps/core.xml"),/2026-12-08T11:05:00Z/);
 assert.match(text("xl/styles.xml"),/<b\/>/);
 assert.match(text("xl/worksheets/sheet1.xml"),/<c r="A1" s="1" t="inlineStr">/);
 assert.match(text("xl/worksheets/sheet1.xml"),/<c r="B2"><v>2<\/v><\/c>/);
 for(const e of entries)assert.match(new TextDecoder().decode(e.data),/^<\?xml version="1\.0" encoding="UTF-8" standalone="yes"\?>/,e.name);
});

test("a round trip keeps accents, quotes, <, &, a leading =, numbers and empty cells; a formula is never written",()=>{
 const rows=[["Indicateur","Valeur","Note"],["Décès \"en salle\" <5 ans> & 'autres'","12",""],["=SUM(A1)","3.50","+33 1"],["","-7","@cmd"],["007","1e5","-"],["tab\there","12345678901234567890","line1\nline2"],[null,0,undefined]];
 const bytes=xlsx.xlsxBytes({sheets:[{name:"Données: [2026/11]*?\\ une feuille au nom beaucoup trop long",rows,header:true}],meta:{title:"Essai",created:"2026-12-08T11:05:00Z"}});
 const back=xlsx.readXlsx(bytes);
 assert.equal(back.sheets.length,1);
 assert.equal(back.sheets[0].name.length<=31,true);
 assert.doesNotMatch(back.sheets[0].name,/[\[\]:*?\/\\]/);
 assert.ok(back.sheets[0].name.startsWith("Données"));
 assert.deepEqual(back.sheets[0].rows,[["Indicateur","Valeur","Note"],["Décès \"en salle\" <5 ans> & 'autres'","12",""],["=SUM(A1)","3.50","+33 1"],["","-7","@cmd"],["007","1e5","-"],
  ["tab\there","12345678901234567890","line1\nline2"],["","0",""]]);
 const sheet=new TextDecoder().decode(xlsx.zipEntries(bytes).find(e=>e.name==="xl/worksheets/sheet1.xml").data);
 assert.doesNotMatch(sheet,/<f[ >]/);
 assert.match(sheet,/<c r="A3" t="inlineStr"><is><t xml:space="preserve">=SUM\(A1\)<\/t><\/is><\/c>/);
 assert.match(sheet,/<c r="B3"><v>3\.50<\/v><\/c>/);
 assert.match(sheet,/<c r="B4"><v>-7<\/v><\/c>/);
 assert.match(sheet,/<c r="A5" t="inlineStr">/);          // 007 stays text
 assert.match(sheet,/<c r="B6" t="inlineStr">/);          // too long for a number
 assert.match(sheet,/<c r="B7"><v>0<\/v><\/c>/);
});

test("sheet names are made legal and unique",()=>{
 const back=xlsx.readXlsx(xlsx.xlsxBytes({sheets:[{name:"A/B",rows:[]},{name:"A?B",rows:[]},{name:"",rows:[]},{name:"'quoted'",rows:[]}],meta:{title:"n"}}));
 const names=back.sheets.map(s=>s.name);
 assert.equal(new Set(names.map(n=>n.toLowerCase())).size,4);
 for(const n of names){assert.ok(n.length>=1&&n.length<=31);assert.doesNotMatch(n,/[\[\]:*?\/\\]|^'|'$/);}
});

test("a damaged workbook is refused",()=>{
 const bytes=xlsx.xlsxBytes({sheets:[{name:"Data",rows:[["a","1"]]}],meta:{title:"t"}});
 const broken=bytes.slice();broken[60]^=0xff;
 assert.throws(()=>xlsx.readXlsx(broken));
 assert.throws(()=>xlsx.readXlsx(new Uint8Array([1,2,3])));
});

test("XLSX: the exported table read back agrees with the source rows",()=>{
 const rows=table.flatRows(sample(),facility,"en");
 const cells=table.tableCells(rows);
 const bytes=xlsx.xlsxBytes({sheets:[{name:"Statistics",rows:[cells.columns,...cells.rows],header:true}],meta:{title:"Inpatient statistics",created:"2026-12-08T11:05:00Z"}});
 const sheet=xlsx.readXlsx(bytes).sheets[0];
 const back=table.rowsFromCells(sheet.rows[0],sheet.rows.slice(1));
 assert.deepEqual(table.agreement(rows,back),{equal:true,differences:[]});
 assert.equal(table.digest(back),table.digest(rows));
 // Screen, CSV and XLSX agree with each other.
 const fromCsv=csv.parseCsv(csv.statCsv(rows,{title:"t"})).rows;
 assert.equal(table.agreement(fromCsv,back).equal,true);
});

// ---------- RMA ----------
test("the draft RMA template is valid, is marked as not official and covers the twelve reporting areas",()=>{
 assert.deepEqual(rma.validateTemplate(draft),{ok:true,errors:[]});
 assert.equal(draft.official,false);
 assert.match(draft.note.en,/Not the official MINSANTÉ form/);
 assert.match(draft.note.fr,/MINSANTÉ/);
 const used=new Set(draft.sections.flatMap(s=>s.rows).filter(r=>r.source).map(r=>r.source.area));
 for(const a of areas.REPORTING_AREAS)assert.ok(a.areas.some(e=>used.has(e)),a.id);
 assert.equal(draft.sections.length,12);
 for(const s of draft.sections)assert.ok(s.rows.length>=3,s.id);
});

test("a template with an unknown area, a foreign indicator key, a duplicate row or no French title is refused",()=>{
 const copy=()=>structuredClone(draft);
 const bad=change=>{const t=copy();change(t);const v=rma.validateTemplate(t);assert.equal(v.ok,false);assert.ok(v.errors.length>0);return v.errors.join(" | ");};
 assert.match(bad(t=>{t.sections[0].rows[0].source={area:"patients",indicator:"patients.names"};}),/area/);
 assert.match(bad(t=>{t.sections[0].rows[0].source={area:"outpatient",indicator:"inpatient.admissions"};}),/indicator/);
 assert.match(bad(t=>{t.sections[1].rows[0].id=t.sections[0].rows[0].id;}),/duplicate/);
 assert.match(bad(t=>{t.sections[0].title.fr="";}),/title/);
 assert.match(bad(t=>{t.sections[0].rows[0].source={area:"outpatient",indicator:"outpatient.x",breakdown:{patient:"1"}};}),/breakdown/);
 assert.match(bad(t=>{delete t.official;}),/official/);
 assert.match(bad(t=>{t.official=false;t.note={en:"",fr:""};}),/note/);
 assert.match(bad(t=>{t.sections=[];}),/sections/);
 assert.match(bad(t=>{t.signatures=[];}),/signatures/);
 assert.equal(rma.validateTemplate(null).ok,false);
 assert.equal(rma.validateTemplate([]).ok,false);
});

test("the RMA shows figures where they were recorded and a status label, never zero, where they were not",()=>{
 const template={key:"test",version:"1",title:{en:"Monthly activity report",fr:"Rapport mensuel d'activités"},official:false,note:{en:"Draft",fr:"Brouillon"},
  facilityFields:[{id:"name",label:{en:"Facility",fr:"Formation sanitaire"}}],
  sections:[{id:"inp",title:{en:"Inpatient",fr:"Hospitalisation"},rows:[
   {id:"adm",label:{en:"Admissions",fr:"Admissions"},source:{area:"inpatient",indicator:"inpatient.admissions"},
    columns:[{id:"total",label:{en:"Total",fr:"Total"},breakdown:{}},{id:"med_f",label:{en:"Medicine, female",fr:"Médecine, femmes"},breakdown:{ward:"MED",sex:"female"}},
     {id:"sur",label:{en:"Surgery",fr:"Chirurgie"},breakdown:{ward:"SUR"}}]},
   {id:"deaths",label:{en:"Deaths",fr:"Décès"},source:{area:"inpatient",indicator:"inpatient.deaths"}},
   {id:"transfers",label:{en:"Transfers out",fr:"Transferts"},source:{area:"inpatient",indicator:"inpatient.external_transfers"}},
   {id:"stay",label:{en:"Average stay",fr:"Durée moyenne de séjour"},source:{area:"inpatient",indicator:"inpatient.average_stay"}},
   {id:"unknown",label:{en:"Unknown",fr:"Inconnu"},source:{area:"inpatient",indicator:"inpatient.not_declared"}},
   {id:"manual",label:{en:"Outreach sessions",fr:"Séances de stratégie avancée"},source:null},
   {id:"lab",label:{en:"Tests",fr:"Examens"},source:{area:"laboratory",indicator:"laboratory.tests_completed"}}]}],
  signatures:[{role:{en:"Statistician",fr:"Statisticien"}}]};
 assert.equal(rma.validateTemplate(template).ok,true);
 const [inpatient]=sample();
 const out=rma.buildRma(template,{inpatient},"en");
 assert.equal(out.title,"Monthly activity report");
 assert.equal(out.official,false);
 const row=id=>out.sections[0].rows.find(r=>r.id===id);
 assert.deepEqual(row("adm").cells.map(c=>[c.value,c.raw,c.status]),[["1\u202f250","1250","OBSERVED"],["12","12","OBSERVED"],["Missing","","MISSING"]]);
 assert.deepEqual(row("adm").cells.map(c=>c.columnId),["total","med_f","sur"]);
 assert.deepEqual(row("deaths").cells.map(c=>[c.value,c.status]),[["0","OBSERVED"]]);
 assert.deepEqual(row("transfers").cells.map(c=>[c.value,c.status]),[["Not captured","NOT_CAPTURED"]]);
 assert.deepEqual(row("stay").cells.map(c=>[c.value,c.status]),[["Missing","MISSING"]]);
 assert.deepEqual(row("unknown").cells.map(c=>[c.value,c.status]),[["Not captured","NOT_CAPTURED"]]);
 assert.deepEqual(row("manual").cells.map(c=>[c.value,c.status]),[["Not captured","NOT_CAPTURED"]]);
 assert.deepEqual(row("lab").cells.map(c=>[c.value,c.status]),[["Missing","MISSING"]]);
 assert.deepEqual(out.missing,["transfers","unknown","manual"]);
 for(const s of out.sections)for(const r of s.rows)for(const c of r.cells)if(c.status!=="OBSERVED"){assert.notEqual(c.value,"0");assert.notEqual(c.value,"");assert.equal(c.raw,"");}
 assert.match(out.digest,/^[0-9a-f]{64}$/);
 const fr=rma.buildRma(template,{inpatient},"fr");
 assert.equal(fr.sections[0].rows.find(r=>r.id==="transfers").cells[0].value,"Non saisi");
 assert.equal(fr.sections[0].title,"Hospitalisation");
 assert.equal(fr.digest,out.digest);
 const other=structuredClone(inpatient);other.rows[3].value="2";
 assert.notEqual(rma.buildRma(template,{inpatient:other},"en").digest,out.digest);
});

test("the draft RMA with no data at all has no zero anywhere",()=>{
 const out=rma.buildRma(draft,{},"fr");
 for(const s of out.sections)for(const r of s.rows)for(const c of r.cells){assert.notEqual(c.value,"0");assert.ok(c.value.length>0);assert.notEqual(c.status,"OBSERVED");}
 assert.throws(()=>rma.buildRma({...draft,sections:[]},{},"en"));
});

// ---------- analytics proxy additions ----------
test("the analytics proxy allows the report workflow routes and still refuses metric computation",()=>{
 const {isAllowed,isSafeSegments,safeQuery}=analyticsPolicy;
 for(const p of ["stat-report-types","stat-reports",`stat-reports/${uuid}`,"stat-calendar","stat-manual-entries","stat-corrections"])assert.equal(isAllowed("GET",p),true,p);
 for(const p of ["stat-reports",...["content","ready","decision","submission","acknowledgement","revision"].map(a=>`stat-reports/${uuid}/${a}`),
  "stat-manual-entries",`stat-manual-entries/${uuid}/review`,"stat-corrections",`stat-corrections/${uuid}/resolution`,"outputs"])assert.equal(isAllowed("POST",p),true,p);
 for(const p of ["metrics/x/values",`stat-reports/${uuid}/delete`,"stat-reports/not-a-uuid/ready","stat-report-types","stat-calendar",`stat-manual-entries/${uuid}`,`stat-corrections/${uuid}/review`])
  assert.equal(isAllowed("POST",p),false,p);
 // A report's stored rows are read in pages (GET .../content, the official report forms); every other unlisted read is refused.
 assert.equal(isAllowed("GET",`stat-reports/${uuid}/content`),true);
 for(const p of [`metrics/${uuid}/values`,`stat-reports/${uuid}/delete`,`stat-manual-entries/${uuid}`,`stat-corrections/${uuid}`])assert.equal(isAllowed("GET",p),false,p);
 assert.equal(isAllowed("DELETE",`stat-reports/${uuid}`),false);
 assert.equal(isSafeSegments(["stat-reports",uuid,"acknowledgement"]),true);
 assert.equal(safeQuery(new URLSearchParams("type=RMA&status=DRAFT&from=2026-11-01&to=2026-11-30&page=0&size=20&area=inpatient")).toString(),
  "type=RMA&status=DRAFT&from=2026-11-01&to=2026-11-30&page=0&size=20&area=inpatient");
 assert.equal(safeQuery(new URLSearchParams("patient=1")),null);
});

test("only a report snapshot may be larger than 32 KB on the way in",()=>{
 const {requestBodyLimit}=analyticsPolicy;
 assert.equal(requestBodyLimit("POST","stat-reports"),2*1024*1024);
 assert.equal(requestBodyLimit("POST",`stat-reports/${uuid}/content`),2*1024*1024);
 assert.equal(requestBodyLimit("POST",`stat-reports/${uuid}/revision`),2*1024*1024);
 for(const p of [`stat-reports/${uuid}/ready`,`stat-reports/${uuid}/decision`,`stat-reports/${uuid}/submission`,`stat-reports/${uuid}/acknowledgement`,
  "stat-manual-entries","stat-corrections","outputs","metrics","reports",`reports/${uuid}/runs`])assert.equal(requestBodyLimit("POST",p),32*1024,p);
 assert.equal(requestBodyLimit("GET","stat-reports"),32*1024);
 const src=read("app/api/analytics/proxy/[...segments]/route.ts");
 assert.match(src,/boundedText\(request\.body,requestBodyLimit\(method,path\)\)/);
 assert.doesNotMatch(src,/boundedText\(request\.body,32\*1024\)/);
});

test("the browser clients go through the two proxies and nothing in the data layer adds a dependency",()=>{
 const client=read("lib/statistics/client.ts"),reports=read("lib/statistics/reports.ts");
 assert.match(client,/"\/api\/statistics\/"/);
 assert.match(client,/Promise\.all/);
 assert.match(reports,/from "\.\.\/analytics\/client"/);
 for(const p of ["stat-report-types","stat-reports","stat-calendar","stat-manual-entries","stat-corrections","outputs"])assert.ok(reports.includes(`"${p}`),p);
 for(const f of ["areas.mjs","proxy-policy.mjs","table.mjs","csv.mjs","xlsx.mjs","rma.mjs"]){
  const src=read("lib/statistics/"+f);
  for(const m of src.matchAll(/from\s+"([^"]+)"/g))assert.ok(m[1].startsWith("./")||m[1].startsWith("../"),f+" imports "+m[1]);
 }
});

// ---------- words in the files, and the agreement of screen, CSV, XLSX and printout ----------
/** Rows with every kind of note: a paper-register total (reviewed and not), a partial facility total, a not-captured reason. */
function noted(){
 const rows=table.flatRows(sample(),facility,"en");
 const admissions=rows.filter(r=>r.indicatorKey==="inpatient.admissions");
 return rows.map(r=>r===admissions[0]?{...r,note:"PARTIAL_WARDS:2"}:r===admissions[1]?{...r,note:"PAPER_REGISTER"}:r===admissions[2]?{...r,note:"PAPER_REGISTER_UNREVIEWED"}:r);
}
test("the files hold the words of the screen for status and note, in the language of the file, and never a code",()=>{
 const rows=noted();
 assert.ok(rows.some(r=>r.status==="NOT_CAPTURED")&&rows.filter(r=>r.note.startsWith("PAPER_REGISTER")).length===2);
 for(const lang of ["en","fr"]){
  const cells=table.tableCells(rows,lang);
  const s=cells.columns.indexOf("status"),n=cells.columns.indexOf("note");
  cells.rows.forEach((line,i)=>{
   assert.equal(line[s],table.statusLabel(rows[i].status,lang));
   assert.equal(line[n],table.noteLabel(rows[i].note,lang));
   assert.doesNotMatch(line[s]+"|"+line[n],/[A-Z]{3,}_[A-Z]/,"no code in a file");
  });
  assert.deepEqual(table.rowsFromCells(cells.columns,cells.rows),rows,"reading the words back gives the rows again");
  const text=csv.statCsv(rows,{title:"t",lang});
  assert.deepEqual(csv.parseCsv(text).rows,rows);
  assert.ok(text.includes(table.noteLabel("PARTIAL_WARDS:2",lang)));
 }
 assert.equal(table.noteLabel("PAPER_REGISTER","en"),"From the paper register");
 assert.equal(table.noteLabel("PARTIAL_WARDS:2","en"),"Partial: 2 wards not yet reported");
 assert.equal(table.noteLabel("PARTIAL_WARDS:1","en"),"Partial: 1 ward not yet reported");
 assert.equal(table.noteLabel("PARTIAL_WARDS","en"),"Partial: some wards not yet reported");
 assert.equal(table.noteLabel("PARTIAL_WARDS:2","fr"),"Partiel : 2 unités n'ont pas encore transmis leurs totaux");
 // noteWords is the shared name the report screens use; noteLabel is the same function.
 assert.equal(table.noteWords,table.noteLabel);
 assert.equal(table.noteWords("PAPER_REGISTER_UNREVIEWED","fr"),"Repris du registre papier, pas encore vérifié");
 assert.equal(table.noteWords("PARTIAL_WARDS:1","fr"),"Partiel : 1 unité n'a pas encore transmis ses totaux");
 assert.equal(table.noteWords("PARTIAL_WARDS","fr"),"Partiel : des unités n'ont pas encore transmis leurs totaux");
 assert.equal(table.noteWords("NEEDS_HOSPITAL_DEFINITION","en"),"Needs a list or rule approved by the hospital");
 // French figures: groups of thousands and the percent sign are held to the number by a no-break space, so a figure never breaks across lines.
 assert.equal(table.displayValue({status:"OBSERVED",value:"12345.5",unit:"COUNT",dims:{}},"fr"),"12\u202f345,5");
 assert.equal(table.displayValue({status:"OBSERVED",value:"72.5",unit:"PERCENT",dims:{}},"fr"),"72,5 %");
 assert.equal(table.displayValue({status:"OBSERVED",value:"1500",unit:"AMOUNT",dims:{currency:"XAF"}},"fr"),"1\u202f500 XAF");
 assert.equal(table.displayValue({status:"OBSERVED",value:"1500",unit:"AMOUNT",dims:{currency:"XAF"}},"en"),"1\u202f500 XAF");
 // A file without a language is English; words that are no known label are kept as they are.
 assert.deepEqual(table.tableCells(rows),table.tableCells(rows,"en"));
 assert.equal(table.noteCode("Something a service wrote"),"Something a service wrote");
 assert.equal(table.noteCode("Partiel : 12 unités n'ont pas encore transmis leurs totaux"),"PARTIAL_WARDS:12");
 // A file typed again by hand with a plain space before the colon is still read back.
 assert.equal(table.noteCode("Partiel : 12 unités n'ont pas encore transmis leurs totaux"),"PARTIAL_WARDS:12");
 assert.equal(table.statusCode("Sans objet"),"NOT_APPLICABLE");assert.equal(table.statusCode("Not captured"),"NOT_CAPTURED");assert.equal(table.statusCode("OBSERVED"),"OBSERVED");
});

test("agreementReport: screen, CSV, XLSX and printout of the same rows agree, in either language",()=>{
 const rows=noted();
 for(const lang of ["en","fr"]){
  const cells=table.tableCells(rows,lang);
  const sheet=xlsx.readXlsx(xlsx.xlsxBytes({sheets:[{name:"Figures",rows:[cells.columns,...cells.rows],header:true}]})).sheets[0].rows;
  const report=table.agreementReport(rows,csv.statCsv(rows,{title:"t",lang}),sheet,rows);
  assert.deepEqual(report.differences,[],lang);
  assert.equal(report.equal,true);
  assert.deepEqual(report.counts,{screen:rows.length,csv:rows.length,xlsx:rows.length,print:rows.length,differences:0});
  assert.deepEqual(report.languages,{csv:lang,xlsx:lang,print:null},"the language of rows that hold codes cannot be told");
  assert.deepEqual(report.skipped,[]);
 }
 // The printout may be given as the cells it shows (a header and rows), in its language.
 const printed=table.tableCells(rows,"fr");
 assert.equal(table.agreementReport(rows,csv.statCsv(rows,{lang:"fr"}),[printed.columns,...printed.rows],[printed.columns,...printed.rows]).equal,true);
});

test("agreementReport: every difference is listed with its source, and a code left in a file is one",()=>{
 const rows=noted();
 const cells=table.tableCells(rows,"en");
 const v=cells.columns.indexOf("value"),n=cells.columns.indexOf("note"),s=cells.columns.indexOf("status");
 const target=rows.findIndex(r=>r.note==="PAPER_REGISTER");
 // CSV: one value differs. XLSX: the note is the internal code. Printout: one row is absent and one status differs.
 const csvRows=rows.map((r,i)=>i===target?{...r,value:"999"}:r);
 const coded=cells.rows.map((line,i)=>i===target?line.map((c,j)=>j===n?"PAPER_REGISTER":c):line);
 const print=rows.slice(1).map((r,i)=>i+1===target?{...r,status:"MISSING",value:""}:r);
 const report=table.agreementReport(rows,csv.statCsv(csvRows,{lang:"en"}),[cells.columns,...coded],print);
 assert.equal(report.equal,false);
 const by=source=>report.differences.filter(d=>d.source===source);
 assert.deepEqual(by("csv").map(d=>[d.field,d.a,d.b]),[["value",rows[target].value,"999"]]);
 assert.deepEqual(by("xlsx").map(d=>[d.field,d.a,d.b]),[["note","From the paper register","PAPER_REGISTER"]]);
 assert.deepEqual(by("print").map(d=>d.field).sort(),["row","status","value"]);
 assert.equal(by("print").find(d=>d.field==="row").b,"absent");
 assert.equal(by("csv")[0].indicatorKey,rows[target].indicatorKey);assert.equal(by("csv")[0].area,"inpatient");
 assert.equal(report.counts.differences,report.differences.length);
 assert.equal(report.counts.print,rows.length-1);
 // A status written in another word than the screen's is a difference too.
 const reworded=cells.rows.map((line,i)=>i===0?line.map((c,j)=>j===s?"Counted":c):line);
 assert.deepEqual(table.agreementReport(rows,null,[cells.columns,...reworded],undefined).differences.map(d=>[d.source,d.field,d.b]),[["xlsx","status","Counted"]]);
});

test("agreementReport: a source that is not given is named as skipped, and nothing given never throws",()=>{
 const rows=noted();
 const report=table.agreementReport(rows,null,undefined,rows);
 assert.equal(report.equal,true);
 assert.deepEqual(report.skipped,["csv","xlsx"]);
 assert.deepEqual(report.counts,{screen:rows.length,csv:null,xlsx:null,print:rows.length,differences:0});
 const empty=table.agreementReport([],"",[],[]);
 assert.equal(empty.equal,true);assert.equal(empty.counts.screen,0);assert.equal(empty.counts.csv,0);
 assert.equal(table.agreementReport(rows,"",[],[]).equal,false,"empty files do not agree with a screen that has rows");
 assert.equal(table.agreementReport(null,null,null,null).equal,true);
});

test("a waiting time says its unit",()=>{
 const row={status:"OBSERVED",value:"21.5",unit:"MINUTES",dims:{}};
 assert.equal(table.displayValue(row,"en"),"21.5 min");assert.equal(table.displayValue(row,"fr"),"21,5 min");
});

// ---------- the draft layout reads figures that exist ----------
test("every row of the monthly activity layout reads an indicator its service gives, or says by name that it is not captured",()=>{
 const S="services/",src={clinical:["OutpatientArea","TriageArea","InpatientArea","MortalityArea","MaternityArea","LaboratoryArea","ImagingArea","ClinicalQualityArea"].map(n=>S+"clinical-core/src/main/java/org/medicuria/statistics/"+n+".java"),
  other:[S+"operations-core/src/main/java/org/medicuria/operations/statistics/OperationsStatisticsService.java",S+"pharmacy-core/src/main/java/org/medicuria/pharmacy/StatisticsService.java",S+"programmes-core/src/main/java/org/medicuria/programmes/ProgrammeStatistics.java",
   S+"referrals-core/src/main/java/org/medicuria/referrals/ReferralStatistics.java",S+"scheduling-core/src/main/java/org/medicuria/scheduling/SchedulingStatistics.java",S+"specialty-core/src/main/java/org/medicuria/specialty/SpecialtyStatistics.java",S+"hr-payroll-core/src/main/java/org/medicuria/hr/StaffStatistics.java"]};
 const java=[...src.clinical,...src.other].map(f=>readFileSync(new URL("../"+f,import.meta.url),"utf8")).join("\n");
 // Keys are written whole, or after a prefix constant (P+"dispensing_events", A+"booked"); the waiting times are a name and its four endings.
 const known=new Set([...java.matchAll(/"([a-z]+\.[a-z][a-z0-9_]*)"/g)].map(m=>m[1]));
 for(const [,area,k] of java.matchAll(/\b([PA])\+"([a-z][a-z0-9_]*)"/g))known.add((area==="P"?"pharmacy.":"appointments.")+k);
 if(known.has("triage.emergency_wait")&&/_median_minutes"/.test(java))known.add("triage.emergency_wait_median_minutes");
 const lost=draft.sections.flatMap(s=>s.rows).filter(r=>r.source&&!known.has(r.source.indicator)).map(r=>r.id+" -> "+r.source.indicator);
 assert.deepEqual(lost,[]);
});
test("amounts of the activity report are in the currency of the hospital's setting; no layout names one",()=>{
 const first=JSON.parse(read("lib/statistics/rma-template.draft-0.1.json"));
 for(const t of [draft,first])assert.doesNotMatch(JSON.stringify(t),/\b(XAF|XOF|EUR|USD|FCFA)\b/);
 const finance=(...codes)=>({finance:{area:"finance",indicators:[{key:"finance.invoiced_amount",unit:"AMOUNT"}],notCaptured:[],quality:[],
  rows:codes.map((currency,i)=>({indicator:"finance.invoiced_amount",breakdown:{currency},value:String(1000+i),status:"OBSERVED"}))}});
 const billed=(responses,currency,lang="en")=>rma.buildRma(draft,responses,lang,currency).sections.flatMap(s=>s.rows).find(r=>r.id==="fin_billed");
 // Two currencies in use: the setting decides. One alone: the figures decide, so a stored report survives a change of the setting.
 assert.deepEqual([billed(finance("XTS","XXX"),"XXX").label,billed(finance("XTS","XXX"),"XXX").cells[0].raw],["Amount billed (XXX)","1001"]);
 assert.deepEqual([billed(finance("XTS"),"XXX","fr").label,billed(finance("XTS"),"XXX").cells[0].raw],["Montant facturé (XTS)","1000"]);
 // Not known: no code is guessed, the figure is missing and the label stays clean.
 const none=billed(finance("XTS","XXX"),null);
 assert.equal(none.label,"Amount billed");assert.equal(none.cells[0].status,"MISSING");
 for(const f of ["PrepareReport.tsx","ReportView.tsx"])assert.match(read("components/statistics/"+f),/facilityCurrencyCode\(\)[\s\S]*rmaDocument\(rows,lang,[a-z]+\.layout,currency\)/);
});
test("a report prepared on the first draft is still drawn on it, and the new draft loses none of its rows",()=>{
 const first=JSON.parse(read("lib/statistics/rma-template.draft-0.1.json")),ids=t=>t.sections.flatMap(s=>s.rows.map(r=>r.id));
 assert.equal(rma.validateTemplate(first).ok,true);assert.equal(first.key,draft.key);assert.equal(first.version,"0.1");assert.notEqual(draft.version,first.version);
 assert.deepEqual(ids(first).filter(x=>!ids(draft).includes(x)),[]);
 assert.match(read("components/statistics/ReportView.tsx"),/reportLayout\(x,[^)]*draftOf\(x\)\)/);assert.match(read("components/statistics/documents.ts"),/version===draftFirst\.version\?draftFirst/);
});
