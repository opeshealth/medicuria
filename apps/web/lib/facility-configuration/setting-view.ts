// How one registered setting is drawn on the settings page: a switch, a list, a number, a line of text, or its own form. Pure, so it is tested without a browser.
import type {Field,Setting} from "./facility-settings";
import type {Look,Shape,Ticks} from "./setting-rows";
import {FORM_KEYS} from "./setting-forms.ts";
type Locale="en"|"fr";
export type Option={value:string;label:string};
/** rows: a list edited row by row. checks: known answers to tick. Both keep the text the form sent before (setting-rows.ts). */
export type Control={kind:"switch"|"select"|"number"|"text"|"form"|"rows"|"checks";options:Option[];rows?:{shape:Shape;join:string;columns?:[en?:string[],fr?:string[]];from?:Look["columnsFrom"]};ticks?:Ticks};
/** The control of a list, from what the register says about it (rows or tick), or null when it says nothing. `how`: the text the list is held in. */
export function listControl(look:Look,how:Ticks["how"],word:(code:string)=>string):Control|null{
 if(look.tick)return {kind:"checks",options:[],ticks:{how,options:look.tick.map(value=>({value,label:word(value)})),names:look.optionLabels,open:look.tickOpen,alone:look.tickAlone}};
 return look.rows?{kind:"rows",options:[],rows:{shape:look.rows,join:how==="text"?",":", ",columns:[look.columnsEn,look.columnsFr],from:look.columnsFrom}}:null;
}
/** A choice between OFF and ON is a switch. */
export const onOff=(f:Field)=>f.type==="select"&&f.options?.length===2&&f.options.includes("ON")&&f.options.includes("OFF");

/** "Discounts need approval (1 = yes, 0 = no: the cashier decides)" → the name alone, and the words of each number. */
export function nameAndWords(label:string):{name:string;words:Record<string,string>}{
 const words:Record<string,string>={};
 const name=label.replace(/\s*\(([^()]*)\)/g,(whole,inner:string)=>{
  // Each "n = words", "n : words" or "n words" up to the next one. A bracket without two of them is ordinary text.
  const parts=[...inner.matchAll(/(?:^|[,;]\s*)(\d)(?:\s*[=:]\s*|\s+)(.*?)(?=[,;]\s*\d(?:\s*[=:]|\s)|$)/g)];
  if(parts.length<2||Object.keys(words).length)return whole;
  for(const [,n,text] of parts)words[n]=text.trim();
  return "";
 // A file size is shown and typed in megabytes (megabytes, bytesOf), so its name does not say bytes.
 }).replace(/,\s*(?:in bytes|en octets)\b,?/i,"").replace(/\s{2,}/g," ").trim();
 return {name,words};
}
const upper=(v:string)=>v.charAt(0).toUpperCase()+v.slice(1);
/** A whole number that can only be 0 or 1 is a yes or no, unless its label gives the two numbers other names (1 = Monday). */
export function numberControl(min:number|undefined,max:number|undefined,words:Record<string,string>):Control{
 const named=Object.keys(words);
 if(min===0&&max===1&&(!named.length||/^(yes|oui|on|shown|affich|activ)/i.test(words["1"]??"")))return {kind:"switch",options:[]};
 if(min!==undefined&&max!==undefined&&max-min<10&&named.length===max-min+1)
  return {kind:"select",options:named.sort().map(n=>({value:n,label:upper(words[n])}))};
 return {kind:"number",options:[]};
}
/** What switching off means, when the label says it: "0 = no: the cashier decides" → "The cashier decides". */
export function offMeans(words:Record<string,string>):string{
 const rest=/^(?:no|non|off)\s*[:,]\s*(.+)$/i.exec(words["0"]??"");
 return rest?upper(rest[1]):"";
}

const WHY=["reason","reasonCode","basisRef"];
/** The one field of a change form that carries this setting's own value, or null when the form asks for more than the page can show in one control. */
export function ownField(s:Setting):Field|null{
 const write=s.web.write,at=s.web.valuePath;
 if(!write||!at)return null;
 const fields=write.fields.filter(f=>!WHY.includes(f.name));
 if(fields.length===1)return fields[0];
 const last=at.split(".").pop();
 return fields.find(f=>f.currentPath===at||(!f.currentPath&&(f.name===at||f.name===last)))??null;
}
/** The field in which the reason is given: a sentence, or one of a short list. */
export const whyField=(s:Setting):Field|null=>s.web.write?.fields.find(f=>WHY.includes(f.name))??null;
export function fieldControl(f:Field&Look,words:Record<string,string>,optionWord:(f:Field,code:string)=>string):Control{
 const list=listControl(f,f.type==="lines"||f.type==="codes"||f.type==="list"?f.type:"text",o=>optionWord(f,o));
 if(list)return list;
 // A list the register says nothing more about still opens as rows.
 if(f.type==="lines"||f.type==="codes"||f.type==="list")return {kind:"rows",options:[],rows:{shape:f.type,join:", "}};
 if(f.type==="boolean"||f.type==="flag"||onOff(f))return {kind:"switch",options:[]};
 // The choices come from another service (row-choices.tsx).
 if(f.choicesFrom)return {kind:"select",options:[]};
 if(f.type==="select")return {kind:"select",options:(f.options??[]).map(o=>({value:o,label:optionWord(f,o)}))};
 if(f.type==="integer")return numberControl(f.min,f.max,words);
 if(f.type==="number")return {kind:"number",options:[]};
 return {kind:f.type==="text"?"text":"form",options:[]};
}
/** The unit a label names as such, "(minutes)", ", in seconds" or "Days after which …", so that it stands beside the number. A unit met elsewhere
 * ("searches in a minute") is not the unit of the value and gives nothing. */
const UNITS:[string,string,string][]=[["minutes?","min","min"],["hours?|heures?","hours","heures"],["days?|jours?","days","jours"],["seconds?|secondes?","seconds","secondes"],
 ["months?|mois","months","mois"],["weeks?|semaines?","weeks","semaines"],["%|percent|per cent|pour cent|pourcentage","%","%"],
 ["milliseconds?|millisecondes?|ms","ms","ms"],["years?|ans|années?","years","ans"],["KB|Ko","KB","Ko"],["mL","mL","mL"],["mmHg","mmHg","mmHg"],["g/L","g/L","g/L"],["°C","°C","°C"],["/min","/min","/min"],
 ["beats per minute|battements par minute","/min","/min"],["messages per minute|messages par minute","messages/min","messages/min"],["items|éléments","items","éléments"]];
export function unitOf(label:string,locale:Locale):string{
 const hits=UNITS.filter(([w])=>new RegExp("\\((?:in |en )?(?:"+w+")\\)|, (?:in|en) (?:"+w+")(?:$|,)|^(?:"+w+")\\s","i").test(label));
 return hits.length===1?hits[0][locale==="fr"?2:1]:"";
}
/** The help of a switch speaks of on and off, not of the 1 and 0 the service stores. */
export function switchHelp(help:string,on:string,off:string):string{
 return help.replace(/(^|[.;,)]\s+|\s)([01]) ?[:=] ?/g,(_,before:string,n:string)=>before+(n==="1"?on:off)+": ");
}
/** The unit beside the number: the one the register gives, else the one the label names. */
export const unitFor=(s:Setting&Look,label:string,locale:Locale):string=>(locale==="fr"?s.unitFr:s.unitEn)??unitOf(label,locale);
const two=(n:number)=>String(n).padStart(2,"0");
/** A number stored in a unit nobody counts in, as people read it: bytes ("5 MB"), minutes after midnight and an hour of the day ("07:30"), tenths of a
 * degree ("38.0 °C"), hundredths of a percent ("4.2 %"). Empty for anything else. */
export function sizeWords(label:string,value:string,locale:Locale):string{
 if(!/^\d+$/.test(value))return "";
 const point=(v:string)=>locale==="fr"?v.replace(".",","):v;
 if(/minutes after midnight|minutes après minuit/i.test(label))return Number(value)<1440?two(Math.floor(Number(value)/60))+":"+two(Number(value)%60):"";
 if(/^(from|until) this hour|^(à partir de|jusqu.à) cette heure/i.test(label))return Number(value)<24?two(Number(value))+":00":"";
 if(/tenths of (a degree|°C)|dixièmes de (degré|°C)/i.test(label))return point((Number(value)/10).toFixed(1))+" °C";
 if(/hundredths of a percent|centièmes de pour cent/i.test(label))return point(String(Number(value)/100))+" %";
 if(!/\b(bytes|octets)\b/i.test(label))return "";
 const n=Number(value),mb=n>=1048576,size=Math.round(n/(mb?1048576:1024)*10)/10;
 return String(size).replace(".",locale==="fr"?",":".")+(mb?locale==="fr"?" Mo":" MB":locale==="fr"?" Ko":" KB");
}
/** A size a service keeps in bytes, told by the name of the setting. */
export const inBytes=(label:string)=>/\b(bytes|octets)\b/i.test(label);
const MB=1048576;
/** Bytes as the number of megabytes a person types, "5" or "1.5"; anything that is not a whole number of bytes is left as it is. */
export function megabytes(bytes:string,locale:Locale):string{
 if(!/^\d+$/.test(bytes))return bytes;
 const n=String(Math.round(Number(bytes)/MB*1000)/1000);
 return locale==="fr"?n.replace(".",","):n;
}
/** Typed megabytes, with a point or a comma, as the whole bytes the service keeps; "" when it is not a number. */
export function bytesOf(typed:string):string{
 const v=typed.trim().replace(",",".");
 return /^\d{1,7}(\.\d+)?$/.test(v)?String(Math.round(Number(v)*MB)):"";
}
/** Is the value in force something else than the standard one? null when it cannot be said (not read, a list, a secret). */
export function differs(s:Setting,value:unknown):boolean|null{
 const base=s.default;
 if(value===undefined||value===null||base===undefined||base===null||s.type==="secret"||typeof value==="object"||typeof base==="object")return null;
 const plain=(v:unknown)=>v===true||v==="ON"?"1":v===false||v==="OFF"?"0":String(v);
 return plain(value)!==plain(base);
}
/** The card a setting stands in, inside its area: rules that are on or off, values, longer lists and forms, and what is kept on another page or by the server. */
export type Place="switches"|"values"|"lists"|"elsewhere";
export const PLACES:Place[]=["switches","values","lists","elsewhere"];
export function placeOf(s:Setting&Look):Place{
 const {words}=nameAndWords(s.labelEn),own=ownField(s);
 const kind=s.web.module?/^integer$/i.test(s.type)?numberControl(s.min,s.max,words).kind:s.tick||s.rows?"form":/^(choice|text)$/i.test(s.type)?"text":"form":!s.web.write?null:own?fieldControl(own,words,(_,o)=>o).kind:"form";
 return kind===null?FORM_KEYS.has(s.key)?"lists":"elsewhere":kind==="switch"?"switches":["form","rows","checks"].includes(kind)?"lists":"values";
}
