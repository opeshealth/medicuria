/**
 * The hospital's own words beside a standard list (clinical-core setting ArrivalOption, V1621): each a code with its English and French label.
 * The administrator adds them on the settings page; the clinical service refuses a code that is on neither list.
 */
export type HospitalWord={code:string;en:string;fr:string};
export type HospitalList="observationAnswers"|"scanReasons"|"newbornCare"|"queueRemoveReasons";
/** The words of one list in an answer of the settings; anything else there is left out. */
export function hospitalWords(settings:unknown,list:HospitalList):HospitalWord[]{
 const value=settings&&typeof settings==="object"?(settings as Record<string,unknown>)[list]:undefined;
 return Array.isArray(value)?value.filter((w):w is HospitalWord=>!!w&&typeof w==="object"&&typeof w.code==="string"&&/^[A-Z][A-Z0-9_]{2,39}$/.test(w.code)&&typeof w.en==="string"&&typeof w.fr==="string"):[];
}
/** The label of an own word in the reader's language; undefined for a code that is not on the list any more. */
export const hospitalLabel=(words:readonly HospitalWord[],code:string|null|undefined,fr:boolean):string|undefined=>{const w=words.find(x=>x.code===code);return w&&(fr?w.fr:w.en);};
