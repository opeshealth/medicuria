/** Pure helpers of the drawn health-programme registers: text in two languages, showing a value, checking a form, searching and exporting a list. */
import type {Field,Screen,Step} from "./spec.generated.ts";

export type Lang="en"|"fr";
/** "English|French" is shown in the chosen language; a text without a bar is the same in both. */
export const L2=(v:unknown,lang:Lang)=>{const s=String(v??"");return s.includes("|")?s.split("|")[lang==="en"?0:1]??s:s;};
export const pick=(pair:readonly [string,string]|readonly string[],lang:Lang)=>lang==="en"?pair[0]:pair[1]??pair[0];
export const fieldLabel=(f:Field,lang:Lang)=>lang==="en"?f.en:f.fr;
export const stepLabel=(s:Step,lang:Lang)=>lang==="en"?s.en:s.fr;

export const dayText=(x:string)=>/^\d{4}-\d\d-\d\d/.test(x)?x.slice(8,10)+"/"+x.slice(5,7)+"/"+x.slice(0,4):x;
export function showValue(f:Field,v:string|undefined,lang:Lang,words:{yes:string;no:string}){
 if(v===undefined||v===null||v==="")return "—";
 if(f.type==="date")return dayText(v);
 if(f.type==="check")return v==="true"||v==="on"?words.yes:words.no;
 return L2(v,lang);
}
export const optionLabel=(o:string,lang:Lang)=>L2(o,lang);
/** The value stored for a select is the option's English side, so the same record reads in either language. */
export const optionValue=(o:string)=>o;

export type FormWords={fill:string;zero:string;tick:string;date:string};
/** The checks the drawing makes before a form is accepted: required fields, a number of zero or more, a real date, the confirmation ticked. */
export function checkForm(fields:Field[],vals:Record<string,string>,lang:Lang,words:FormWords,opts:{confirm?:boolean;reason?:boolean}={}):string|null{
 for(const f of fields){
  const v=(vals[f.k]??"").trim();
  if(f.req&&f.type!=="check"&&!v)return words.fill+fieldLabel(f,lang);
  if(v&&f.type==="number"&&!(Number.isFinite(Number(v))&&Number(v)>=0))return words.zero;
  if(v&&f.type==="date"&&!/^\d{4}-\d\d-\d\d$/.test(v))return words.date;
 }
 if(opts.reason&&!(vals.why??"").trim())return words.fill+(lang==="fr"?"Motif ou note":"Reason or note");
 if(opts.confirm&&vals.ok!=="true")return words.tick;
 return null;
}

export const searchText=(ref:string,v:Record<string,string>,lang:Lang)=>(ref+" "+Object.values(v).map(x=>L2(x,lang)).join(" ")).toLowerCase();

/** A list as a spreadsheet file. A cell that could run as a formula is quoted as text. */
export function csvOf(rows:(string|number|null|undefined)[][]):string{
 const cell=(x:string|number|null|undefined)=>{let v=String(x??"").replace(/<[^>]+>/g," ").trim();if(/^[=+\-@]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';};
 return "\uFEFF"+rows.map(r=>r.map(cell).join(";")).join("\r\n");
}

/** The first drawn column is the title of a record. */
export const titleField=(s:Screen)=>s.f[0];
/** A step may be taken from the state the record is in (`from`), by the person's role (`by`), if the service has that step. */
export const stepsFor=(s:Screen,st:string,role:string)=>s.acts.filter(a=>a.from.includes(st)&&(!a.by||a.by.includes(role)));
export const canCreate=(s:Screen,role:string)=>!!s.create&&s.create[2].split(" ").includes(role);
export const stateCounts=(rows:{st:string}[])=>{const m=new Map<string,number>();rows.forEach(r=>m.set(r.st,(m.get(r.st)??0)+1));return m;};
