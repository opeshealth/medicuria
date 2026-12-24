/** Choices a form reads from the hospital's own lists (a person, a procedure, a place), written as the drawn choices are: "English|French". */
import {optionCode} from "../model.ts";

/** Words of a choice without the two marks that part choices and languages. */
const words=(v:string)=>v.replace(/[;|]+/g," ").trim();

export type Choices={opts:string;idOf:(value:unknown)=>string};
/** Two people with the same name stay two choices: the second carries what tells them apart, or a number. */
export function choices(items:readonly {id:string;en:string;fr?:string;also?:string}[]):Choices{
 const ids=new Map<string,string>(),opts:string[]=[];
 for(const x of items){
  let en=words(x.en)||words(x.also??""),fr=words(x.fr??x.en)||en;
  if(ids.has(en)&&x.also){en+=" · "+words(x.also);fr+=" · "+words(x.also);}
  for(let n=2;ids.has(en);n++){const plain=words(x.en)+" ("+n+")";if(!ids.has(plain)){en=plain;fr=words(x.fr??x.en)+" ("+n+")";}}
  ids.set(en,x.id);opts.push(en+"|"+fr);
 }
 return {opts:opts.join(";"),idOf:v=>ids.get(optionCode(String(v??"")))??""};
}
