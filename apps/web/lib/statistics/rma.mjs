// Monthly activity report (Rapport mensuel d'activités, RMA) built from a CONFIGURABLE template.
// The hospital's assigned official form (RMA 1, 2 or 3) and its revision have not been supplied, so nothing about the layout is in code:
// a template (rma-template.draft.json is a draft one) names the sections, the rows and the indicator each row reads.
// A row with no source, or whose source is not captured, prints a status label. It never prints a zero.
// Pure functions (tests/statistics_data_layer.test.mjs).
import {isArea} from "./areas.mjs";
import {BREAKDOWN_KEYS,breakdownText,displayValue,sha256Hex,statusLabel} from "./table.mjs";

/**
 * @typedef {import("./types").RmaTemplate} RmaTemplate
 * @typedef {import("./types").RmaDocument} RmaDocument
 * @typedef {import("./types").StatResponse} StatResponse
 */

const ID=/^[a-z][a-z0-9_]{0,59}$/;
const KEY=/^[a-z][a-z0-9_.-]{1,59}$/;
const INDICATOR=/^[a-z]+\.[a-z][a-z0-9_]{0,79}$/;
// The service accepts these top-level keys and no others, a revision of at most 20 characters, and DHIS2 identifiers of 11 letters and digits
// (docs/statistics/REPORT_SUBMISSION_CONTRACT.md).
const TOP=["key","version","title","official","note","facilityFields","sections","signatures"];
const UID=/^[A-Za-z][A-Za-z0-9]{10}$/;
const isObject=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const filled=v=>typeof v==="string"&&v.trim()!==""&&v.length<=300;
const bilingual=v=>isObject(v)&&filled(v.en)&&filled(v.fr);

/** The DHIS2 element of one cell: its shape, and that no other cell of the layout sends to the same element and category. */
function dhis2Errors(d,at,errors,seen){
 if(!isObject(d)){errors.push(at+".dhis2: must be an object");return;}
 if(Object.keys(d).some(k=>k!=="dataElement"&&k!=="categoryOptionCombo"))errors.push(at+".dhis2: only dataElement and categoryOptionCombo are allowed");
 if(typeof d.dataElement!=="string"||!UID.test(d.dataElement)){errors.push(at+".dhis2: dataElement must be a DHIS2 identifier of 11 letters and digits");return;}
 if(d.categoryOptionCombo!==undefined&&(typeof d.categoryOptionCombo!=="string"||!UID.test(d.categoryOptionCombo))){
  errors.push(at+".dhis2: categoryOptionCombo must be a DHIS2 identifier of 11 letters and digits");return;}
 const target=d.dataElement+"/"+(d.categoryOptionCombo??"");
 if(seen.has(target))errors.push(at+".dhis2: same DHIS2 element and category as "+seen.get(target));
 else seen.set(target,at);
}

function breakdownErrors(b,at,errors){
 if(!isObject(b)){errors.push(at+": breakdown must be an object");return;}
 for(const [k,v] of Object.entries(b))
  if(!BREAKDOWN_KEYS.includes(k)||typeof v!=="string"||v===""||v.length>80)errors.push(at+": breakdown key or value not allowed: "+k);
}

/**
 * Checks a template before it is used or saved. Every error says where it is.
 * @param {unknown} template @returns {{ok:boolean,errors:string[]}}
 */
export function validateTemplate(template){
 /** @type {string[]} */
 const errors=[];
 /** @type {any} */
 const t=template;
 if(!isObject(t))return {ok:false,errors:["template must be an object"]};
 if(typeof t.key!=="string"||!KEY.test(t.key))errors.push("key: lower-case letters, digits, dot, hyphen or underscore");
 if(typeof t.version!=="string"||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/.test(t.version))errors.push("version: a short text of at most 20 letters, digits, dots, hyphens or underscores, such as 2026.1");
 for(const k of Object.keys(t))if(!TOP.includes(k))errors.push(k+": key not allowed at the top level");
 if(!bilingual(t.title))errors.push("title: English and French text required");
 if(typeof t.official!=="boolean")errors.push("official: true or false required");
 if(t.official!==true&&!bilingual(t.note))errors.push("note: a template that is not the official form must say so in English and French");
 if(t.note!==undefined&&t.official===true&&!bilingual(t.note))errors.push("note: English and French text required");
 if(!Array.isArray(t.facilityFields))errors.push("facilityFields: a list required");
 else{
  const seen=new Set();
  t.facilityFields.forEach((f,i)=>{
   if(!isObject(f)||typeof f.id!=="string"||!ID.test(f.id)||!bilingual(f.label))errors.push(`facilityFields[${i}]: id and English and French label required`);
   else if(seen.has(f.id))errors.push(`facilityFields[${i}]: duplicate id ${f.id}`);
   else seen.add(f.id);
  });
 }
 if(!Array.isArray(t.sections)||t.sections.length===0||t.sections.length>60)errors.push("sections: 1 to 60 sections required");
 else{
  const sectionIds=new Set(),rowIds=new Set(),targets=new Map();
  t.sections.forEach((s,i)=>{
   const at=`sections[${i}]`;
   if(!isObject(s)){errors.push(at+": must be an object");return;}
   if(typeof s.id!=="string"||!ID.test(s.id))errors.push(at+": id required");
   else if(sectionIds.has(s.id))errors.push(at+": duplicate section id "+s.id);
   else sectionIds.add(s.id);
   if(!bilingual(s.title))errors.push(at+": title in English and French required");
   if(!Array.isArray(s.rows)||s.rows.length===0||s.rows.length>200){errors.push(at+": 1 to 200 rows required");return;}
   s.rows.forEach((r,j)=>{
    const where=`${at}.rows[${j}]`;
    if(!isObject(r)){errors.push(where+": must be an object");return;}
    if(typeof r.id!=="string"||!ID.test(r.id))errors.push(where+": id required");
    else if(rowIds.has(r.id))errors.push(where+": duplicate row id "+r.id);
    else rowIds.add(r.id);
    if(!bilingual(r.label))errors.push(where+": label in English and French required");
    if(r.source!==null){
     if(!isObject(r.source))errors.push(where+": source must be null or an object");
     else{
      if(!isArea(r.source.area))errors.push(where+": unknown area "+String(r.source.area));
      else if(typeof r.source.indicator!=="string"||!INDICATOR.test(r.source.indicator)||!r.source.indicator.startsWith(r.source.area+"."))
       errors.push(where+": indicator key must be "+r.source.area+".<name>");
      if(r.source.breakdown!==undefined)breakdownErrors(r.source.breakdown,where+".source",errors);
     }
    }
    if(r.dhis2!==undefined){
     if(r.columns!==undefined)errors.push(where+".dhis2: a row with columns carries the DHIS2 element on its columns");
     else dhis2Errors(r.dhis2,where,errors,targets);
    }
    if(r.columns!==undefined){
     if(!Array.isArray(r.columns)||r.columns.length===0||r.columns.length>40)errors.push(where+": columns must be a list of 1 to 40");
     else{
      const columnIds=new Set();
      r.columns.forEach((c,k)=>{
       const here=`${where}.columns[${k}]`;
       if(!isObject(c)||typeof c.id!=="string"||!ID.test(c.id)||!bilingual(c.label)){errors.push(here+": id and English and French label required");return;}
       if(columnIds.has(c.id))errors.push(here+": duplicate column id "+c.id);
       columnIds.add(c.id);
       breakdownErrors(c.breakdown,here,errors);
       if(c.dhis2!==undefined)dhis2Errors(c.dhis2,here,errors,targets);
      });
     }
    }
   });
  });
 }
 if(!Array.isArray(t.signatures)||t.signatures.length===0||t.signatures.length>10)errors.push("signatures: 1 to 10 signatures required");
 else t.signatures.forEach((s,i)=>{if(!isObject(s)||!bilingual(s.role))errors.push(`signatures[${i}]: role in English and French required`);});
 return {ok:errors.length===0,errors};
}

/**
 * One cell: the figure of an indicator for one breakdown, or the reason there is none.
 * NOT_CAPTURED: the row has no source, the service lists the indicator as not captured, or the service does not know it.
 * MISSING: the area was not loaded, or the service has no row for this breakdown (an absent row is not a zero).
 * `note` is the code of a figure that is not the whole electronic count: PARTIAL_WARDS[:n], PAPER_REGISTER or PAPER_REGISTER_UNREVIEWED
 * (the same codes as the flat rows of lib/statistics/table.mjs); empty otherwise. It is not part of the digest: the figures are the same.
 */
function cellNote(row,status){
 if(status==="OBSERVED"&&row.source==="PAPER_REGISTER")return row.reviewed===true?"PAPER_REGISTER":"PAPER_REGISTER_UNREVIEWED";
 if(row.partial===true)return Number.isInteger(row.notSubmitted)&&row.notSubmitted>0?"PARTIAL_WARDS:"+row.notSubmitted:"PARTIAL_WARDS";
 return "";
}
function cell(source,breakdown,responses,lang){
 const empty=(status,note="")=>({value:statusLabel(status,lang),raw:"",status,note});
 if(!source)return empty("NOT_CAPTURED");
 const response=responses&&Object.hasOwn(responses,source.area)?responses[source.area]:null;
 if(!response||typeof response!=="object")return empty("MISSING");
 const indicator=(response.indicators??[]).find(i=>i.key===source.indicator);
 if(!indicator)return empty("NOT_CAPTURED");
 if(!breakdown)return empty("MISSING");
 const want=breakdownText(breakdown);
 const row=(response.rows??[]).find(r=>r.indicator===source.indicator&&breakdownText(r.breakdown)===want);
 if(!row)return empty("MISSING");
 const status=["OBSERVED","MISSING","NOT_APPLICABLE","UNDEFINED"].includes(row.status)?row.status:"MISSING";
 const note=cellNote(row,status);
 if(status!=="OBSERVED"||row.value===null||row.value===undefined||row.value==="")return empty(status==="OBSERVED"?"MISSING":status,note);
 const raw=String(row.value);
 return {value:displayValue({status,value:raw,unit:indicator.unit,dims:row.breakdown??{}},lang),raw,status,note};
}

/** In a layout, a breakdown `{"currency":"HOSPITAL"}` and the word {currency} in a label stand for the currency of the hospital: no layout names one. */
const HOSPITAL_CURRENCY="HOSPITAL";
/**
 * The currency a report is drawn in. The figures speak first: when every amount of the report is in one currency it is that one, so a report kept
 * from before a change of the setting stays true. Otherwise the currency of the hospital's setting; null when neither is known.
 */
function currencyOf(responses,setting){
 const used=new Set(Object.values(responses??{}).flatMap(r=>(r?.rows??[]).map(x=>x.breakdown?.currency).filter(Boolean)));
 return used.size===1?[...used][0]:typeof setting==="string"&&/^[A-Z]{3}$/.test(setting)?setting:null;
}
/** A breakdown with the currency filled in; null when the currency is not known, so the cell says the figure is missing and never picks one. */
function withCurrency(breakdown,currency){
 if(breakdown.currency!==HOSPITAL_CURRENCY)return breakdown;
 return currency?{...breakdown,currency}:null;
}

/**
 * The report for one period: every section and row of the template with its cells, the rows whose source is not captured, and a digest
 * of the template identity and the figures (the same in either language).
 * @param {RmaTemplate} template @param {Partial<Record<string,StatResponse>>} responsesByArea one response per endpoint area, absent when the area could not be read
 * @param {string} lang @param {string|null} [hospitalCurrency] the currency code of the hospital's setting @returns {RmaDocument}
 */
export function buildRma(template,responsesByArea,lang,hospitalCurrency=null){
 const check=validateTemplate(template);
 if(!check.ok)throw new Error("invalid RMA template: "+check.errors.join("; "));
 const currency=currencyOf(responsesByArea,hospitalCurrency);
 const say=b=>(lang==="fr"?b.fr:b.en).replace(/ ?\(\{currency\}\)/,currency?" ("+currency+")":"");
 const missing=[],lines=[];
 const sections=template.sections.map(s=>({id:s.id,title:say(s.title),rows:s.rows.map(r=>{
  const columns=r.columns??[{id:"value",label:{en:"Value",fr:"Valeur"},breakdown:{}}];
  const cells=columns.map(c=>({columnId:c.id,label:say(c.label),...cell(r.source,withCurrency({...(r.source?.breakdown??{}),...c.breakdown},currency),responsesByArea,lang)}));
  if(cells.some(c=>c.status==="NOT_CAPTURED"))missing.push(r.id);
  for(const c of cells)lines.push(JSON.stringify([s.id,r.id,c.columnId,c.raw,c.status]));
  return {id:r.id,label:say(r.label),cells};
 })}));
 return {key:template.key,version:template.version,title:say(template.title),official:template.official,note:template.note?say(template.note):"",
  facilityFields:template.facilityFields.map(f=>({id:f.id,label:say(f.label)})),sections,signatures:template.signatures.map(s=>({role:say(s.role)})),
  missing,digest:sha256Hex("medicuria-rma-v1\n"+JSON.stringify([template.key,template.version])+"\n"+lines.join("\n"))};
}
