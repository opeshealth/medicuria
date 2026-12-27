/**
 * Whether the pharmacy needs a second person (settings m13.secondPerson.*, V1582), as the pages say it. The service and the database decide; this only
 * keeps the words and the buttons in step. Not read, or refused: a second person is needed, as shipped. Pure: tested without a browser.
 */
export type SecondPersonRule="stock"|"settings"|"problems"|"supplier"|"reference";
export type SecondPersonRules=Record<SecondPersonRule,boolean>;
export const TWO_PEOPLE:SecondPersonRules={stock:true,settings:true,problems:true,supplier:true,reference:true};
export function secondPersonRules(data:unknown):SecondPersonRules{
 const out={...TWO_PEOPLE};
 if(data&&typeof data==="object")for(const rule of Object.keys(out) as SecondPersonRule[]){
  const part=(data as Record<string,unknown>)[rule];
  if(part&&typeof part==="object"&&(part as Record<string,unknown>).required===false)out[rule]=false;
 }
 return out;
}
/** What a page says where one person is enough. note: beside the form. said: after it was sent. */
const ONE:Record<"note"|"said",[string,string]>={
 note:["It counts after it is approved. In this hospital one person may do both, except for a controlled medicine.","Cela compte après approbation. Dans cet hôpital, une seule personne peut faire les deux, sauf pour un médicament contrôlé."],
 said:["Recorded. It waits for approval: you may approve it yourself.","Enregistré. Cela attend une approbation : vous pouvez l’approuver vous-même."]};
/** The words of the page: `two` while a second person is needed, the matching sentence above when one person is enough. */
export const secondPersonWords=(needed:boolean,two:string,kind:keyof typeof ONE,lang:"en"|"fr")=>needed?two:ONE[kind][lang==="fr"?1:0];
/** The name of each rule, as the control panel lists it. */
const NAMES:Record<SecondPersonRule,[string,string]>={
 stock:["Pharmacy stock changes","Changements de stock de la pharmacie"],settings:["Rules and reasons of the pharmacy","Règles et motifs de la pharmacie"],
 problems:["Dispensing problems and closed supplies","Problèmes de dispensation et remises clôturées"],supplier:["Claims to a pharmacy supplier","Réclamations à un fournisseur de la pharmacie"],
 reference:["Facts of a medicine","Informations d’un médicament"]};
/** A wish to switch a rule off: it waits until another person agrees, and the person who asked cannot be that person. */
export type OffRequest={rule:SecondPersonRule;id:string;reason:string;by:string;at:string;name:[string,string]};
export function offRequests(data:unknown):OffRequest[]{
 if(!data||typeof data!=="object")return [];
 return (Object.keys(NAMES) as SecondPersonRule[]).flatMap(rule=>{
  const q=((data as Record<string,unknown>)[rule] as {request?:Record<string,unknown>|null}|undefined)?.request;
  return q&&typeof q.requestId==="string"?[{rule,id:q.requestId,reason:String(q.reason??""),by:String(q.requestedBy??""),at:String(q.requestedAt??""),name:NAMES[rule]}]:[];
 });
}
