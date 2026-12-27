/** Data-bound previews of the print register (P01, P02, P03, P04, P05, P08, P09, P13, P14 and the blood bank forms HT-BLO-005/006/008). Values come only from the module's own authorized BFF routes.
 * A document whose main record is missing, refused, closed or not final is refused as a whole. A field without a value always says why;
 * it is never left blank. Release is never decided here: the issuance gate has no evidence and always blocks. */
import {loadP03,presentP03} from "../lab/specimen-collection-label.ts";
import {loadP04,presentP04} from "../lab/laboratory-result-report.ts";
import {loadP05,presentP05} from "../imaging/radiology-report.ts";
import {bloodCode,loadBlood,presentBlood} from "../blood-bank/print-blood.ts";
export type Locale="en"|"fr";
export type Json=Record<string,unknown>;
export const BOUND_CODES=["P01","P02","P03","P04","P05","P08","P09","P13","P14","HT-BLO-005","HT-BLO-006","HT-BLO-008"] as const;
export type BoundCode=(typeof BOUND_CODES)[number];
export function isBoundCode(v:string):v is BoundCode{return (BOUND_CODES as readonly string[]).includes(v);}
const uuidRe=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function validRef(v:unknown):v is string{return typeof v==="string"&&uuidRe.test(v);}

export type Reply={status:number;body:unknown};
export type Read=(url:string)=>Promise<Reply>;
export type Reason="badRef"|"notFound"|"signin"|"forbidden"|"dark"|"unavailable"|"merged"|"noName"|"closed"|"noDischarge"|"noSummary"|"manySummaries"|"cosign"|"noOutcome"|"noCrossmatch"|"noIssue"|"noReaction";
/** Why a single field or fact has no value. */
export type Gap="noSource"|"notRecorded"|"refused"|"sourceDown"|"notIssued"|"notSigned"|"policy"|"seeSummary"|"noPreparation";
export type Cell={value:string}|{gap:Gap};
type Optional={body:unknown}|{gap:Gap};
export type Loaded={reason:Reason}|{records:Record<string,unknown>};
export type Presented={fields:Record<string,Cell>;facts:[string,Cell][];texts:{heading:string;body:string}[]};

const s=(v:unknown)=>v===null||v===undefined||v===""?"":String(v);
const join=(...v:unknown[])=>v.map(s).filter(Boolean).join(" / ");
const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Json;
const list=(v:unknown)=>(Array.isArray(v)?v:[]) as Json[];
class Refusal extends Error{reason:Reason;constructor(reason:Reason){super(reason);this.reason=reason;}}
function failure(r:Reply):Reason{
 const b=obj(r.body);
 return r.status===401?"signin":r.status===403?"forbidden":r.status===404?"notFound":(b.error??b.code)==="module_not_authorized"?"dark":"unavailable";
}

const CLOSED_APPOINTMENT=["CANCELLED","NO_SHOW","FULFILLED"];
/** Shipped default; a facility sets its own titles in the M31 signing settings. They are read with the letterhead, which every member of staff may read. */
const SUMMARY_TITLES=["discharge summary","résumé de sortie"];
const summaryTitles=(settings:Optional):string[]=>{
 const v="body" in settings?obj(settings.body).dischargeSummaryTitles:null;
 return Array.isArray(v)&&v.length>0&&v.every(x=>typeof x==="string")?v.map(x=>x.trim().toLowerCase()):SUMMARY_TITLES;
};
const PATIENT="/api/registry/proxy/read/";

/** Reads every source of one document for one reference. Any failure of the main record refuses the document; a failed secondary source is named in its fields. */
export async function load(code:BoundCode,reference:string|null,read:Read):Promise<Loaded>{
 if(code==="P03")return loadP03(reference,read);
 if(code==="P04")return loadP04(reference,read);
 if(code==="P05")return loadP05(reference,read);
 const blood=bloodCode(code);if(blood)return loadBlood(blood,reference,read);
 if(!validRef(reference))return {reason:"badRef"};
 const ref=reference.toLowerCase();
 const must=async(url:string,absent:Reason="notFound")=>{
  const r=await read(url);if(r.status===200)return r.body;
  const reason=failure(r);throw new Refusal(reason==="notFound"?absent:reason);
 };
 const maybe=async(url:string):Promise<Optional>=>{
  try{const r=await read(url);return r.status===200?{body:r.body}:{gap:r.status===401||r.status===403?"refused":r.status===404?"notRecorded":"sourceDown"};}
  catch{return {gap:"sourceDown"};}
 };
 const patient=(id:unknown):Promise<Optional>=>validRef(id)?maybe(PATIENT+id.toLowerCase()):Promise.resolve({gap:"noSource"});
 try{
  if(code==="P01"){
   const p=obj(await must(PATIENT+ref));
   if(s(p.patientId).toLowerCase()!==ref)throw new Refusal("unavailable");
   if(p.mergedInto||p.identityStatus==="MERGED")throw new Refusal("merged");
   if(!s(p.legalName).trim())throw new Refusal("noName");
   return {records:{patient:{body:p}}};
  }
  if(code==="P02"){
   const base="/api/scheduling/proxy/",a=obj(await must(base+"appointments/"+ref));
   if(s(a.appointmentId).toLowerCase()!==ref)throw new Refusal("unavailable");
   if(CLOSED_APPOINTMENT.includes(s(a.status)))throw new Refusal("closed");
   // The hospital's own preparation sentence (m01.reception.appointmentPreparationFr / En); unread, the slip says it is missing.
   const [facility,links,person,desk]=await Promise.all([maybe(base+"facility/settings"),maybe(base+"appointments/"+ref+"/links"),a.patientRef?patient(a.patientRef):Promise.resolve<Optional>({gap:"refused"}),maybe("/api/registry/proxy/reception-settings")]);
   return {records:{appointment:a,facility,links,patient:person,desk}};
  }
  if(code==="P08"){
   const outcome=obj(await must("/api/beds/proxy/outcome/"+ref,"noDischarge"));
   if(outcome.status!=="CONFIRMED"||outcome.outcome==="ADMISSION_CANCELLED")throw new Refusal("noDischarge");
   if(!validRef(outcome.patientId))throw new Refusal("unavailable");
   const base="/api/clinical/longitudinal/"+outcome.patientId.toLowerCase()+"/"+ref;
   const summary=obj(obj(await must(base+"/summary")).data);
   if(outcome.outcome==="DISCHARGED"&&summary.stage!=="DISCHARGED")throw new Refusal("noDischarge");
   const notes:Json[]=[];
   for(let after="",page=0;;page++){
    if(page===40)throw new Refusal("unavailable");
    const index=obj(obj(await must(base+"/note-index?limit=50"+(after?"&afterId="+after:""))).data);
    notes.push(...list(index.notes));
    if(index.nextId===null)break;
    if(!validRef(index.nextId))throw new Refusal("unavailable");
    after=index.nextId;
   }
   const final=notes.filter(n=>n.status==="SIGNED"||n.status==="AMENDED");
   const titles=summaryTitles(await maybe("/api/operations/proxy/M31/print-branding"));
   const isSummary=(n:Json)=>titles.includes(s(n.title).trim().toLowerCase());
   const roots=final.filter(n=>isSummary(n)&&!final.some(p=>p.id===n.parent));
   if(roots.length===0)throw new Refusal("noSummary");
   if(roots.length>1)throw new Refusal("manySummaries");
   // The summary and every signed amendment of it, whatever title the amendment carries.
   const chain=[roots[0]];
   for(let i=0;i<chain.length;i++)chain.push(...final.filter(n=>n.parent===chain[i].id&&!chain.includes(n)));
   if(roots[0].parent||!chain.some(n=>n.status==="SIGNED"))throw new Refusal("noSummary");
   const texts=(await Promise.all(chain.map(n=>must(base+"/notes/"+s(n.id))))).map(r=>obj(obj(r).data));
   if(texts.some(n=>(n.status!=="SIGNED"&&n.status!=="AMENDED")||!n.signedAt))throw new Refusal("noSummary");
   if(texts.some(n=>n.cosignPending!==false))throw new Refusal("cosign");
   texts.sort((x,y)=>Date.parse(s(x.signedAt))-Date.parse(s(y.signedAt)));
   const [diagnoses,person]=await Promise.all([maybe("/api/diagnoses/proxy/lineage/"+ref),patient(outcome.patientId)]);
   // Optional structured sources: the list of laboratory orders and the confirmed medication reconciliation. The signed text stays the content in force.
   const [lab,medication]=await Promise.all([maybe("/api/lab/proxy/patients/"+outcome.patientId.toLowerCase()+"/orders"),maybe("/api/medication/proxy/reconciliations/"+outcome.patientId.toLowerCase())]);
   return {records:{outcome,summary,texts,diagnoses,lab,medication,patient:person}};
  }
  if(code==="P09"){const referral=obj(await must("/api/referrals/proxy/detail/"+ref));return {records:{referral,patient:await patient(referral.patient_ref)}};}
  if(code==="P13"){
   const details=obj(await must("/api/operations/proxy/M14/cases/"+ref)),c=obj(details.case);
   if(s(c.caseId).toLowerCase()!==ref)throw new Refusal("unavailable");
   if(!s(obj(details.outcome).summary)||!["RECOVERY","COMPLETED"].includes(s(c.state)))throw new Refusal("noOutcome");
   const [person,signing]=await Promise.all([patient(c.patientRef),maybe("/api/operations/proxy/M14/cases/"+ref+"/operative-summary")]);
   return {records:{details,signing,patient:person}};
  }
  const unit=obj(await must("/api/blood-bank/proxy/unit/"+ref)),events=await must("/api/blood-bank/proxy/transfusion/"+ref);
  return {records:{unit,events,patient:await patient(obj(unit.reservation).patientRef)}};
 }catch(e){return {reason:e instanceof Refusal?e.reason:"unavailable"};}
}

/** A stored instant with its zone always stated. */
export function at(value:unknown,zone="UTC"):string{
 const d=new Date(s(value));if(!s(value)||!Number.isFinite(d.getTime()))return "";
 const format=(timeZone:string)=>new Intl.DateTimeFormat("sv-SE",{timeZone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}).format(d)+" "+timeZone;
 try{return format(zone);}catch{return format("UTC");}
}
/** Field id to cell. A template field that is absent from the result has no connected source. */
export function present(code:BoundCode,records:Record<string,unknown>,locale:Locale):Presented{
 if(code==="P03")return presentP03(records,locale);
 if(code==="P04")return presentP04(records,locale);
 if(code==="P05")return presentP05(records,locale);
 const blood=bloodCode(code);if(blood)return presentBlood(blood,records,locale);
 const t=STRINGS[locale],word=(v:unknown)=>t["is_"+s(v)]??s(v);
 const cell=(v:unknown,gap:Gap="notRecorded"):Cell=>s(v)?{value:s(v)}:{gap};
 const fields:Record<string,Cell>={},facts:[string,Cell][]=[],texts:Presented["texts"]=[];
 const fact=(label:string,v:unknown,gap?:Gap)=>{facts.push([t[label],cell(v,gap)]);};
 const person=(id:unknown,missing:Gap="notRecorded")=>{
  const o=(records.patient??{gap:"noSource"}) as Optional;
  fields.patient_3={gap:"policy"};
  if(!("body" in o)){fields.patient_2=s(id)?{gap:o.gap}:cell(id,missing);for(const k of ["patient_1","patient_4","patient_5"])fields[k]={gap:o.gap};return;}
  const p=obj(o.body);
  fields.patient_1=cell(p.legalName);
  fields.patient_2=cell(p.patientNumber,missing);
  fields.patient_4=cell(s(p.dateOfBirth)||(s(p.estimatedAgeYears)?t.estimatedAge+" "+s(p.estimatedAgeYears):""));
  fields.patient_5=cell(p.mergedInto?word("MERGED")+" → "+s(p.mergedInto):word(p.identityStatus));
 };
 if(code==="P01"){
  const p=obj(obj(records.patient).body);person(p.patientId);
  for(const n of [1,2,3,4,5])fields["document_"+n]={gap:"notIssued"};
  fields.document_6={value:t.patientRecord+" "+s(p.patientId)+" / "+t.revision+" "+s(p.revision)};
  // Identity group: the identity documents of the M01 read, shown only to a role with attribute-read and the patient in care scope.
  // The registry says why a list is missing; a registry without the field has no connected source.
  const docs=list(p.identityDocuments),state=s(p.identityDocumentsStatus);
  const docGap:Gap=!state?"noSource":state==="available"?"notRecorded":state==="refused"||state==="outside_care_scope"?"refused":"sourceDown";
  const many=(f:(d:Json)=>string)=>{const v=docs.map(f).filter(Boolean).join("; ");return v&&state==="available"?{value:v}:{gap:docGap} as Cell;};
  fields.identity_1=many(d=>join(s(locale==="fr"?d.typeLabelFr:d.typeLabelEn)||s(d.type),d.issuer));
  fields.identity_2=many(d=>s(d.reference));
  fields.identity_5=many(d=>s(d.stewardId)?t.steward+" "+s(d.stewardId)+(s(d.recordedAt)?" / "+at(d.recordedAt):""):"");
  fields.identity_3=cell(p.legalName);
  fields.identity_4=cell(word(p.identityStatus));
  fields.identity_6=cell(join(s(p.birthInformation)?t.birthInfo+" "+word("birth_"+s(p.birthInformation)):"",t.revision+" "+s(p.revision)));
  fact("revision",p.revision);
 }
 if(code==="P02"){
  const a=obj(records.appointment),facility=records.facility as Optional,links=records.links as Optional;
  const zone="body" in facility?s(obj(facility.body).timeZone)||"UTC":"UTC",when=at(a.startsAt,zone)+" – "+at(a.endsAt,zone),place=join(word(a.resourceType),a.resourceCode);
  person(a.patientRef,"refused");
  fields.encounter_1="body" in links?cell(obj(links.body).encounterRef):{gap:links.gap};
  fields.encounter_2=cell(place);
  for(const n of [1,2,3,4,5,6])fields["education_"+n]={gap:"noPreparation"};
  const desk=(records.desk??{gap:"noSource"}) as Optional,key="m01.reception.appointmentPreparation"+(locale==="fr"?"Fr":"En");
  const sentence="body" in desk?s(list(obj(desk.body).settings).find(x=>x.key===key)?.value).trim():"";
  if(sentence)fields.education_1={value:sentence};
  // The language the patient asked for, from the registry; an interpreter need is not recorded anywhere yet.
  const person0=(records.patient??{gap:"noSource"}) as Optional;
  if("body" in person0&&s(obj(person0.body).language))fields.education_3={value:t.preferredLanguage+" "+s(obj(person0.body).language)+" / "+t.interpreterUnknown};
  // Provider group: a bookable professional is the clinician; the place is the department contact. An appointment is not an order.
  fields.provider_1=a.resourceType==="PROVIDER"?cell(a.resourceCode):{gap:"notRecorded"};
  fields.provider_2={gap:"noSource"};fields.provider_3=cell(place);fields.provider_4={gap:"noSource"};fields.provider_5={gap:"noSource"};
  fact("appointment",a.appointmentId);fact("status",word(a.status));fact("version",a.version);fact("when",when);fact("place",place);
 }
 if(code==="P08"){
  const o=obj(records.outcome),e=obj(records.summary),notes=list(records.texts),last=notes[notes.length-1]??{},dx=records.diagnoses as Optional;
  person(o.patientId);
  fields.encounter_1=cell(e.encounterId);
  fields.discharge_1=cell(o.reason);
  fields.discharge_2="body" in dx?cell(list(Array.isArray(dx.body)?dx.body:obj(dx.body).diagnoses).filter(d=>d.status==="ACTIVE")
   .map(d=>s(d.display)+" ("+[s(d.codeSystem)+" "+s(d.code),word(d.certainty),word(d.role)].join(", ")+")").join("; ")):{gap:dx.gap};
  for(const n of [3,4,5,6])fields["discharge_"+n]={gap:"seeSummary"};
  const lab=(records.lab??{gap:"noSource"}) as Optional,medication=(records.medication??{gap:"noSource"}) as Optional;
  if("body" in lab){
   const all=list(obj(lab.body).orders),open=all.filter(x=>s(x.encounterId)===s(e.encounterId)&&!["VERIFIED","CANCELLED"].includes(s(x.status)));
   // the list is limited to 100 orders: a full page cannot prove that nothing else is pending
   if(Array.isArray(obj(lab.body).orders)&&all.length<100)fields.discharge_4={value:open.length?open.map(x=>t.labOrder+" "+s(x.orderId)+" ("+word("lab_"+s(x.status))+") / "+t.resultOwner+" "+(s(x.orderingClinicianId)||t.notRecorded)).join("; "):t.noPending};
  }
  if("body" in medication){
   const r=list(obj(medication.body).items).find(x=>s(x.encounterId)===s(e.encounterId));
   if(r)fields.discharge_5={value:[t.reconciliation+" "+word("recon_"+s(r.status)),...(r.status==="CONFIRMED"?list(r.lines).map(l=>(s(l.reportedText)||t.formulary+" "+s(l.formularyEntryId))+(s(l.doseText)?" "+s(l.doseText):"")+": "+word("line_"+s(l.disposition))):[])].join("\n")};
  }
  fields.discharge_7=cell(join(word(o.outcome),at(o.confirmedAt)));
  fields.signature_1=cell(last.signer);fields.signature_4=cell(at(last.signedAt));fields.signature_5=cell(last.id);
  fact("encounter",e.encounterId);fact("revision",e.revision);fact("status",word(o.outcome));fact("confirmed",join(at(o.confirmedAt),o.confirmedBy));
  for(const n of notes)texts.push({heading:t.signedText+": "+s(n.title)+" / "+word("note_"+s(n.status))+" / "+at(n.signedAt)+" / "+s(n.signer),
   body:[s(n.body),...Object.entries(obj(n.sections)).map(([k,v])=>k+": "+s(v))].filter(Boolean).join("\n\n")});
 }
 if(code==="P09"){const r=obj(records.referral);person(r.patient_ref);fields.referral_1=cell(r.recipientName||r.recipient_facility);fields.referral_2=cell(join(r.reason_code,r.urgency));}
 if(code==="P13"){
  const d=obj(records.details),c=obj(d.case),o=obj(d.outcome),h=obj(d.handover);
  const started=list(d.audit).find(a=>a.action==="PROCEDURE_STARTED");
  const intraop=(kind:string)=>list(d.intraop).filter(x=>x.eventKind===kind);
  const entries=list(d.anaesthesia),corrected=new Set(entries.map(x=>s(x.correctsEntryId)).filter(Boolean));
  person(c.patientRef);
  fields.procedure_1=cell(join(c.procedureCode,word(c.laterality)));
  fields.procedure_2={value:t.start+": "+(at(started?.occurredAt)||t.notRecorded)+" / "+t.end+": "+(at(o.completedAt)||t.notRecorded)};
  fields.procedure_4=cell([t.surgeon+" "+s(c.surgeonId),...intraop("TEAM_MEMBER").map(x=>join(x.value,x.staffId))].join("; "));
  fields.procedure_5=cell(entries.filter(x=>!corrected.has(s(x.entryId))).map(x=>s(x.fieldCode)+": "+s(x.value)+" ("+at(x.observedAt)+")").join("; "));
  fields.procedure_6=cell([s(o.summary),...intraop("EVENT").map(x=>join(x.value,x.note))].filter(Boolean).join("\n"));
  fields.procedure_7=cell(intraop("SPECIMEN").map(x=>join(x.value,x.note)).join("; "));
  for(const n of [1,2,3,4,5,6])fields["signature_"+n]={gap:"notSigned"};
  // Only a signature of the current version that the server verified again at this read counts as signed.
  const signing=(records.signing??{gap:"noSource"}) as Optional,now=obj(obj("body" in signing?signing.body:null).current);
  const mark=list(obj("body" in signing?signing.body:null).signatures).find(x=>x.version===now.version&&x.status==="VALID"&&x.contentDigest===now.contentDigest&&x.signerId===c.surgeonId);
  if(mark&&s(now.text)){
   fields.signature_1={value:t.surgeon+" "+s(mark.signerId)};fields.signature_2=cell(mark.privilege);fields.signature_3={gap:"policy"};fields.signature_4=cell(at(mark.signedAt));
   fields.signature_5={value:s(mark.signatureId)+" / SHA-256 "+s(mark.contentDigest)};fields.signature_6={value:t.verifiedInternal};
   texts.push({heading:t.signedText+" / "+t.version+" "+s(now.version)+" / "+at(mark.signedAt),body:s(now.text)});
  }
  fact("operation",c.caseId);fact("status",word(c.state));fact("version",c.version);fact("recordedBy",o.recordedBy);
  fact("handover",h.completedAt?join(h.receiverName,h.acknowledgedBy,at(h.completedAt)):"","notRecorded");
 }
 if(code==="P14"){
  const u=obj(records.unit),r=obj(u.reservation);
  person(r.patientRef);fields.transfusion_1=cell(join(u.unitRef,u.productCode));fields.transfusion_3=cell(r.issuedAt);
  fields.transfusion_4=cell(list(records.events).map(e=>join(e.recordedAt,e.kind,e.observationCode)).join("; "));
 }
 return {fields,facts,texts};
}
/** Every French string here is a draft listed in docs/certification/FRENCH_REVIEW_QUEUE.json. */
export const STRINGS:Record<Locale,Record<string,string>>={
 en:{ribbon:"PREVIEW - NOT ISSUED OR VALID",note:"Read-only preview of the live record. It is not signed or issued, and cannot be released from this screen.",gate:"Release status: blocked",blockers:"Unmet release requirements",
  loading:"Loading record",badRef:"Open this document from a record: its reference is missing or invalid.",
  notFound:"This record was not found in your facility scope.",signin:"Hospital sign-in required.",forbidden:"Your role cannot access this record.",dark:"This module is not authorized at this deployment.",unavailable:"The source service is unavailable.",
  merged:"This patient record was merged into another one. Open the current record.",noName:"Refused: no name is recorded for this patient, so a card would not carry two identifiers.",
  closed:"Refused: this appointment is cancelled, missed or finished.",noDischarge:"Refused: no confirmed discharge is recorded for this encounter.",
  noSummary:"Refused: no signed discharge summary is available for this encounter. The note must be titled “Discharge summary” and signed.",manySummaries:"Refused: this encounter has more than one signed discharge summary. Correct the record first.",
  cosign:"Refused: the discharge summary is waiting for a countersignature.",noOutcome:"Refused: no operative outcome is recorded for this case. Planned details are not an operative summary.",
  noCrossmatch:"Refused: no crossmatch of this unit has been verified by a second person.",noIssue:"Refused: this unit has not been issued.",noReaction:"Refused: no transfusion reaction is reported for this unit.",
  noSource:"No connected source",notRecorded:"Not recorded",refused:"Not shown: your role cannot read this source",sourceDown:"Not shown: the source service is unavailable",notIssued:"Not issued",notSigned:"Not signed",
  policy:"Not included: no hospital policy for this identifier is configured",seeSummary:"No structured source: check the signed summary text below",noPreparation:"No approved preparation instructions are connected: confirm with the service",
  changed:"The record changed after it was opened. Check the updated preview, then print again.",source:"Source record",readAt:"Read from the source",estimatedAge:"Estimated age in years:",patientRecord:"Patient record",
  revision:"Record revision",appointment:"Appointment",status:"Status",version:"Record version",when:"Date and time",place:"Place",encounter:"Encounter",confirmed:"Discharge confirmed",signedText:"Signed text",
  operation:"Operation",recordedBy:"Outcome recorded by",steward:"Recorded by",handover:"Recovery handover acknowledged",surgeon:"Surgeon",start:"Start",end:"End",
  is_PROVISIONAL:"Provisional, not verified",is_VERIFIED:"Verified",is_MERGED:"Merged",is_REQUESTED:"Requested, not confirmed",is_CONFIRMED:"Confirmed",is_ARRIVED:"Arrived",
  is_CLINIC:"Clinic",is_ROOM:"Room",is_PROVIDER:"Professional",is_EQUIPMENT:"Equipment",is_IMAGING:"Imaging",
  is_DISCHARGED:"Discharged",is_LEFT_AGAINST_ADVICE:"Left against medical advice",is_DECEASED:"Deceased",is_SUSPECTED:"Suspected",is_RULED_OUT:"Ruled out",is_PRIMARY:"Primary",is_SECONDARY:"Secondary",is_COMPLICATION:"Complication",
  is_note_SIGNED:"Signed",is_note_AMENDED:"Amended: read with the later text",is_LEFT:"Left",is_RIGHT:"Right",is_BILATERAL:"Both sides",is_MIDLINE:"Midline",is_NOT_APPLICABLE:"Side not applicable",is_RECOVERY:"In recovery",is_COMPLETED:"Completed",
  labOrder:"Laboratory order",resultOwner:"result followed by",noPending:"No laboratory order of this encounter is open",reconciliation:"Medication reconciliation:",formulary:"Formulary entry",
  verifiedInternal:"Internal signature verified at this read. Hospital approval of the document is still missing.",
  is_lab_REQUESTED:"requested",is_lab_ACCEPTED:"accepted",is_lab_COLLECTED:"specimen collected",is_lab_RECEIVED:"specimen received",is_lab_PROCESSED:"result not verified",is_lab_RECOLLECT_REQUIRED:"new specimen required",
  is_recon_SUBMITTED:"waiting for confirmation",is_recon_CONFIRMED:"confirmed",is_recon_REJECTED:"rejected",is_line_CONTINUE:"continue",is_line_CHANGE:"change",is_line_STOP:"stop",is_line_UNRESOLVED:"unresolved",
  birthInfo:"Birth information:",is_birth_KNOWN:"date of birth recorded",is_birth_ESTIMATED_AGE:"age estimated",is_birth_UNKNOWN:"unknown",
  preferredLanguage:"Preferred language:",interpreterUnknown:"interpreter need not recorded",facility:"Facility",noFacility:"No hospital profile is saved in the facility settings",
   confidentiality:"Confidential: protected medical information.",taxNumberLabel:"Tax number (NIU)",authorisationLabel:"Licence",
  print:"Print preview",lang:"Français"},
 fr:{ribbon:"APERÇU - NON DÉLIVRÉ NI VALIDE",note:"Aperçu en lecture seule du dossier. Il n'est ni signé ni délivré et ne peut pas être publié depuis cet écran.",gate:"Statut de délivrance : bloqué",blockers:"Conditions de délivrance non remplies",
  loading:"Chargement du dossier",badRef:"Ouvrez ce document depuis un dossier : sa référence est absente ou invalide.",
  notFound:"Ce dossier est introuvable dans votre établissement.",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",dark:"Ce module n'est pas autorisé sur ce déploiement.",unavailable:"Le service source est indisponible.",
  merged:"Ce dossier patient a été fusionné avec un autre. Ouvrez le dossier actuel.",noName:"Refusé : aucun nom n'est enregistré pour ce patient ; la carte ne porterait pas deux identifiants.",
  closed:"Refusé : ce rendez-vous est annulé, manqué ou terminé.",noDischarge:"Refusé : aucune sortie confirmée n'est enregistrée pour cet épisode de soins.",
  noSummary:"Refusé : aucun résumé de sortie signé n'est disponible pour cet épisode de soins. La note doit être intitulée « Résumé de sortie » et signée.",manySummaries:"Refusé : cet épisode de soins comporte plusieurs résumés de sortie signés. Corrigez d'abord le dossier.",
  cosign:"Refusé : le résumé de sortie attend une contresignature.",noOutcome:"Refusé : aucun résultat opératoire n'est enregistré pour ce cas. Les données prévues ne constituent pas un compte rendu opératoire.",
  noCrossmatch:"Refusé : aucune épreuve de compatibilité de cette unité n'a été vérifiée par une seconde personne.",noIssue:"Refusé : cette unité n'a pas été délivrée.",noReaction:"Refusé : aucune réaction transfusionnelle n'est signalée pour cette unité.",
  noSource:"Aucune source reliée",notRecorded:"Non enregistré",refused:"Non affiché : votre rôle ne permet pas de lire cette source",sourceDown:"Non affiché : le service source est indisponible",notIssued:"Non délivré",notSigned:"Non signé",
  policy:"Non inclus : aucune règle de l'hôpital n'est configurée pour cet identifiant",seeSummary:"Aucune source structurée : vérifiez le texte du résumé signé ci-dessous",noPreparation:"Aucune consigne de préparation approuvée n'est reliée : confirmez auprès du service",
  changed:"Le dossier a changé depuis son ouverture. Vérifiez l'aperçu mis à jour, puis relancez l'impression.",source:"Dossier source",readAt:"Lu à la source",estimatedAge:"Âge estimé en années :",patientRecord:"Dossier patient",
  revision:"Révision du dossier",appointment:"Rendez-vous",status:"Statut",version:"Version du dossier",when:"Date et heure",place:"Lieu",encounter:"Épisode de soins",confirmed:"Sortie confirmée",signedText:"Texte signé",
  operation:"Intervention",recordedBy:"Résultat enregistré par",steward:"Enregistré par",handover:"Transmission de réveil confirmée",surgeon:"Chirurgien",start:"Début",end:"Fin",
  is_PROVISIONAL:"Provisoire, non vérifié",is_VERIFIED:"Vérifié",is_MERGED:"Fusionné",is_REQUESTED:"Demandé, non confirmé",is_CONFIRMED:"Confirmé",is_ARRIVED:"Arrivé",
  is_CLINIC:"Consultation",is_ROOM:"Salle",is_PROVIDER:"Professionnel",is_EQUIPMENT:"Équipement",is_IMAGING:"Imagerie",
  is_DISCHARGED:"Sorti",is_LEFT_AGAINST_ADVICE:"Sorti contre avis médical",is_DECEASED:"Décédé",is_SUSPECTED:"Suspecté",is_RULED_OUT:"Écarté",is_PRIMARY:"Principal",is_SECONDARY:"Secondaire",is_COMPLICATION:"Complication",
  is_note_SIGNED:"Signé",is_note_AMENDED:"Modifié : à lire avec le texte ultérieur",is_LEFT:"Gauche",is_RIGHT:"Droite",is_BILATERAL:"Deux côtés",is_MIDLINE:"Ligne médiane",is_NOT_APPLICABLE:"Côté sans objet",is_RECOVERY:"En salle de réveil",is_COMPLETED:"Terminé",
  labOrder:"Demande de laboratoire",resultOwner:"résultat suivi par",noPending:"Aucune demande de laboratoire de ce séjour n'est en cours",reconciliation:"Conciliation médicamenteuse :",formulary:"Entrée du formulaire",
  verifiedInternal:"Signature interne vérifiée à cette lecture. L'approbation du document par l'hôpital manque encore.",
  is_lab_REQUESTED:"demandée",is_lab_ACCEPTED:"acceptée",is_lab_COLLECTED:"échantillon prélevé",is_lab_RECEIVED:"échantillon reçu",is_lab_PROCESSED:"résultat non vérifié",is_lab_RECOLLECT_REQUIRED:"nouvel échantillon requis",
  is_recon_SUBMITTED:"en attente de confirmation",is_recon_CONFIRMED:"confirmée",is_recon_REJECTED:"rejetée",is_line_CONTINUE:"poursuivre",is_line_CHANGE:"modifier",is_line_STOP:"arrêter",is_line_UNRESOLVED:"non résolu",
  birthInfo:"Information de naissance :",is_birth_KNOWN:"date de naissance enregistrée",is_birth_ESTIMATED_AGE:"âge estimé",is_birth_UNKNOWN:"inconnue",
  preferredLanguage:"Langue souhaitée :",interpreterUnknown:"besoin d'interprète non enregistré",facility:"Établissement",noFacility:"Aucun profil d'hôpital n'est enregistré dans les paramètres de l'établissement",
   confidentiality:"Confidentiel : informations médicales protégées.",taxNumberLabel:"Numéro fiscal (NIU)",authorisationLabel:"Autorisation",
  print:"Imprimer l'aperçu",lang:"English"}
};

/** Letterhead of every bound print (owner's drawn universal letterhead, 0-letterhead.html). Name in both languages, seal or logo,
 * address, telephone, e-mail, tax number (NIU) and authorisation number when set, and the footers in both languages come only from
 * the M29 hospital profile of the signed-in facility and the M31 print branding; nothing is invented and an unset value is null
 * (never printed). The verification code, its payload and the copy number are present only when the caller supplies a real one
 * through the branding record: no code is drawn without a payload behind it. */
export type Letterhead={name:string|null;altName:string|null;logo:string|null;seal:string|null;lines:string[];footer:string|null;footerEn:string|null;footerFr:string|null;
 taxNumber:string|null;authorisationNumber:string|null;confidentiality:string;verificationCode:string|null;verificationPayload:string|null;copyNumber:number|null};
export function letterhead(profile:{configured?:boolean;values?:Record<string,unknown>}|null,branding:Record<string,unknown>,locale:Locale):Letterhead{
 const v=obj(profile?.values),b=obj(branding),t=STRINGS[locale];
 const localName=s(v.hospitalName)||s(b.nameEn),frenchName=s(b.nameFr);
 const name=(locale==="fr"?frenchName||localName:localName||frenchName)||null;
 const other=locale==="fr"?localName:frenchName;
 const altName=other&&other!==name?other:null;
 const type=s(v.logoMediaType),data=s(v.logoBase64);
 const logo=(type==="image/png"||type==="image/jpeg")&&/^[A-Za-z0-9+/]+=*$/.test(data)?"data:"+type+";base64,"+data:null;
 const sealType=s(v.sealMediaType),sealData=s(v.sealBase64);
 const seal=sealType==="image/png"&&/^[A-Za-z0-9+/]+=*$/.test(sealData)?"data:"+sealType+";base64,"+sealData:null;
 const lines=[s(v.address)||s(b.address),s(v.phone),s(v.email)||s(b.contact)].filter(Boolean);
 const verificationCode=s(b.verificationCode)||null;
 const verificationPayload=s(b.verificationPayload)||null;
 const copyRaw=b.copyNumber;
 return {name,altName,logo,seal,lines,footer:s(locale==="fr"?b.footerFr:b.footerEn)||null,footerEn:s(b.footerEn)||null,footerFr:s(b.footerFr)||null,
  taxNumber:s(v.taxNumber)||s(v.issuerTaxId)||s(b.taxNumber)||null,
  authorisationNumber:s(v.authorisationNumber)||s(v.issuerAuthorisationNo)||s(b.authorisationNumber)||null,
  confidentiality:t.confidentiality,verificationCode,verificationPayload,
  copyNumber:typeof copyRaw==="number"&&Number.isFinite(copyRaw)?copyRaw:null};
}
