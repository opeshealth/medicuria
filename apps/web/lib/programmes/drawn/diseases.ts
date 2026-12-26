/**
 * "Make a case" and "Review and notify" open a case of an approved disease. The person chooses the disease by its name; the service gets its code. The one
 * approved disease, or the one the line itself names, is already chosen. Pure, so it is tested without a browser.
 */
import type {Item} from "./connectors.ts";
import type {Field} from "./spec.generated.ts";

export type Disease={code?:unknown;status?:unknown;labelEn?:unknown;labelFr?:unknown;programmes?:unknown};
/** field: the question, null when no disease can be chosen. codes: the code of each choice. first: the choice already made. */
export type DiseaseAsk={field:Field|null;codes:Record<string,string>;first:string;why?:string};
const str=(v:unknown)=>typeof v==="string"?v.replace(/\|/g,"/"):"";

export function diseaseField(all:Disease[],screen:string,item:Item):DiseaseAsk{
 // The laboratory review holds malaria results: only the diseases of that programme are offered there.
 const list=all.filter(d=>d.status==="ACTIVE"&&str(d.code)&&(screen!=="labreview"||(Array.isArray(d.programmes)&&d.programmes.includes("MAL"))));
 const codes:Record<string,string>={};
 for(const d of list){const label=(str(d.labelEn)||str(d.code))+"|"+(str(d.labelFr)||str(d.labelEn)||str(d.code));codes[codes[label]?label.replace("|"," ("+str(d.code)+")|"):label]=str(d.code);}
 const opts=Object.keys(codes).sort(),said=(item.v.f1??"").trim().toLowerCase();
 const named=screen==="signals"&&said?opts.filter(o=>o.toLowerCase().split("|").includes(said)):[];
 return {field:opts.length?{k:"condition",en:"Disease",fr:"Maladie",type:"select",opts,req:true}:null,codes,first:opts.length===1?opts[0]:named.length===1?named[0]:""};
}
