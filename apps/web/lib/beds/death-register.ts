/** The words of the deaths register: the printed list, the medical certificate of one signed death, and the body of its civil registration. Pure. */
import {showLongDate} from "../facility-format.ts";
import {identityAge} from "../consultation/queue-row-words.mjs";

type Lang="en"|"fr";
export type Civil={revision:number;declaredOn:string|null;actNumber:string|null;registryOffice:string|null;codeDirect:string|null;codeDueTo:string|null;codeUnderlying:string|null};
export type RegisteredDeath={confirmationId:string;patientId:string;encounterId:string;confirmedBy:string;confirmedAt:string;causeDirect:string;causeDueTo:string|null;causeUnderlying:string|null;manner:string;
 /** The records office took this death back. */corrected:boolean;civil:Civil|null};
type Person={name:string|null;age:number|null;ageMonths?:number|null;ageEstimated?:boolean;sex?:string|null;dob?:string|null}|undefined;
type Time=(at:string)=>string;
const MANNER:Record<string,[string,string]>={NATURAL:["Natural","Naturelle"],ACCIDENT:["Accident","Accident"],VIOLENCE:["Violence","Violence"],UNKNOWN:["Unknown","Inconnue"]};
export const registerTable=(items:readonly RegisteredDeath[],name:(id:string)=>string,civil:(d:RegisteredDeath)=>string,time:Time,columns:string[])=>
 ({columns,rows:items.map(d=>[time(d.confirmedAt),name(d.patientId),d.causeDirect,civil(d)])});
/** Only what the doctor signed and what was registered: a part nobody wrote is left empty and the paper says so. */
export function certificateSections(d:RegisteredDeath,who:Person,doctor:string|null,time:Time,lang:Lang):{heading:string;rows:[string,string|null][]}[]{
 const tr=(en:string,fr:string)=>lang==="fr"?fr:en,code=(cause:string|null,c:string|null|undefined)=>cause?cause+(c?" ("+c+")":""):c??null;
 const sex=/^m/i.test(who?.sex??"")?tr("Male","Masculin"):/^f/i.test(who?.sex??"")?tr("Female","Féminin"):null;
 return [
  {heading:tr("The person who died","La personne décédée"),rows:[[tr("Name","Nom"),who?.name??null],[tr("Sex","Sexe"),sex],[tr("Date of birth","Date de naissance"),who?.dob?showLongDate(who.dob,lang,"UTC"):null],
   [tr("Age","Âge"),identityAge(who,lang)||null]]},
  {heading:tr("The death","Le décès"),rows:[[tr("Confirmed on","Constaté le"),time(d.confirmedAt)],[tr("Direct cause","Cause directe"),code(d.causeDirect,d.civil?.codeDirect)],[tr("Due to","Due à"),code(d.causeDueTo,d.civil?.codeDueTo)],
   [tr("Underlying cause","Cause initiale"),code(d.causeUnderlying,d.civil?.codeUnderlying)],[tr("Manner","Circonstance"),MANNER[d.manner]?.[lang==="fr"?1:0]??null]]},
  {heading:tr("Civil registry","État civil"),rows:[[tr("Declared on","Déclaré le"),d.civil?.declaredOn??null],[tr("Number of the act","Numéro de l’acte"),d.civil?.actNumber??null],[tr("Office","Centre"),d.civil?.registryOffice??null]]},
  {heading:tr("The doctor","Le médecin"),rows:[[tr("Confirmed by","Constaté par"),doctor],[tr("Signature and stamp","Signature et cachet"),null]]}];
}
export function civilBody(f:Record<"declaredOn"|"actNumber"|"registryOffice"|"codeDirect"|"codeDueTo"|"codeUnderlying",string>,expectedRevision:number):
 {ok:true;body:Record<string,unknown>}|{ok:false;why:"empty"|"actDay"|"code"}{
 const codes=[f.codeDirect,f.codeDueTo,f.codeUnderlying].map(c=>c.trim().toUpperCase());
 const [codeDirect,codeDueTo,codeUnderlying]=codes;
 const given=Object.fromEntries(Object.entries({declaredOn:f.declaredOn.trim(),actNumber:f.actNumber.trim(),registryOffice:f.registryOffice.trim(),codeDirect,codeDueTo,codeUnderlying}).filter(([,v])=>v));
 if(!Object.keys(given).length)return {ok:false,why:"empty"};
 if(given.actNumber&&!given.declaredOn)return {ok:false,why:"actDay"};
 if(codes.some(c=>c&&!/^[A-Z0-9][A-Z0-9.]{1,11}$/.test(c)))return {ok:false,why:"code"};
 return {ok:true,body:{expectedRevision,...given}};
}
