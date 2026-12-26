// How one registered setting is drawn on the settings page: a switch, a list, a number, a line of text, or its own form. Pure, so it is tested without a browser.
import type {Field,Setting} from "./facility-settings";
type Locale="en"|"fr";
export type Option={value:string;label:string};
export type Control={kind:"switch"|"select"|"number"|"text"|"form";options:Option[]};

/** "Discounts need approval (1 = yes, 0 = no: the cashier decides)" → the name alone, and the words of each number. */
export function nameAndWords(label:string):{name:string;words:Record<string,string>}{
 const words:Record<string,string>={};
 const name=label.replace(/\s*\(([^()]*)\)/g,(whole,inner:string)=>{
  // Each "n = words", "n : words" or "n words" up to the next one. A bracket without two of them is ordinary text.
  const parts=[...inner.matchAll(/(?:^|[,;]\s*)(\d)(?:\s*[=:]\s*|\s+)(.*?)(?=[,;]\s*\d(?:\s*[=:]|\s)|$)/g)];
  if(parts.length<2||Object.keys(words).length)return whole;
  for(const [,n,text] of parts)words[n]=text.trim();
  return "";
 }).replace(/\s{2,}/g," ").trim();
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

const WHY=["reason","reasonCode"];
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
export function fieldControl(f:Field,words:Record<string,string>,optionWord:(f:Field,code:string)=>string):Control{
 if(f.type==="boolean"||f.type==="flag")return {kind:"switch",options:[]};
 if(f.type==="select")return {kind:"select",options:(f.options??[]).map(o=>({value:o,label:optionWord(f,o)}))};
 if(f.type==="integer")return numberControl(f.min,f.max,words);
 if(f.type==="number")return {kind:"number",options:[]};
 return {kind:f.type==="text"?"text":"form",options:[]};
}
/** The unit a label names as such, "(minutes)", ", in seconds" or "Days after which …", so that it stands beside the number. A unit met elsewhere
 * ("searches in a minute") is not the unit of the value and gives nothing. */
const UNITS:[string,string,string][]=[["minutes?","min","min"],["hours?|heures?","hours","heures"],["days?|jours?","days","jours"],["seconds?|secondes?","seconds","secondes"],
 ["months?|mois","months","mois"],["weeks?|semaines?","weeks","semaines"],["%|percent|per cent|pour cent|pourcentage","%","%"]];
export function unitOf(label:string,locale:Locale):string{
 const hits=UNITS.filter(([w])=>new RegExp("\\((?:in |en )?(?:"+w+")\\)|, (?:in|en) (?:"+w+")$|^(?:"+w+")\\s","i").test(label));
 return hits.length===1?hits[0][locale==="fr"?2:1]:"";
}
/** The help of a switch speaks of on and off, not of the 1 and 0 the service stores. */
export function switchHelp(help:string,on:string,off:string):string{
 return help.replace(/(^|[.;,)]\s+|\s)([01]) ?[:=] ?/g,(_,before:string,n:string)=>before+(n==="1"?on:off)+": ");
}
/** A file size is stored in bytes and read in megabytes: "5 MB". Empty for anything else. */
export function sizeWords(label:string,value:string,locale:Locale):string{
 if(!/\b(bytes|octets)\b/i.test(label)||!/^\d+$/.test(value))return "";
 const n=Number(value),mb=n>=1048576,size=Math.round(n/(mb?1048576:1024)*10)/10;
 return String(size).replace(".",locale==="fr"?",":".")+(mb?locale==="fr"?" Mo":" MB":locale==="fr"?" Ko":" KB");
}
/** Is the value in force something else than the standard one? null when it cannot be said (not read, a list, a secret). */
export function differs(s:Setting,value:unknown):boolean|null{
 const base=s.default;
 if(value===undefined||value===null||base===undefined||base===null||s.type==="secret"||typeof value==="object"||typeof base==="object")return null;
 const plain=(v:unknown)=>v===true?"1":v===false?"0":String(v);
 return plain(value)!==plain(base);
}
/** The card a setting stands in, inside its area: rules that are on or off, values, longer lists and forms, and what is kept on another page or by the server. */
export type Place="switches"|"values"|"lists"|"elsewhere";
export const PLACES:Place[]=["switches","values","lists","elsewhere"];
export function placeOf(s:Setting):Place{
 const {words}=nameAndWords(s.labelEn),own=ownField(s);
 const kind=s.web.module?/^integer$/i.test(s.type)?numberControl(s.min,s.max,words).kind:/^(choice|text)$/i.test(s.type)?"text":"form":!s.web.write?null:own?fieldControl(own,words,(_,o)=>o).kind:"form";
 return kind===null?"elsewhere":kind==="switch"?"switches":kind==="form"?"lists":"values";
}
