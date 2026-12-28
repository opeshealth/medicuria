/**
 * Who a handover is given to. The staff list holds everybody with an account, and a handover sent to a person who may not accept it leaves the
 * patients waiting. So only nursing staff are offered: the nurses of the sender's own department first, then the other nursing staff. Doctors,
 * cashiers and guards are not in the list. A job title is free text of the hospital: when no title of the directory names a nursing job at all,
 * everybody is offered under "Other staff", so a handover stays possible. The sender is never offered (the service refuses that).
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
/** A job of the nursing staff: nurse, midwife, matron, ward manager, and the assistant, auxiliary or aide nurse (aide-soignant). */
export function isNursingJob(title:unknown):boolean{
 return isNurseTitle(title)||/nurs|infirmi|aide[- ]?soignant/.test(plain(title));
}
/** The people a nursing task or a handover may be given to. No nursing job in the whole directory: the titles cannot tell, and everybody stays. */
export function nursingStaff<E extends {role:string}>(entries:readonly E[]):E[]{
 const nursing=entries.filter(e=>isNursingJob(e.role));
 return nursing.length?nursing:[...entries];
}
export function handoverReceivers<E extends Receiver>(entries:readonly E[],me:string|null):ReceiverGroups<E>{
 const own=me?.toLowerCase()??null,mine=own?plain(entries.find(e=>e.userRef?.toLowerCase()===own)?.department).trim():"";
 const out:ReceiverGroups<E>={ward:[],nurses:[],others:[]};
 const titled=entries.some(e=>isNursingJob(e.role));
 for(const e of entries){
  if(!e.userRef||e.userRef.toLowerCase()===own)continue;
  if(!isNursingJob(e.role)){if(!titled)out.others.push(e);continue;}
  (mine&&plain(e.department).trim()===mine?out.ward:out.nurses).push(e);
 }
 return out;
}
