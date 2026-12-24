/**
 * Catalogue printable P05 "Radiology report" bound to one imaging request (audit W5-08). Same contract as lib/print-bound/bindings.ts:
 * values only from the imaging BFF and the patient registry read; a field without a value says why; release is never decided here.
 * Refused unless the request has a VERIFIED report version: a draft or a report waiting for verification is never printed.
 * To be registered in BOUND_CODES / load / present of lib/print-bound/bindings.ts by its owner.
 */
import type {Cell,Gap,Json,Loaded,Locale,Presented,Read} from "../print-bound/bindings";

const s=(v:unknown)=>v===null||v===undefined||v===""?"":String(v);
const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Json;
const list=(v:unknown)=>(Array.isArray(v)?v:[]) as Json[];
const uuidRe=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
type Optional={body:unknown}|{gap:Gap};
const PATIENT="/api/registry/proxy/read/";
function stamp(value:unknown,zone="UTC"):string{
 const d=new Date(s(value));if(!s(value)||!Number.isFinite(d.getTime()))return "";
 return new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}).format(d)+" "+zone;
}
/** The latest verified version, or null. */
export function verifiedReport(detail:Json):Json|null{
 const v=list(detail.reports).filter(r=>r.status==="VERIFIED").sort((a,b)=>Number(a.versionNo)-Number(b.versionNo));
 return v.length?v[v.length-1]:null;
}

export async function loadP05(reference:string|null,read:Read):Promise<Loaded>{
 if(!reference||!uuidRe.test(reference))return {reason:"badRef"};
 const ref=reference.toLowerCase();
 try{
  const r=await read("/api/imaging/proxy/requests/"+ref);
  if(r.status!==200){const b=obj(r.body);return {reason:r.status===401?"signin":r.status===403?"forbidden":r.status===404?"notFound":s(b.code||b.error)==="module_not_authorized"?"dark":"unavailable"};}
  const detail=obj(r.body);
  if(s(detail.requestId).toLowerCase()!==ref)return {reason:"unavailable"};
  if(!verifiedReport(detail))return {reason:"notFound"};
  const pid=s(detail.patientId);
  let patient:Optional={gap:"noSource"};
  if(uuidRe.test(pid)){try{const p=await read(PATIENT+pid.toLowerCase());patient=p.status===200?{body:p.body}:{gap:p.status===401||p.status===403?"refused":p.status===404?"notRecorded":"sourceDown"};}catch{patient={gap:"sourceDown"};}}
  return {records:{detail,patient}};
 }catch{return {reason:"unavailable"};}
}

const WORDS:Record<Locale,Record<string,string>>={
 en:{accession:"Accession",contrast:"Contrast",contrastNo:"no contrast given",contrastUnknown:"contrast not recorded",dose:"Dose",doseNone:"no dose recorded",indication:"Indication",comparison:"Comparison",
  critical:"Critical finding: requester must confirm receipt",version:"Report version",amended:"Amended",verified:"Verified",request:"Imaging request",series:"series",images:"images"},
 fr:{accession:"N° d’examen",contrast:"Produit de contraste",contrastNo:"aucun produit de contraste",contrastUnknown:"produit de contraste non renseigné",dose:"Dose",doseNone:"aucune dose renseignée",indication:"Indication",comparison:"Comparaison",
  critical:"Découverte critique : le demandeur doit confirmer la réception",version:"Version du compte rendu",amended:"Rectifié",verified:"Vérifié",request:"Demande d’imagerie",series:"séries",images:"images"},
};

export function presentP05(records:Record<string,unknown>,locale:Locale,zone="UTC"):Presented{
 const w=WORDS[locale],fields:Record<string,Cell>={},facts:[string,Cell][]=[],texts:Presented["texts"]=[];
 const cell=(v:unknown,gap:Gap="notRecorded"):Cell=>s(v)?{value:s(v)}:{gap};
 /** The hospital patient number the registry gave with the name. */
 const numberOf=(o:Optional|undefined):Cell=>o&&"body" in o?cell(obj(o.body).patientNumber):{gap:o?o.gap:"noSource"};
 const d=obj(records.detail),rep=verifiedReport(d)??{},acq=obj(d.acquisition),p=records.patient as Optional|undefined;
 fields.patient_2=numberOf(p);fields.patient_3={gap:"policy"};
 if(p&&"body" in p){const b=obj(p.body);fields.patient_1=cell(b.legalName);fields.patient_4=cell(b.dateOfBirth);fields.patient_5=cell(b.identityStatus);}
 else for(const k of ["patient_1","patient_4","patient_5"])fields[k]={gap:p?p.gap:"noSource"};
 fields.encounter_1=cell(d.encounterId);for(const n of [2,3,4])fields["encounter_"+n]={gap:"noSource"};
 fields.radiology_1=cell([s(d.modalityCode),s(d.procedureDisplay),w.accession+" "+s(d.accessionNumber)].filter(Boolean).join(" / "));
 fields.radiology_2=cell([s(d.indication)&&w.indication+": "+s(d.indication),s(rep.comparison)&&w.comparison+": "+s(rep.comparison)].filter(Boolean).join("\n"));
 const contrast=acq.contrastGiven===true?w.contrast+": "+[s(acq.contrastAgent),s(acq.contrastVolumeMl)&&s(acq.contrastVolumeMl)+" mL"].filter(Boolean).join(" "):acq.contrastGiven===false?w.contrastNo:w.contrastUnknown;
 const dose=[s(acq.ctdiVolMgy)&&"CTDIvol "+s(acq.ctdiVolMgy)+" mGy",s(acq.dlpMgyCm)&&"DLP "+s(acq.dlpMgyCm)+" mGy·cm",s(acq.dapGyCm2)&&"DAP "+s(acq.dapGyCm2)+" Gy·cm²",s(acq.fluoroSeconds)&&"fluoro "+s(acq.fluoroSeconds)+" s"].filter(Boolean).join(", ");
 fields.radiology_3=s(acq.acquisitionId)?{value:[s(d.procedureDisplay),s(acq.numberOfSeries)+" "+w.series+", "+s(acq.numberOfInstances)+" "+w.images,contrast,w.dose+": "+(dose||w.doseNone)].join(" / ")}:{gap:"notRecorded"};
 fields.radiology_4=cell(rep.findings);
 fields.radiology_5=cell([s(rep.impression),rep.criticalFinding?w.critical:""].filter(Boolean).join("\n"));
 for(const n of [1,2,3,4,5,6])fields["signature_"+n]={gap:"notSigned"};
 for(const n of [1,2,3,4,5])fields["document_"+n]={gap:"notIssued"};
 fields.document_6={value:w.request+" "+s(d.requestId)+" / "+w.version+" "+s(rep.versionNo)};
 facts.push([w.version,cell(rep.versionNo)],[w.verified,cell(stamp(rep.verifiedAt,zone))]);
 if(rep.kind==="AMENDMENT")facts.push([w.amended,cell(rep.amendmentReasonCode)]);
 return {fields,facts,texts};
}
