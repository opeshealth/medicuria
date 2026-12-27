/**
 * Catalogue printable P04 "Laboratory result report" bound to one laboratory order (audit W5-08). Same contract as lib/print-bound/bindings.ts:
 * values only from the laboratory BFF and the patient registry read; a field without a value says why; release is never decided here.
 * The document is refused unless the order has a RELEASED report: a draft or unverified result is never printed as a report.
 * To be registered in BOUND_CODES / load / present of lib/print-bound/bindings.ts by its owner.
 */
import type {Cell,Gap,Json,Loaded,Locale,Presented,Read} from "../print-bound/bindings";
import {specimenFields} from "./print-specimens.ts";
import {populationText} from "./test-list.ts";

const s=(v:unknown)=>v===null||v===undefined||v===""?"":String(v);
const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Json;
const list=(v:unknown)=>(Array.isArray(v)?v:[]) as Json[];
const uuidRe=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
type Optional={body:unknown}|{gap:Gap};
const LAB="/api/lab/proxy/",PATIENT="/api/registry/proxy/read/";

function stamp(value:unknown,zone="UTC"):string{
 const d=new Date(s(value));if(!s(value)||!Number.isFinite(d.getTime()))return "";
 return new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}).format(d)+" "+zone;
}

export async function loadP04(reference:string|null,read:Read):Promise<Loaded>{
 if(!reference||!uuidRe.test(reference))return {reason:"badRef"};
 const ref=reference.toLowerCase();
 const fail=(status:number,body:unknown):Loaded=>({reason:status===401?"signin":status===403?"forbidden":status===404?"notFound":s(obj(body).code||obj(body).error)==="module_not_authorized"?"dark":"unavailable"});
 const maybe=async(url:string):Promise<Optional>=>{try{const r=await read(url);return r.status===200?{body:r.body}:{gap:r.status===401||r.status===403?"refused":r.status===404?"notRecorded":"sourceDown"};}catch{return {gap:"sourceDown"};}};
 try{
  const order=await read(LAB+"orders/"+ref);
  if(order.status!==200)return fail(order.status,order.body);
  if(s(obj(order.body).orderId).toLowerCase()!==ref)return {reason:"unavailable"};
  const reports=await read(LAB+"orders/"+ref+"/reports");
  if(reports.status!==200)return fail(reports.status,reports.body);
  // No released report: nothing to print as a laboratory report.
  if(!list(obj(reports.body).reports).length)return {reason:"notFound"};
  const results=await read(LAB+"orders/"+ref+"/results");
  if(results.status!==200)return fail(results.status,results.body);
  const patientId=s(obj(order.body).patientId);
  const [patient,critical]=await Promise.all([uuidRe.test(patientId)?maybe(PATIENT+patientId.toLowerCase()):Promise.resolve({gap:"noSource"} as Optional),maybe(LAB+"orders/"+ref+"/critical")]);
  return {records:{order:order.body,reports:reports.body,results:results.body,patient,critical}};
 }catch{return {reason:"unavailable"};}
}

const WORDS:Record<Locale,Record<string,string>>={
 en:{report:"Report version",released:"Released",amended:"Amended",reason:"reason",acknowledged:"Clinically reviewed",notReviewed:"Not yet clinically reviewed",order:"Laboratory order",
  notReported:"Not reported",toFollow:"To follow",closedLine:"Closed, no value here",samePerson:"entered and validated by the same person",range:"range",received:"received",readBack:"read back confirmed",noReadBack:"waiting for acknowledgement",escalated:"escalated",noCritical:"No critical result was raised for this order"},
 fr:{report:"Version du rapport",released:"Validé",amended:"Rectifié",reason:"motif",acknowledged:"Revu cliniquement",notReviewed:"Pas encore revu cliniquement",order:"Demande de laboratoire",
  notReported:"Non rendu",toFollow:"À suivre",closedLine:"Clos, sans valeur ici",samePerson:"saisi et validé par la même personne",range:"intervalle",received:"reçu",readBack:"relecture confirmée",noReadBack:"en attente d’accusé de réception",escalated:"escaladé",noCritical:"Aucun résultat critique pour cette demande"},
};

/** Turns the latest released report into the fields of the printed laboratory result. Tests without a result are named as not reported. */
export function presentP04(records:Record<string,unknown>,locale:Locale,zone="UTC"):Presented{
 const w=WORDS[locale],fields:Record<string,Cell>={},facts:[string,Cell][]=[],texts:Presented["texts"]=[];
 const cell=(v:unknown,gap:Gap="notRecorded"):Cell=>s(v)?{value:s(v)}:{gap};
 /** The hospital patient number the registry gave with the name. */
 const numberOf=(o:Optional|undefined):Cell=>o&&"body" in o?cell(obj(o.body).patientNumber):{gap:o?o.gap:"noSource"};
 const order=obj(records.order),reports=list(obj(records.reports).reports),latest=reports[reports.length-1]??{};
 const inReport=new Set(list(latest.resultIds).map(s));
 const results=list(obj(records.results).results).filter(r=>inReport.has(s(r.resultId)));
 const p=records.patient as Optional|undefined;
 fields.patient_2=numberOf(p);fields.patient_3={gap:"policy"};
 if(p&&"body" in p){const b=obj(p.body);fields.patient_1=cell(b.legalName);fields.patient_4=cell(b.dateOfBirth);fields.patient_5=cell(b.identityStatus);}
 else for(const k of ["patient_1","patient_4","patient_5"])fields[k]={gap:p?p.gap:"noSource"};
 fields.encounter_1=cell(order.encounterId);
 for(const n of [2,3,4])fields["encounter_"+n]={gap:"noSource"};
 fields.labResults_1=cell(results.map(r=>[s(r.testCode),s(r.analyteCode)].filter(Boolean).join(" ")+": "+[s(r.valueNumeric??r.valueText),s(r.unit)].filter(Boolean).join(" ")
  +(s(r.interpretation)?" ("+s(r.interpretation)+")":"")+(r.referenceLower!=null||r.referenceUpper!=null?" ["+w.range+" "+s(r.referenceLower??"…")+" – "+s(r.referenceUpper??"…")+(populationText(r,locale,["referenceSex","referenceAgeFromDays","referenceAgeToDays"])?", "+populationText(r,locale,["referenceSex","referenceAgeFromDays","referenceAgeToDays"]):"")+"]":"")
  +(r.validatedBySamePerson===true?" ("+w.samePerson+")":""))
  // Lines the released report has no value for are named, never left out (V1213).
  .concat(list(latest.notReported).map(r=>[s(r.testCode),s(r.analyteCode)].filter(Boolean).join(" ")+": "+(r.state==="TO_FOLLOW"?w.toFollow:r.state==="CLOSED"?w.closedLine:w.notReported))).join("\n"));
 fields.labResults_2=cell(list(order.specimens).filter(x=>s(x.accessionNo)).map(x=>s(x.accessionNo)+(s(x.receivedAt)?" / "+w.received+" "+stamp(x.receivedAt,zone):"")).join("; "));
 fields.labResults_3={gap:"notRecorded"};
 // Specimen section, shared with P03 (lib/lab/print-specimens.ts): the order's own specimens only.
 Object.assign(fields,specimenFields(order,locale,zone));

 fields.labResults_4=cell(stamp(latest.releasedAt,zone));
 const crit=records.critical as Optional|undefined;
 if(crit&&"body" in crit){
  const mine=list(obj(crit.body).notifications).filter(n=>s(n.orderId)===s(order.orderId));
  const none={value:w.noCritical} as Cell;
  fields.labSafety_1=mine.length?cell(mine.map(n=>[s(n.analyteCode),s(n.value),s(n.unit),"("+s(n.interpretation)+")"].filter(Boolean).join(" ")).join("; ")):none;
  fields.labSafety_2=mine.length?cell(mine.map(n=>s(n.dueAt)?stamp(n.dueAt,zone):"").filter(Boolean).join("; ")):none;
  fields.labSafety_3=mine.length?cell(mine.map(n=>n.readBackConfirmed?w.readBack+" "+stamp(n.acknowledgedAt,zone):w.noReadBack).join("; ")):none;
  fields.labSafety_4=mine.length?cell(mine.map(n=>s(n.attempts)+" / "+(s(n.escalatedAt)?w.escalated+" "+stamp(n.escalatedAt,zone):"—")).join("; ")):none;
 }else for(const n of [1,2,3,4])fields["labSafety_"+n]={gap:crit?crit.gap:"noSource"};
 for(const n of [1,2,3,4,5,6])fields["signature_"+n]={gap:"notSigned"};
 for(const n of [1,2,3,4,5])fields["document_"+n]={gap:"notIssued"};
 fields.document_6={value:w.order+" "+s(order.orderId)+" / "+w.report+" "+s(latest.reportVersion)};
 facts.push([w.report,cell(latest.reportVersion)],[w.released,cell(stamp(latest.releasedAt,zone))]);
 if(s(latest.amendsReportId))facts.push([w.amended,cell(s(latest.amendmentReasonCode)+(s(latest.amendmentNote)?" / "+s(latest.amendmentNote):""))]);
 facts.push([w.acknowledged,s(latest.acknowledgedAt)?{value:stamp(latest.acknowledgedAt,zone)}:{value:w.notReviewed}]);
 return {fields,facts,texts};
}
