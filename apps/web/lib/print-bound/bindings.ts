/** Data-bound previews of the print register (P01, P02, P08, P09, P13, P14). Values come only from the module's own authorized BFF route;
 * a template field with no authoritative source stays blank. Release is never decided here: the issuance gate has no evidence and always blocks. */
export type Locale="en"|"fr";
export type Json=Record<string,unknown>;
export const BOUND_CODES=["P01","P02","P08","P09","P13","P14"] as const;
export type BoundCode=(typeof BOUND_CODES)[number];
export function isBoundCode(v:string):v is BoundCode{return (BOUND_CODES as readonly string[]).includes(v);}
const uuidRe=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function validRef(v:string|null|undefined):v is string{return !!v&&uuidRe.test(v);}
/** BFF GET endpoints for a record; null when no authoritative read exists, and the print refuses instead of guessing. */
export function sources(code:BoundCode,ref:string):string[]|null{
 switch(code){
  case "P01":return ["/api/registry/proxy/read/"+ref];
  case "P02":return ["/api/scheduling/proxy/appointments?limit=100"];
  case "P08":return null;
  case "P09":return ["/api/referrals/proxy/detail/"+ref];
  case "P13":return ["/api/operations/proxy/M14/cases/"+ref];
  case "P14":return ["/api/m15/proxy/unit/"+ref,"/api/m15/proxy/transfusion/"+ref];
 }
}
const s=(v:unknown)=>v===null||v===undefined||v===""?"":String(v);
const join=(...v:unknown[])=>v.map(s).filter(Boolean).join(" / ");
/** Field id to value. Only keys the service really returns are bound; the rest of the template prints blank. */
export function bind(code:BoundCode,ref:string,replies:unknown[]):Record<string,string>|null{
 const a=replies[0];
 if(code==="P01"){const p=a as Json;return {patient_1:s(p.legalName),patient_2:s(p.patientId),patient_4:s(p.dateOfBirth)};}
 if(code==="P02"){
  const row=Array.isArray(a)?(a as Json[]).find(x=>x.id===ref):undefined;
  return row?{encounter_1:s(row.id),patient_2:s(row.patient_ref)}:null;
 }
 if(code==="P09"){const r=a as Json;return {patient_2:s(r.patient_ref),referral_1:s(r.recipient_facility),referral_2:join(r.reason_code,r.urgency)};}
 if(code==="P13"){
  const c=((a as Json).case??{}) as Json;
  return {patient_2:s(c.patientRef),procedure_1:join(c.procedureCode,c.laterality),procedure_2:s(c.scheduledStart),procedure_4:s(c.surgeonId)};
 }
 if(code==="P14"){
  const u=a as Json,res=(u.reservation??{}) as Json,events=(Array.isArray(replies[1])?replies[1]:[]) as Json[];
  return {patient_2:s(res.patientRef),transfusion_1:join(u.unitRef,u.productCode),transfusion_3:s(res.issuedAt),
   transfusion_4:events.map(e=>join(e.recordedAt,e.kind,e.observationCode)).join("; ")};
 }
 return null;
}
export const STRINGS:Record<Locale,Record<string,string>>={
 en:{ribbon:"PREVIEW - NOT ISSUED OR VALID",note:"Read-only preview of the live record. It is not signed or issued, and cannot be released from this screen.",gate:"Release status: blocked",blockers:"Unmet release requirements",
  loading:"Loading record",badRef:"Open this document from a record: its reference is missing or invalid.",noSource:"Refused: no authoritative read of this document's data exists yet, so nothing can be bound. Only the blank template is available.",
  notFound:"This record was not found in your facility scope.",signin:"Hospital sign-in required.",forbidden:"Your role cannot access this record.",dark:"This module is not authorized at this deployment.",unavailable:"The source service is unavailable.",print:"Print preview",blank:"blank",lang:"Français"},
 fr:{ribbon:"APERÇU - NON DÉLIVRÉ NI VALIDE",note:"Aperçu en lecture seule du dossier. Il n'est ni signé ni délivré et ne peut pas être publié depuis cet écran.",gate:"Statut de délivrance : bloqué",blockers:"Conditions de délivrance non remplies",
  loading:"Chargement du dossier",badRef:"Ouvrez ce document depuis un dossier : sa référence est absente ou invalide.",noSource:"Refusé : aucune lecture faisant autorité de ces données n'existe encore, rien ne peut être lié. Seul le modèle vierge est disponible.",
  notFound:"Ce dossier est introuvable dans votre établissement.",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",dark:"Ce module n'est pas autorisé sur ce déploiement.",unavailable:"Le service source est indisponible.",print:"Imprimer l'aperçu",blank:"vide",lang:"English"}
};
