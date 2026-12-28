/**
 * Catalogue printables of the blood bank bound to one blood unit (audit W5-08, v2 AC-01): HT-BLO-005 crossmatch verification worksheet,
 * HT-BLO-006 blood issue and collection register, HT-BLO-008 suspected transfusion reaction report. Same contract as lib/print-bound/bindings.ts:
 * values come only from the M15 BFF and the patient registry read; a field without a value says why; release is never decided here.
 * Each document is refused as a whole when its main fact is absent: no crossmatch VERIFIED by a second person, no issue in the unit's trace,
 * or no reported reaction. A recorded-but-unverified, rejected or revoked crossmatch is never printed as a verification.
 */
import {showLongDate} from "../facility-format.ts";
import type {Cell,Gap,Json,Loaded,Locale,Presented,Read} from "../print-bound/bindings";

export const BLOOD_CODES=["HT-BLO-005","HT-BLO-006","HT-BLO-008"] as const;
export type BloodCode=(typeof BLOOD_CODES)[number];
export function bloodCode(code:string):BloodCode|null{return (BLOOD_CODES as readonly string[]).includes(code)?code as BloodCode:null;}

const s=(v:unknown)=>v===null||v===undefined||v===""?"":String(v);
const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Json;
const list=(v:unknown)=>(Array.isArray(v)?v:[]) as Json[];
const join=(...v:unknown[])=>v.map(s).filter(Boolean).join(" / ");
const uuidRe=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
type Optional={body:unknown}|{gap:Gap};
const M15="/api/blood-bank/proxy/",PATIENT="/api/registry/proxy/read/";

function stamp(value:unknown,zone="UTC"):string{
 const d=new Date(s(value));if(!s(value)||!Number.isFinite(d.getTime()))return "";
 return new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}).format(d)+" "+zone;
}
const live=(r:Json)=>r.status==="VERIFIED"&&!s(r.revokedAt);
const byTime=(k:string)=>(x:Json,y:Json)=>Date.parse(s(x[k]))-Date.parse(s(y[k]));

/**
 * Reads what a blood document needs: the unit, then its crossmatch, issue or reaction. Without that record it gives the reason and no
 * document. Only the patient's name may be missing; the document then says why.
 */
export async function loadBlood(code:BloodCode,reference:string|null,read:Read):Promise<Loaded>{
 if(!reference||!uuidRe.test(reference))return {reason:"badRef"};
 const ref=reference.toLowerCase();
 const fail=(status:number,body:unknown):Loaded=>({reason:status===401?"signin":status===403?"forbidden":status===404?"notFound":s(obj(body).code||obj(body).error)==="module_not_authorized"?"dark":"unavailable"});
 const maybe=async(url:string):Promise<Optional>=>{try{const r=await read(url);return r.status===200?{body:r.body}:{gap:r.status===401||r.status===403?"refused":r.status===404?"notRecorded":"sourceDown"};}catch{return {gap:"sourceDown"};}};
 const patient=(id:unknown):Promise<Optional>=>uuidRe.test(s(id))?maybe(PATIENT+s(id).toLowerCase()):Promise.resolve({gap:"noSource"});
 try{
  const unit=await read(M15+"unit/"+ref);
  if(unit.status!==200)return fail(unit.status,unit.body);
  const u=obj(unit.body);
  if(s(u.unitId).toLowerCase()!==ref)return {reason:"unavailable"};
  if(code==="HT-BLO-005"){
   const labs=await read(M15+"lab-results?limit=200");
   if(labs.status!==200)return fail(labs.status,labs.body);
   const rows=list(labs.body);
   const cross=rows.filter(r=>r.kind==="CROSSMATCH"&&s(r.unitId).toLowerCase()===ref&&live(r)).sort(byTime("decidedAt"));
   if(!cross.length)return {reason:"noCrossmatch"};
   const last=cross[cross.length-1];
   const grouping=rows.filter(r=>r.kind==="GROUPING"&&s(r.patientRef)===s(last.patientRef)&&live(r)).sort(byTime("decidedAt"));
   return {records:{unit:u,crossmatch:last,grouping:grouping[grouping.length-1]??null,patient:await patient(last.patientRef)}};
  }
  const trace=await read(M15+"trace/"+ref);
  if(trace.status!==200)return fail(trace.status,trace.body);
  const steps=list(trace.body);
  if(code==="HT-BLO-006"){
   const issues=steps.filter(t=>["ISSUE","ISSUE_WITHOUT_PAYMENT","ISSUE_ONE_PERSON","ISSUE_UNPAID_ONE_PERSON"].includes(s(t.action)));
   if(!issues.length)return {reason:"noIssue"};
   const last=issues[issues.length-1];
   return {records:{unit:u,trace:steps,issue:last,patient:await patient(last.patientRef)}};
  }
  const events=await read(M15+"transfusion/"+ref);
  if(events.status!==200)return fail(events.status,events.body);
  const ev=list(events.body);
  if(!ev.some(e=>e.kind==="REACTION"))return {reason:"noReaction"};
  const who=[...steps].reverse().find(t=>uuidRe.test(s(t.patientRef)))?.patientRef??obj(u.reservation).patientRef;
  return {records:{unit:u,events:ev,patientRef:who,patient:await patient(who)}};
 }catch{return {reason:"unavailable"};}
}

const WORDS:Record<Locale,Record<string,string>>={
 en:{unit:"Unit",product:"product",group:"group",expires:"expires",crossmatch:"Crossmatch result",sample:"sample",validUntil:"valid until",recordedBy:"Recorded by",verifiedBy:"Verified by (second person)",verifiedAlone:"Verified by (the same person)",checkedBy:"Second check by",
  verifiedAt:"Verified at",noGrouping:"No verified patient grouping is on record",grouping:"Patient grouping",issued:"Issued",issuedBy:"Issued by",receiver:"Received by",checks:"Bedside checks passed",
  returned:"Returned",administered:"Administered",reaction:"Reaction",severity:"severity",onset:"onset",stopped:"transfusion stopped",notStopped:"transfusion not stopped",signs:"signs",
  review:"Physician review",imputability:"imputability",noReview:"Waiting for physician review",reportedBy:"Reported by",note:"Note",action:"step"},
 fr:{unit:"Unité",product:"produit",group:"groupe",expires:"péremption",crossmatch:"Résultat de compatibilité",sample:"échantillon",validUntil:"valable jusqu’au",recordedBy:"Saisi par",verifiedBy:"Vérifié par (seconde personne)",verifiedAlone:"Vérifié par (la même personne)",checkedBy:"Second contrôle par",
  verifiedAt:"Vérifié le",noGrouping:"Aucun groupage vérifié du patient n’est enregistré",grouping:"Groupage du patient",issued:"Délivré",issuedBy:"Délivré par",receiver:"Reçu par",checks:"Contrôles au lit réussis",
  returned:"Retourné",administered:"Administré",reaction:"Réaction",severity:"gravité",onset:"début",stopped:"transfusion arrêtée",notStopped:"transfusion non arrêtée",signs:"signes",
  review:"Revue médicale",imputability:"imputabilité",noReview:"En attente de la revue médicale",reportedBy:"Signalé par",note:"Note",action:"étape"},
};

/**
 * Turns the records into the fields of the document. A value that is not recorded stays a named gap; nothing is filled in, signed or
 * issued here.
 */
export function presentBlood(code:BloodCode,records:Record<string,unknown>,locale:Locale,zone="UTC"):Presented{
 const w=WORDS[locale],fields:Record<string,Cell>={},facts:[string,Cell][]=[],texts:Presented["texts"]=[];
 const cell=(v:unknown,gap:Gap="notRecorded"):Cell=>s(v)?{value:s(v)}:{gap};
 /** The hospital patient number the registry gave with the name. */
 const numberOf=(o:Optional|undefined):Cell=>o&&"body" in o?cell(obj(o.body).patientNumber):{gap:o?o.gap:"noSource"};
 const u=obj(records.unit),p=records.patient as Optional|undefined;
 const unitLine=join(u.unitRef,w.product+" "+s(u.productCode),w.group+" "+s(u.groupCode),s(u.expiresAt)?w.expires+" "+stamp(u.expiresAt,zone):"");
 if(p&&"body" in p){const b=obj(p.body);fields.patient_1=cell(b.legalName);fields.patient_4=cell(s(b.dateOfBirth)?showLongDate(s(b.dateOfBirth),locale,"UTC"):"");fields.patient_5=cell(b.identityStatus);}
 else for(const k of ["patient_1","patient_4","patient_5"])fields[k]={gap:p?p.gap:"noSource"};
 fields.patient_3={gap:"policy"};
 for(const n of [1,2,3,4,5,6])fields["signature_"+n]={gap:"notSigned"};
 for(const n of [1,2,3,4,5])fields["document_"+n]={gap:"notIssued"};
 fields.document_6={value:w.unit+" "+s(u.unitRef)+" / "+s(u.unitId)};
 for(const n of [1,2,3,4])fields["transfusion_"+n]={gap:"notRecorded"};
 facts.push([w.unit,cell(unitLine)]);
 if(code==="HT-BLO-005"){
  const x=obj(records.crossmatch),g=records.grouping?obj(records.grouping):null;
  fields.patient_2=numberOf(p);
  fields.transfusion_1=cell(join(unitLine,w.crossmatch+" "+s(x.resultCode),w.sample+" "+s(x.sampleRef),w.validUntil+" "+stamp(x.validUntil,zone)));
  fields.transfusion_2=g?cell(join(w.grouping+" "+s(g.groupCode),w.sample+" "+s(g.sampleRef),w.verifiedAt+" "+stamp(g.decidedAt,zone))):{value:w.noGrouping};
  facts.push([w.crossmatch,cell(x.resultCode)],[w.recordedBy,cell(join(x.recordedBy,stamp(x.recordedAt,zone)))],[x.singlePerson===true?w.verifiedAlone:w.verifiedBy,cell(join(x.decidedBy,stamp(x.decidedAt,zone)))]);
  if(x.singlePerson===true&&s(x.secondCheckedAt))facts.push([w.checkedBy,cell(join(x.secondCheckedBy,stamp(x.secondCheckedAt,zone)))]);
  if(s(x.note))facts.push([w.note,cell(x.note)]);
 }else if(code==="HT-BLO-006"){
  const i=obj(records.issue),r=obj(u.reservation);
  fields.patient_2=numberOf(p);
  fields.transfusion_1=cell(unitLine);
  fields.transfusion_3=cell(join(w.issued+" "+stamp(i.occurredAt,zone),w.issuedBy+" "+s(i.actorId),s(r.issueReceiver)?w.receiver+" "+s(r.issueReceiver):"",s(r.reservationId)?w.checks+" "+s(r.bedsideChecksPassed):""));
  fields.transfusion_4=cell(list(records.trace).map(t=>join(stamp(t.occurredAt,zone),s(t.action),s(t.toState),s(t.actorId))).join("\n"));
  facts.push([w.issued,cell(stamp(i.occurredAt,zone))],[w.issuedBy,cell(i.actorId)]);
 }else{
  const ev=list(records.events),rx=ev.filter(e=>e.kind==="REACTION"),rv=ev.filter(e=>e.kind==="REACTION_REVIEW");
  fields.patient_2=numberOf(p);
  fields.transfusion_1=cell(unitLine);
  fields.transfusion_4=cell(rx.map(e=>join(stamp(e.recordedAt,zone),w.reaction+" "+s(e.reactionCategory),w.severity+" "+s(e.reactionSeverity),
   s(e.reactionOnsetAt)?w.onset+" "+stamp(e.reactionOnsetAt,zone):"",e.transfusionStopped===true?w.stopped:e.transfusionStopped===false?w.notStopped:"",
   list(e.reactionSigns).length?w.signs+" "+list(e.reactionSigns).map(s).join(", "):"")).join("\n"));
  const last=rx[rx.length-1]??{};
  facts.push([w.reportedBy,cell(join(last.actorId,stamp(last.recordedAt,zone)))]);
  if(s(last.note))texts.push({heading:w.reaction+" / "+w.note,body:s(last.note)});
  const review=rv.filter(e=>Date.parse(s(e.recordedAt))>=Date.parse(s(last.recordedAt))).pop();
  facts.push([w.review,review?cell(join(w.imputability+" "+s(review.imputability),review.actorId,stamp(review.recordedAt,zone))):{value:w.noReview}]);
  if(review&&s(review.note))texts.push({heading:w.review+" / "+w.note,body:s(review.note)});
 }
 return {fields,facts,texts};
}
