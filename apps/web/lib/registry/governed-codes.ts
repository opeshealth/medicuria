/**
 * M01 registration pick lists: why a demographic record changed, why a merge or unmerge request was decided, and which kind of document is the
 * evidence. These are administrative codes (no clinical meaning). The service still validates every value (reason ^[A-Z][A-Z0-9_]{2,63}$,
 * evidence ^[A-Za-z0-9:._/-]{8,200}$); staff choose from the list instead of typing a code.
 */
export type Code={code:string;en:string;fr:string};
export const CHANGE_REASONS:readonly Code[]=[
 {code:"NAME_CORRECTION",en:"Name spelled wrongly",fr:"Nom mal orthographié"},
 {code:"LEGAL_NAME_CHANGE",en:"Legal change of name",fr:"Changement légal de nom"},
 {code:"DOB_CORRECTION",en:"Date of birth corrected",fr:"Date de naissance corrigée"},
 {code:"SEX_CORRECTION",en:"Sex corrected",fr:"Sexe corrigé"},
 {code:"LANGUAGE_UPDATE",en:"Preferred language changed",fr:"Langue préférée modifiée"},
 {code:"DATA_ENTRY_ERROR",en:"Data entry error",fr:"Erreur de saisie"},
];
export const MERGE_DECISION_REASONS:readonly Code[]=[
 {code:"SAME_PERSON_CONFIRMED",en:"Same person, confirmed by the evidence",fr:"Même personne, confirmée par la preuve"},
 {code:"NOT_SAME_PERSON",en:"Not the same person",fr:"Pas la même personne"},
 {code:"INSUFFICIENT_EVIDENCE",en:"Evidence not sufficient",fr:"Preuve insuffisante"},
 {code:"WRONG_RECORD_SELECTED",en:"Wrong record selected",fr:"Mauvais dossier choisi"},
 {code:"MERGED_IN_ERROR",en:"Merged in error (unmerge)",fr:"Fusion faite par erreur (annulation)"},
];
export const EVIDENCE_KINDS:readonly Code[]=[
 {code:"NATIONAL_ID",en:"National identity card",fr:"Carte nationale d'identité"},
 {code:"PASSPORT",en:"Passport",fr:"Passeport"},
 {code:"BIRTH_CERTIFICATE",en:"Birth certificate",fr:"Acte de naissance"},
 {code:"DRIVING_LICENCE",en:"Driving licence",fr:"Permis de conduire"},
 {code:"RESIDENCE_PERMIT",en:"Residence permit",fr:"Titre de séjour"},
 {code:"INSURANCE_CARD",en:"Health insurance card",fr:"Carte d'assurance maladie"},
 {code:"SIGNED_DECLARATION",en:"Signed identity declaration form",fr:"Formulaire de déclaration d'identité signé"},
];
export const codeLabel=(list:readonly Code[],code:string,lang:"en"|"fr")=>{const hit=list.find(c=>c.code===code);return hit?(lang==="fr"?hit.fr:hit.en):code;};
export const inList=(list:readonly Code[],code:string)=>list.some(c=>c.code===code);
/** Keeps the characters an evidence reference may contain; spaces become dashes. */
export const cleanDocumentNumber=(v:string)=>v.trim().replace(/\s+/g,"-").replace(/[^A-Za-z0-9._/-]/g,"").slice(0,160);
/** "PASSPORT:AB123456": the document kind and the number written on it. Null until both are present and the result is a valid evidence reference. */
export function evidenceRef(kind:string,number:string):string|null{
 const n=cleanDocumentNumber(number);
 if(!inList(EVIDENCE_KINDS,kind)||!n)return null;
 const ref=kind+":"+n;
 return /^[A-Za-z0-9:._/-]{8,200}$/.test(ref)?ref:null;
}
/** Splits a recorded reference back into kind and number for display ("Passport AB123456"); unknown shapes are shown as recorded. */
export function describeEvidence(ref:string,lang:"en"|"fr"):string{
 const i=ref.indexOf(":");
 if(i>0&&inList(EVIDENCE_KINDS,ref.slice(0,i)))return codeLabel(EVIDENCE_KINDS,ref.slice(0,i),lang)+" "+ref.slice(i+1);
 return ref;
}
