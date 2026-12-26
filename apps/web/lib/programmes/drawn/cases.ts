/**
 * The "Case" of a programme form is chosen, never typed (owner, 24 Dec): from the case whose page the person comes from, or from the list of cases, by the
 * patient's name. The line keeps the reference the case already has. Pure, so it is tested without a browser.
 */
import type {Item} from "./connectors.ts";
import type {Field} from "./spec.generated.ts";

export type CaseChoice={id:string;value:string;patient:string;what:string;at:string;state:string};
/** The drawn fields that name a case. */
export const isCaseField=(f:Pick<Field,"en">)=>f.en==="Case"||f.en==="Case or event";
/** The registers whose rows may be chosen on each page; an investigation may also start from a community event. */
const FROM:Record<string,string[]>={classify:["mcase"],plan:["mcase"],severe:["mcase"],outcome:["mcase"],
 contacts:["notify"],outcomes:["notify"],caselist:["notify"],investig:["notify","community"]};
export const caseSources=(screen:string):string[]=>FROM[screen]??[];
/** The forms that usually follow a case, offered on the case itself with that case already chosen. */
const AFTER:Record<string,string[]>={mcase:["mtest","plan","severe","outcome"],classify:["plan","severe","outcome"],
 notify:["investig","contacts","outcomes"],caselist:["investig","contacts","outcomes"]};
export const formsAfter=(screen:string):string[]=>AFTER[screen]??[];

const str=(v:unknown)=>typeof v==="string"?v:"";
/** One row as a choice. A row without any reference cannot be named on a line and is left out. */
export function caseChoice(from:string,i:Item):CaseChoice|null{
 const value=str(i.raw.episodeRef)||i.ref;
 if(!value)return null;
 const event=from==="community";
 return {id:i.id,value,patient:event?"":i.patientRef??str(i.raw.patientRef),what:event?[i.v.f0,i.v.f1].filter(Boolean).join(" - "):from==="notify"?str(i.raw.conditionCode)||(i.v.f0??""):"",
  at:i.at??"",state:str(i.raw.classification)};
}
/** Newest first, each case once. */
export function caseChoices(lists:{from:string;items:Item[]}[]):CaseChoice[]{
 const seen=new Set<string>();
 return lists.flatMap(l=>l.items.map(i=>caseChoice(l.from,i))).filter((c):c is CaseChoice=>!!c&&!seen.has(c.id)&&!!seen.add(c.id)).sort((a,b)=>b.at.localeCompare(a.at));
}
/** A case in words, for a line that keeps only its reference: whose it is and since when. Nothing when the case is not in the list that was read. */
export function caseWords(list:CaseChoice[],reference:string|undefined,nameOf:(patient:string)=>string,dayOf:(at:string)=>string):string|null{
 const c=reference?list.find(x=>x.id===reference||x.value===reference):undefined;
 return c?[c.patient?nameOf(c.patient):"",c.what,c.at?dayOf(c.at):""].filter(Boolean).join(" · ")||null:null;
}
/** The case to start with: the one the person comes from (by its number, its reference or its patient), or the only one there is. */
export function firstCase(list:CaseChoice[],asked:string):CaseChoice|null{
 if(!asked)return list.length===1?list[0]:null;
 const same=list.find(c=>c.id===asked||c.value===asked);
 if(same)return same;
 const his=list.filter(c=>c.patient===asked);
 return his.length===1?his[0]:null;
}
/** What the chosen case also answers on the same form. The case list repeats the disease and the classification of the case. */
export const caseFills=(screen:string,c:CaseChoice):Record<string,string>=>screen==="caselist"?Object.fromEntries([["f0",c.what],["f2",c.state]].filter(([,v])=>v)):{};
