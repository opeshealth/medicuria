/** The specialties kept apart (confidential, V113): the wish that waits for another person, and the names of the list. Empty: none is kept apart. */
import {WORDS,serviceKey} from "../service-names.ts";
export type ConfidentialWish=Readonly<{now:string;codes:string;reason:string;by:string;at:string;mine:boolean;version:number}>;
type Said={value?:unknown;version?:unknown;waiting?:Record<string,unknown>|null};
export function confidentialWish(config:unknown):ConfidentialWish|null{
 const said=(config as {confidential?:Said}|null|undefined)?.confidential,w=said?.waiting;
 if(!w||typeof said?.value!=="string"||typeof w.codes!=="string"||typeof said.version!=="number")return null;
 return {now:said.value,codes:w.codes,reason:String(w.reason??""),by:String(w.askedBy??""),at:String(w.askedAt??""),mine:w.askedByMe===true,version:said.version};
}
/** The wish to let one person switch on a specialty programme again (V114). Another person sends yes; no refuses it. */
export type OnePersonWish=Readonly<{reason:string;by:string;at:string;mine:boolean;version:number}>;
export function onePersonWish(config:unknown):OnePersonWish|null{
 const said=(config as {onePerson?:Said}|null|undefined)?.onePerson,w=said?.waiting;
 if(!w||typeof said?.version!=="number")return null;
 return {reason:String(w.reason??""),by:String(w.askedBy??""),at:String(w.askedAt??""),mine:w.askedByMe===true,version:said.version};
}
/** Specialties the general list of service names does not know. */
const MORE:Record<string,[string,string]>={OBGYN:["Obstetrics and gynaecology","Gynécologie-obstétrique"],PEDIATRICS_NEONATOLOGY:["Paediatrics and newborn care","Pédiatrie et néonatologie"],
 ENDOCRINOLOGY_CHRONIC:["Endocrinology and chronic disease","Endocrinologie et maladies chroniques"],ONCOLOGY:["Oncology","Oncologie"]};
export const specialtyNames=(codes:string,lang:"en"|"fr")=>codes?codes.split(",").map(c=>(MORE[c]??WORDS[serviceKey(c)])?.[lang==="fr"?1:0]??c).join(", "):lang==="fr"?"Aucune":"None";
