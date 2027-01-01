// M29-S01 facility settings area: types, EN/FR text and pure helpers (unit-tested without a browser).
type Locale="en"|"fr";
import type {ChoicesFrom} from "./setting-choices.ts";
export type Field={name:string;labelEn:string;labelFr:string;type:"text"|"integer"|"number"|"boolean"|"select"|"json"|"list"|"codes"|"lines"|"flag";required?:boolean;min?:number;max?:number;options?:string[];/** Words of a stored code: [English, French]. */optionLabels?:Record<string,[string,string]>;
 /** Dotted path of the present value in the setting's read answer, when it is not the field's own name. */
 currentPath?:string;
 /** json: the value is a list. asText: the service takes every value as text. sendEmpty: an emptied field is sent, so the value is cleared. */
 array?:boolean;asText?:boolean;sendEmpty?:boolean;
 /** The choices are kept by another service: where they are read. */
 choicesFrom?:ChoicesFrom;
 /** text: small letters become capitals as they are typed; the signs the service takes (a pattern of the whole value), and that rule in words. */
 upper?:boolean;shape?:string;shapeEn?:string;shapeFr?:string;
 /** An automatic safety check: switching it off asks again with a warning. */
 safety?:boolean;
 /** The other way round: switching it on lets work go on without a check that protects patients, and warns. */
 safetyWhenOn?:boolean;
 /** What stops when this is switched off, in words: said before saving, and asked a second time. */
 offEn?:string;offFr?:string};
export type Setting={key:string;module:string;/** Sub-heading inside a long module: English, French, place (registers/facility-settings-topics.json). */topic?:[string,string,number];labelEn:string;labelFr:string;type:string;default?:unknown;min?:number;max?:number;allowed?:string|string[];allowedFr?:string;
 ownerService:string;readApi:string;writeApi:string;screenId:string;permission:string;effect:string;basis:string;state:"working"|"form_here"|"gap"|"installation";/** Read-only here: where the server's administrator changes it. */changedEn?:string;changedFr?:string;safety?:boolean;safetyWhenOn?:boolean;clinical?:boolean;gapEn?:string;gapFr?:string;helpEn?:string;helpFr?:string;
 web:{read:string;valuePath?:string;/** How the value is changed (tools/build_facility_settings.py). */screen?:"module"|"form"|"page"|"installation"|"profile"|"governance";
  /** The module's own facility-settings API: browser base and the service's key. */module?:{base:string;key:string};write?:{path:string;method?:"PUT";/** A change waits for a second person: always, or when this path of the read answer is true. */secondPerson?:boolean;secondPersonFrom?:string;/** A header of the read answer that the change must carry. */scopeHeader?:string;/** Name of the version in the body (expectedVersion). */versionName?:string;command?:boolean;fixed?:Record<string,unknown>;fields:Field[];
  /** Values saved in one document with this one: name in the body → dotted path in the read answer. Sent back as read. */
  keep?:Record<string,string>;
  /** Optimistic version: dotted path (see valueAt) into the setting's read answer, sent as expectedVersion; 0 when the answer has none yet. */
  versionFrom?:string;
  /** Dotted path into the read answer that says whether this reader may change the value, and who may when they may not. */
  mayPath?:string;whoEn?:string;whoFr?:string};decision?:{path:string;idField:string;statusField:string;statusValue:string}}};
export type ProfileValues={hospitalName:string|null;defaultCurrency:string|null;defaultLanguage:string;dateFormat:string;timeFormat:string;address:string|null;phone:string|null;email:string|null;logoMediaType:string|null;logoBase64:string|null;
 city?:string|null;sealMediaType?:string|null;sealBase64?:string|null;taxNumber?:string|null;authorisationNumber?:string|null;openingHours?:string|null;confidentialityLine?:string|null;sealWatermark?:boolean};
export type Profile={configured:boolean;version:number;values:ProfileValues;changedBy:string|null;changedAt:string|null;timeZone?:string|null;
 /** Dialling code a phone field starts with (M29 setting phone_country_code); absent until the profile is read or on an older server. */
 phoneCountryCode?:string|null};
export type ProfileChange={version:number;changedFields:string[];reason:string;changedBy:string;changedAt:string};

/** Used when no profile can be read. No hospital name and no currency is ever guessed. */
export const NEUTRAL_PROFILE:Profile={configured:false,version:0,changedBy:null,changedAt:null,
 values:{hospitalName:null,defaultCurrency:null,defaultLanguage:"en",dateFormat:"DD/MM/YYYY",timeFormat:"24H",address:null,phone:null,email:null,logoMediaType:null,logoBase64:null,city:null,sealMediaType:null,sealBase64:null,taxNumber:null,authorisationNumber:null,openingHours:null,confidentialityLine:null,sealWatermark:true}};
/** The display route: open to every signed-in member of the facility, with no module permission. It gives the display values only. */
export const DISPLAY_PROFILE_PATH="/api/operations/proxy/M29/facility-profile/display";
const shown=(value:unknown):string|null=>typeof value==="string"&&value?value:null;
/**
 * The display profile of the signed-in facility, for any screen or print. The facility comes from the session, never from the caller.
 * Version, changed by and changed at are not display values and are not read here: the settings screen reads them from M29/facility-profile with its own permission.
 */
export async function readFacilityProfile(get:typeof fetch=fetch):Promise<Profile>{
 try{
  const res=await get(DISPLAY_PROFILE_PATH,{credentials:"same-origin",cache:"no-store",headers:{"Accept":"application/json"}});
  return res.ok?displayProfileOf(await res.json()):NEUTRAL_PROFILE;
 }catch{return NEUTRAL_PROFILE;}
}
/** The display route's answer as a profile, or NEUTRAL_PROFILE when it is not one. Used by the browser and by the server that makes the page. */
export function displayProfileOf(answer:unknown):Profile{
 const value=answer as {configured?:unknown;values?:unknown;timeZone?:unknown;phoneCountryCode?:unknown}|null;
 if(!value||typeof value.configured!=="boolean"||!value.values||typeof value.values!=="object"||Array.isArray(value.values))return NEUTRAL_PROFILE;
 const v=value.values as Record<string,unknown>,neutral=NEUTRAL_PROFILE.values;
 return {configured:value.configured,version:0,changedBy:null,changedAt:null,timeZone:shown(value.timeZone),...(typeof value.phoneCountryCode==="string"&&/^[1-9]\d{0,2}$/.test(value.phoneCountryCode)?{phoneCountryCode:value.phoneCountryCode}:{}),
  values:{hospitalName:shown(v.hospitalName),defaultCurrency:shown(v.defaultCurrency),defaultLanguage:shown(v.defaultLanguage)??neutral.defaultLanguage,
   dateFormat:shown(v.dateFormat)??neutral.dateFormat,timeFormat:shown(v.timeFormat)??neutral.timeFormat,address:shown(v.address),phone:shown(v.phone),email:shown(v.email),
   logoMediaType:shown(v.logoMediaType),logoBase64:shown(v.logoBase64),city:shown(v.city),sealMediaType:shown(v.sealMediaType),sealBase64:shown(v.sealBase64),taxNumber:shown(v.taxNumber),authorisationNumber:shown(v.authorisationNumber),openingHours:shown(v.openingHours),confidentialityLine:shown(v.confidentialityLine),sealWatermark:v.sealWatermark!==false}};
}

const SECRET=/secret|password|token|credential|private_?key|api_?key/i;
/** One line per value. A secret-looking key shows only set or not set. */
export function describe(value:unknown,t:{set:string;notSet:string;yes:string;no:string},name=""):string{
 if(name&&SECRET.test(name))return value===null||value===undefined||value===""?t.notSet:t.set;
 if(value===null||value===undefined||value==="")return t.notSet;
 if(typeof value==="boolean")return value?t.yes:t.no;
 if(Array.isArray(value))return value.map(v=>describe(v,t)).join(", ")||t.notSet;
 if(typeof value==="object")return Object.entries(value as Record<string,unknown>).map(([k,v])=>k+": "+describe(v,t,k)).join("; ");
 const text=String(value);
 return text.length>300?text.slice(0,300)+"…":text;
}
/** The rows of any list answer ([...], {items:[...]}, {versions:[...]}, ...), or the object itself as one row. */
export function rowsOf(data:unknown):Record<string,unknown>[]{
 if(Array.isArray(data))return data.map(x=>x&&typeof x==="object"?x as Record<string,unknown>:{value:x});
 if(!data||typeof data!=="object")return [];
 const lists=Object.values(data).filter(Array.isArray);
 if(lists.length===1)return rowsOf(lists[0]);
 return [data as Record<string,unknown>];
}
/**
 * The value at a dotted path. A step `field=value` picks the first entry of a list whose field has that value, so one setting of a
 * module's settings list is read by its key: `settings.key=export_ttl_hours.value`.
 */
export function valueAt(data:unknown,path:string):unknown{
 // A dot inside a key is written \\. so that a setting whose name has dots can be picked.
 return (path.match(/(?:\\.|[^.\\])+/g)??[]).map(x=>x.replaceAll("\\.",".")).reduce<unknown>((at,key)=>{
  if(!at||typeof at!=="object")return undefined;
  const pick=/^([A-Za-z_][A-Za-z0-9_]*)=(.+)$/.exec(key);
  if(pick&&Array.isArray(at))return at.find(item=>item&&typeof item==="object"&&(item as Record<string,unknown>)[pick[1]]===pick[2]);
  return (at as Record<string,unknown>)[key];
 },data);
}
const first=(row:Record<string,unknown>,names:string[])=>{
 const key=Object.keys(row).find(k=>names.includes(k.replaceAll("_","").toLowerCase())&&row[k]!==null&&row[k]!=="");
 return key?String(row[key]):"";
};
/** Who changed the row and when, or "" when the owner API does not say. */
export const changedBy=(row:Record<string,unknown>)=>first(row,["changedby","updatedby","proposedby","createdby","configuredby","decidedby","approvedby"]);
export const changedAt=(row:Record<string,unknown>)=>first(row,["changedat","updatedat","proposedat","createdat","configuredat","decidedat","approvedat"]);
export const reviewState=(row:Record<string,unknown>)=>first(row,["status","state","decision","reviewstate"]);
/** What a value may be, in plain words. The register's sentence says it all; without one the choices are named (`say`), or the smallest and largest number given. */
export function limits(s:{min?:number;max?:number;allowed?:string|string[];allowedFr?:string},locale:Locale,say:(code:string)=>string=v=>v):string{
 const yesNo=locale==="fr"?"Oui ou non":"Yes or no";
 if(typeof s.allowed==="string"&&s.allowed)return (locale==="fr"&&s.allowedFr)||s.allowed;
 if(Array.isArray(s.allowed)&&s.allowed.length)return s.allowed.every(v=>typeof v==="boolean")?yesNo:s.allowed.map(v=>say(v.replace(/^image\/(.+)$/,(_,kind:string)=>kind.toUpperCase()))).join(", ");
 if(s.min===0&&s.max===1)return yesNo;
 return s.min!==undefined&&s.max!==undefined?s.min+" – "+s.max:s.max!==undefined?"≤ "+s.max:s.min!==undefined?"≥ "+s.min:"";
}
/** The fields that say why: asked anew for every change, never filled with the last answer (the same list is in setting-view.ts). */
const WHY=new Set(["reason","reasonCode","basisRef"]);
/** Words of the codes many settings share, so that a form never shows the code itself. A field's own words (optionLabels) come first. */
const SHARED_WORDS:Record<string,[string,string]>={en:["English","English"],fr:["Français","Français"],
 HOSPITAL_POLICY:["Decision of the hospital","Décision de l’hôpital"],STAFFING:["Number of staff available","Effectif disponible"],
 SAFETY_REVIEW:["After a safety review","À la suite d’une revue de sécurité"],CORRECTION:["Correction of a mistake","Correction d’une erreur"],
 AT_ONCE:["At once","Immédiatement"],TODAY:["Today","Aujourd’hui"],END_OF_SHIFT:["Before the end of the shift","Avant la fin du poste"]};
export function optionWord(field:Pick<Field,"optionLabels"|"options">,code:string,locale:Locale):string{
 // Beside "At once" and "Today" the same code says by when, not why.
 const when=code==="HOSPITAL_POLICY"&&field.options?.includes("AT_ONCE")?["As the hospital’s policy says","Selon la règle de l’hôpital"]:undefined;
 return (field.optionLabels?.[code]??when??SHARED_WORDS[code])?.[locale==="fr"?1:0]??code;
}
/**
 * What a form shows first: the values in force, so that a value the administrator does not touch is sent back unchanged. A yes/no whose present
 * value the answer does not carry is left out: the form then asks for it instead of sending "no".
 */
export function presentInput(web:Setting["web"],read:unknown):Record<string,string|boolean>{
 const out:Record<string,string|boolean>={};
 const values=web.write!.fields.filter(f=>!WHY.has(f.name));
 for(const f of values){
  let now=valueAt(read,f.currentPath??f.name);
  if(now===undefined&&!f.currentPath&&values.length===1&&web.valuePath)now=valueAt(read,web.valuePath);
  if(now===undefined||now===null)continue;
  if(f.type==="boolean"||f.type==="flag"){out[f.name]=now===true||now===1||now==="true";continue;}
  if(f.type==="json"){if(typeof now==="object")out[f.name]=JSON.stringify(now,null,1);continue;}
  if(f.type==="codes"){if(Array.isArray(now))out[f.name]=(now as {code:string;en:string;fr:string}[]).map(x=>[x.code,x.en,x.fr].join("|")).join("\n");continue;}
  if(Array.isArray(now)){out[f.name]=now.join(f.type==="lines"?"\n":", ");continue;}
  if(typeof now!=="object")out[f.name]=String(now);
 }
 return out;
}
/** The yes/no fields whose present value is not known and that were not answered yet. */
export const unanswered=(write:NonNullable<Setting["web"]["write"]>,input:Record<string,string|boolean>)=>write.fields.find(f=>(f.type==="boolean"||f.type==="flag")&&input[f.name]===undefined)?.name??null;
/** The automatic safety checks this change switches off. */
export const switchedOff=(write:NonNullable<Setting["web"]["write"]>,before:Record<string,string|boolean>,input:Record<string,string|boolean>)=>write.fields.filter(f=>f.safety&&before[f.name]!==false&&input[f.name]===false);
/** The rules this change switches on that take a check away: one person alone, or work without the check. */
export const checkTakenAway=(write:NonNullable<Setting["web"]["write"]>,before:Record<string,string|boolean>,input:Record<string,string|boolean>)=>write.fields.filter(f=>f.safetyWhenOn&&before[f.name]!==true&&input[f.name]===true);
/** What stops with this change, or an empty text: the confirmation says it and asks once more. */
export const stopsWith=(write:NonNullable<Setting["web"]["write"]>,before:Record<string,string|boolean>,input:Record<string,string|boolean>,locale:Locale)=>write.fields
 .filter(f=>f.offEn&&before[f.name]!==false&&input[f.name]===false).map(f=>(locale==="fr"?f.offFr:f.offEn)??f.offEn).join(" ");
/** Body of a proposal, or the name of the first bad field. Empty optional fields are left out. */
export function proposal(write:NonNullable<Setting["web"]["write"]>,input:Record<string,string|boolean>,commandId:string,read?:unknown):{body:Record<string,unknown>}|{bad:string}{
 const body:Record<string,unknown>={...(write.command?{commandId}:{}),...(write.fixed||{})};
 // A service that saves several values together gets the others back as they were read; only this one changes. Copied, so that a changed value inside the document never alters the answer on screen.
 for(const [name,path] of Object.entries(write.keep??{})){const v=valueAt(read,path);if(v!==undefined)body[name]=structuredClone(v);}
 // Owner APIs that refuse a stale write take the version the administrator saw, read from the setting's own GET answer.
 if(write.versionFrom){const v=Number(valueAt(read,write.versionFrom)??0);body[write.versionName??"expectedVersion"]=Number.isFinite(v)?v:0;}
 const put=(f:Field,value:unknown)=>{
  const steps=f.name.split("."),last=steps.pop()!;
  let at=body;
  for(const step of steps)at=(at[step]??={}) as Record<string,unknown>;
  at[last]=f.asText?String(value):value;
 };
 for(const f of write.fields){
  if(f.type==="boolean"){put(f,input[f.name]===true);continue;}
  if(f.type==="flag"){put(f,input[f.name]===true?1:0);continue;}
  const text=String(input[f.name]??"").trim();
  if(!text){if(f.required)return {bad:f.name};if(f.sendEmpty)put(f,f.type==="list"?[]:"");continue;}
  if(f.type==="integer"||f.type==="number"){
   const n=Number(text);
   if(!/^\d{1,9}$/.test(text)||(f.min!==undefined&&n<f.min)||(f.max!==undefined&&n>f.max))return {bad:f.name};
   put(f,n);
  }else if(f.type==="json"){
   try{const v=JSON.parse(text);if(!v||typeof v!=="object"||Array.isArray(v)!==(f.array===true))return {bad:f.name};put(f,v);}catch{return {bad:f.name};}
  }else if(f.type==="list"){
   // min and max of a list: how many entries the service takes.
   const all=text.split(",").map(x=>x.trim()).filter(Boolean);
   if((f.min!==undefined&&all.length<f.min)||(f.max!==undefined&&all.length>f.max))return {bad:f.name};
   put(f,all);
  }
  else if(f.type==="lines")put(f,text.split("\n").map(x=>x.trim()).filter(Boolean).join("\n"));
  else if(f.type==="codes"){
   // One entry per line, code|English|French, sent as [{code,en,fr}] (the CODES settings of the operations modules).
   const rows=text.split("\n").map(x=>x.trim()).filter(Boolean).map(x=>x.split("|").map(y=>y.trim()));
   if(rows.length===0||rows.some(r=>r.length!==3||r.some(y=>!y)))return {bad:f.name};
   put(f,rows.map(([code,en,fr])=>({code,en,fr})));
  }
  else{
   if((f.min!==undefined&&text.length<f.min)||(f.max!==undefined&&text.length>f.max)||(f.options&&!f.options.includes(text))||(f.shape&&!new RegExp("^(?:"+f.shape+")$").test(text)))return {bad:f.name};
   put(f,text);
  }
 }
 return {body};
}
export const TEXT={
 en:{
  hospitalName:"Hospital name",defaultCurrency:"Default currency (ISO code)",defaultLanguage:"Default language",dateFormat:"Date format",timeFormat:"Time format",address:"Address on prints",phone:"Telephone on prints and in Help",email:"Email on prints",
  city:"City on the seal, for example Douala-CM",seal:"Your own seal (PNG with a transparent background, 64 KB at most)",sealBad:"Choose a PNG of 64 KB or less.",removeSeal:"Use the Medicuria seal",
  sealDefault:"No seal uploaded. Prints carry the Medicuria seal with your hospital name and city.",sealPreview:"Seal on prints",logo:"Logo (PNG or JPEG, 18 KB at most)",logoBad:"Choose a PNG or JPEG of 18 KB or less.",removeLogo:"Remove logo",
  notSet:"Not set",set:"Set",yes:"Yes",no:"No",
  none:"None",choose:"Choose"},
 fr:{
  hospitalName:"Nom de l'hôpital",defaultCurrency:"Devise par défaut (code ISO)",defaultLanguage:"Langue par défaut",dateFormat:"Format de date",timeFormat:"Format de l'heure",address:"Adresse sur les impressions",phone:"Téléphone sur les impressions et dans l’aide",email:"E-mail sur les impressions",
  city:"Ville sur le sceau, par exemple Douala-CM",seal:"Votre propre sceau (PNG à fond transparent, 64 Ko au plus)",sealBad:"Choisissez un PNG de 64 Ko au plus.",removeSeal:"Utiliser le sceau Medicuria",
  sealDefault:"Aucun sceau téléversé. Les impressions portent le sceau Medicuria avec le nom et la ville de votre hôpital.",sealPreview:"Sceau sur les impressions",logo:"Logo (PNG ou JPEG, 18 Ko au plus)",logoBad:"Choisissez un PNG ou JPEG de 18 Ko au plus.",removeLogo:"Retirer le logo",
  notSet:"Non défini",set:"Défini",yes:"Oui",no:"Non",
  none:"Aucun",choose:"Choisir"}
} satisfies Record<Locale,Record<string,string>>;
