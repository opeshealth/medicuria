/**
 * The identity document of a registration (owner, 22 December 2026: the type is compulsory). Shared by every form that registers a patient. The
 * service enforces the same rule (RegistrationIdentityDocument.java, setting m01.reception.identityDocumentType); these helpers name the field first.
 */
export type DocumentLater="EMERGENCY"|"MASS_CASUALTY"|"UNKNOWN_PATIENT"|"NEWBORN"|"IMPORT";
/** "No document presented": a person without papers is still registered. No number is asked. */
export const NO_DOCUMENT="NONE";
type Type={code:string;labelEn:string;labelFr:string;issuerRequired:boolean};
const type=(code:string,labelEn:string,labelFr:string):Type=>({code,labelEn,labelFr,issuerRequired:false});
/** The installation's standard types, offered when the hospital's own list may not be read by this job. The service checks the choice. */
export const STANDARD_DOCUMENT_TYPES:readonly Type[]=[type("NATIONAL_ID","National ID card","Carte nationale d’identité"),type("PASSPORT","Passport","Passeport"),
 type("BIRTH_CERTIFICATE","Birth certificate","Acte de naissance"),type("DRIVING_LICENCE","Driving licence","Permis de conduire"),
 type("RESIDENCE_PERMIT","Residence permit","Titre de séjour"),type("INSURANCE_CARD","Insurance card","Carte d’assurance")];
export const DOCUMENT_TEXT={
 en:{none:"No document presented",needType:"Choose the type of identity document. If the patient has none, choose “No document presented”.",needNumber:"Enter the number of the identity document.",
  needIssuer:"Enter who issued the identity document.",inUse:"This document number is already on another patient’s record. Search for that record, or choose “No document presented”.",
  notActive:"This hospital no longer accepts this type of identity document. Choose another type.",
  notSetUp:"Identity document numbers cannot be kept on this server yet. Choose “No document presented” and tell the administrator."},
 fr:{none:"Aucun document présenté",needType:"Choisissez le type de pièce d’identité. Si le patient n’en a pas, choisissez « Aucun document présenté ».",needNumber:"Saisissez le numéro de la pièce d’identité.",
  needIssuer:"Indiquez qui a délivré la pièce d’identité.",inUse:"Ce numéro de pièce figure déjà dans le dossier d’un autre patient. Cherchez ce dossier, ou choisissez « Aucun document présenté ».",
  notActive:"Cet hôpital n’accepte plus ce type de pièce d’identité. Choisissez un autre type.",
  notSetUp:"Les numéros de pièce d’identité ne peuvent pas encore être conservés sur ce serveur. Choisissez « Aucun document présenté » et prévenez l’administrateur."}} as const;
export type DocumentForm={type:string;number:string;issuer:string};
export type DocumentProblem=null|"type"|"number"|"issuer";
export const isDocument=(t:string)=>t!==""&&t!==NO_DOCUMENT;
/** What is missing. {later}: the registration is completed later (emergency, unknown patient...), so an empty type is accepted. */
export function documentProblem(f:DocumentForm,o:{required:boolean;later?:DocumentLater|null;issuerRequired?:boolean}):DocumentProblem{
 if(!f.type){
  // A typed number without its type would be lost: the type is asked, also when the hospital made it optional.
  if(f.number.trim()||f.issuer.trim())return "type";
  return o.required&&!o.later?"type":null;
 }
 if(!isDocument(f.type))return null;
 return !f.number.trim()?"number":o.issuerRequired&&!f.issuer.trim()?"issuer":null;
}
export const problemText=(p:Exclude<DocumentProblem,null>,lang:"en"|"fr")=>{const t=DOCUMENT_TEXT[lang];return p==="type"?t.needType:p==="number"?t.needNumber:t.needIssuer;};
/** The registration fields to send. A number typed before "No document presented" was chosen is not sent. */
export function documentBody(f:DocumentForm,later?:DocumentLater|null):Record<string,string>{
 if(!f.type)return later?{identityDocumentLater:later}:{};
 if(!isDocument(f.type))return {identityDocumentType:NO_DOCUMENT};
 return {identityDocumentType:f.type,identityDocumentNumber:f.number.trim(),...(f.issuer.trim()?{identityDocumentIssuer:f.issuer.trim()}:{})};
}
/** The service's refusal about the document in words, with the field it is about; null: the refusal is about something else. */
export function documentRefusal(code:string,lang:"en"|"fr"):{field:Exclude<DocumentProblem,null>;text:string}|null{
 const t=DOCUMENT_TEXT[lang];
 switch(code){
  case "identity_document_required":return {field:"type",text:t.needType};
  case "identity_document_number_required":return {field:"number",text:t.needNumber};
  case "issuer_required":return {field:"issuer",text:t.needIssuer};
  case "identifier_in_use":return {field:"number",text:t.inUse};
  case "code_not_active":return {field:"type",text:t.notActive};
  case "attributes_not_configured":return {field:"type",text:t.notSetUp};
  default:return null;
 }
}
