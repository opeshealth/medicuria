import {recordNumber} from "./patient-search.ts";
/** What tells two patients of the same name apart: the record number, and the birth date or the age when recorded. */
export type SameName={number:string;dob:string|null;age:number|null;/** The age is the estimate of the registration: nobody knows the birth date. */ageEstimated?:boolean};
type Named={name?:string|null;dob?:string|null;age?:number|null;ageEstimated?:boolean}|undefined;
/** The same name written with other capitals, accents or word order (family name first or last) is the same name. */
const nameKey=(name:string)=>name.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(" ");
/**
 * HAZ-24: the patients of one list who share their name with ANOTHER patient of that list, by patient id. Give the whole list, not the filtered or
 * paged part, so the warning does not go away when the other person is out of view. One patient listed twice is not two patients.
 */
export function sameNames(ids:readonly (string|null|undefined)[],who:(id:string)=>Named):Map<string,SameName>{
 const byName=new Map<string,Map<string,{id:string;named:Named}>>();
 for(const id of new Set(ids)){
  if(!id)continue;
  const named=who(id),key=named?.name?nameKey(named.name):"";
  if(!key)continue;
  if(!byName.has(key))byName.set(key,new Map());
  byName.get(key)!.set(id.toLowerCase(),{id,named});
 }
 const same=new Map<string,SameName>();
 for(const people of byName.values())if(people.size>1)
  for(const {id,named} of people.values())same.set(id,{number:recordNumber(id),dob:named?.dob??null,age:named?.age??null,...(named?.ageEstimated===true?{ageEstimated:true}:{})});
 return same;
}
