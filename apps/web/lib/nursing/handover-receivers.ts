/**
 * Who a handover is given to. The staff list holds everybody with an account, and a handover sent to a person who may not accept it leaves the
 * patients waiting. So the nurses of the sender's own department come first, then the other nurses, then the rest. Nobody is left out: a job title
 * is free text of the hospital, and a nurse with an unusual title must still be found. The sender is never offered (the service refuses that).
 */
export type Receiver={userRef:string|null;displayName:string;role:string;department:string};
export type ReceiverGroups<E>={ward:E[];nurses:E[];others:E[]};
const plain=(s:unknown)=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** A nursing title, in English or French, with the usual Cameroonian short forms (IDE, ISE, IB). A nursing aide does not take patients over. */
export function isNurseTitle(title:unknown):boolean{
 const t=plain(title);
 if(/\baide|\bassistant|\baid\b/.test(t))return false;
 return /nurse|midwi|infirmi|sage[- ]?femme|maieutic|matron|ward manager|\b(ide|ise|ib)\b/.test(t);
}
export function handoverReceivers<E extends Receiver>(entries:readonly E[],me:string|null):ReceiverGroups<E>{
 const own=me?.toLowerCase()??null,mine=own?plain(entries.find(e=>e.userRef?.toLowerCase()===own)?.department).trim():"";
 const out:ReceiverGroups<E>={ward:[],nurses:[],others:[]};
 for(const e of entries){
  if(!e.userRef||e.userRef.toLowerCase()===own)continue;
  (!isNurseTitle(e.role)?out.others:mine&&plain(e.department).trim()===mine?out.ward:out.nurses).push(e);
 }
 return out;
}
