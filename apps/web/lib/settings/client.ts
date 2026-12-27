// Facility settings of one module: the shared shape of every `facility-settings` API. A setting without a saved value shows its shipped default.
export type Code={code:string;en:string;fr:string};
/**
 * INTEGER: a whole number from min to max. CODES: a pick list; `pattern` is the service's rule for one code (capital letters, digits and
 * underscores when absent) and `minEntries` how few entries it may keep (1 when absent). TEXT: up to max characters matching `pattern`, or empty.
 * CHOICE: one of `options`. WHOLE_NUMBERS: 1 to `maxEntries` whole numbers from min to max, each larger than the one before.
 * PAYER_CATEGORIES: up to max lines of a payer reference and the hospital's category code; `reserved` names may not be used as a category.
 */
export type Setting={key:string;type:"INTEGER"|"CODES"|"TEXT"|"CHOICE"|"WHOLE_NUMBERS"|"PAYER_CATEGORIES"|"AMOUNTS";labelEn:string;labelFr:string;value:Value;default:Value;min:number;max:number;locked:string[];version:number;
 pattern?:string;options?:string[];minEntries?:number;maxEntries?:number;reserved?:string[];
 /** Present only on a governed (two-person) setting: its open proposal, or null. Saving such a setting only proposes the change. */
 proposal?:unknown};
export type PayerCategory={payer:string;category:string};
/** null: a setting with no shipped default that the hospital has not set yet (cash denominations, for example). */
export type Value=number|string|Code[]|number[]|PayerCategory[]|null;
export type SettingsView={settings:Setting[];canEdit:boolean};
export type Outcome={ok:true;view:SettingsView}|{ok:false;status:number;code:string};

function csrf():string{
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.slice(pair.indexOf("=")+1)):"";
}
async function send(url:string,init?:RequestInit):Promise<Outcome>{
 try{
  const res=await fetch(url,{credentials:"same-origin",cache:"no-store",...init});
  const body=await res.json().catch(()=>null);
  if(res.ok&&Array.isArray(body?.settings))return {ok:true,view:body as SettingsView};
  return {ok:false,status:res.ok?502:res.status,code:typeof body?.error==="string"?body.error:"settings_unavailable"};
 }catch{return {ok:false,status:0,code:"settings_unavailable"};}
}
export function readSettings(base:string):Promise<Outcome>{return send(base,{headers:{Accept:"application/json"}});}
const asking=new Map<string,Promise<Outcome>>();
/**
 * The settings for reading only. Several parts of one screen that ask for the same module at the same moment share one answer; nothing is kept after
 * it arrived. A screen that saves uses {@link readSettings}, which always asks again.
 */
export function sharedSettings(base:string):Promise<Outcome>{
 const open=asking.get(base);
 if(open)return open;
 const read=readSettings(base).finally(()=>{asking.delete(base);});
 asking.set(base,read);
 return read;
}
/** `attempt` is the identity of one decision: the same value is sent again when the answer was lost. */
export function saveSetting(base:string,key:string,value:Value,expectedVersion:number,reason:string,attempt:string):Promise<Outcome>{
 // The operations service reads commandId from the body and answers 400 without it; its proxies, the blood bank's among them, forward no
 // Idempotency-Key header. (The billing proxy writes the header into the body itself.) The other services read the header and refuse an unknown field.
 const inBody=base.startsWith("/api/operations/")||base.startsWith("/api/blood-bank/");
 return send(base+"/"+key,{method:"POST",
  headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":csrf(),...(inBody?{}:{"Idempotency-Key":attempt})},
  body:JSON.stringify({value,expectedVersion,reason,...(inBody?{commandId:attempt}:{})})});
}
/** The codes of a pick list. A list that was never changed, or cannot be read, gives the present list, so a screen always works. */
export function codesFrom(view:SettingsView|null,key:string,present:readonly string[]):{code:string;en:string|null;fr:string|null}[]{
 const s=view?.settings.find(x=>x.key===key);
 if(!s||s.type!=="CODES"||s.version===0)return present.map(code=>({code,en:null,fr:null}));
 return s.value as Code[];
}
const CAPITAL_CODE=/^[A-Z][A-Z0-9_]+$/;
/**
 * A rule sent by a service, matched against the whole value. A rule this browser cannot read (a Java-only construct) checks only that the value
 * is one line; the service checks it again and refuses a value outside its rule, so nothing wrong is stored.
 */
function whole(pattern:string):RegExp{
 const body="^(?:"+pattern.replace(/^\^/,"").replace(/\$$/,"")+")$";
 try{return new RegExp(body,"u");}catch{try{return new RegExp(body);}catch{return /^[^\n]+$/;}}
}
/** The rule for one code of a pick list: the service's own, or capital letters, digits and underscores starting with a letter. */
export function codeRule(s:Pick<Setting,"pattern">):RegExp{return s.pattern?whole(s.pattern):CAPITAL_CODE;}
/** Text typed in the list editor, one entry per line: CODE | English | French. Returns null when a line is not usable, or when the list is empty and may not be. */
export function parseCodes(text:string,rule:RegExp=CAPITAL_CODE,mayBeEmpty=false):Code[]|null{
 const out:Code[]=[];
 for(const line of text.split("\n").map(x=>x.trim()).filter(Boolean)){
  const p=line.split("|").map(x=>x.trim());
  if(p.length!==3||!rule.test(p[0])||!p[1]||!p[2]||out.some(x=>x.code===p[0]))return null;
  out.push({code:p[0],en:p[1],fr:p[2]});
 }
 return out.length||mayBeEmpty?out:null;
}
/** The value to send for a number, text or choice typed in the editor, or null when it is outside the setting's rule. Text is trimmed; empty text clears it. */
export function checkedValue(s:Pick<Setting,"type"|"min"|"max"|"pattern"|"options">,typed:string):number|string|null{
 const text=typed.trim();
 if(s.type==="INTEGER"){if(!/^\d{1,9}$/.test(text))return null;const n=Number(text);return n>=s.min&&n<=s.max?n:null;}
 if(s.type==="CHOICE")return (s.options??[]).includes(text)?text:null;
 if(s.type==="TEXT"){
  if(!text)return s.min>0?null:"";
  if(text.length<s.min||text.length>s.max||/[\u0000-\u001f]/.test(text))return null;
  return !s.pattern||whole(s.pattern).test(text)?text:null;
 }
 return null;
}
export function showCodes(list:Code[]):string{return list.map(x=>x.code+" | "+x.en+" | "+x.fr).join("\n");}
/** Whole numbers typed as "30, 60, 90": the list to send, or null when it is not 1 to `maxEntries` increasing whole numbers within min and max. */
export function parseWholeNumbers(s:Pick<Setting,"min"|"max"|"maxEntries">,typed:string):number[]|null{
 const parts=typed.split(/[,;\s]+/).map(x=>x.trim()).filter(Boolean);
 if(!parts.length||parts.length>(s.maxEntries??6))return null;
 const out:number[]=[];
 for(const p of parts){
  if(!/^\d{1,9}$/.test(p))return null;
  const n=Number(p);
  if(n<s.min||n>s.max||(out.length&&n<=out[out.length-1]))return null;
  out.push(n);
 }
 return out;
}
export function showWholeNumbers(list:readonly number[]|null|undefined):string{return (list??[]).join(", ");}
/** Amounts typed as "10000, 5000, 500" (AMOUNTS, in minor units): 1 to `maxEntries` different whole numbers within min and max, in any order;
 * sent largest first, as the service stores them. Null when a part is not usable. */
export function parseAmounts(s:Pick<Setting,"min"|"max"|"maxEntries">,typed:string):number[]|null{
 const parts=typed.split(/[,;\s]+/).map(x=>x.trim()).filter(Boolean);
 if(!parts.length||parts.length>(s.maxEntries??12))return null;
 const out:number[]=[];
 for(const p of parts){
  if(!/^\d{1,13}$/.test(p))return null;
  const n=Number(p);
  if(!Number.isSafeInteger(n)||n<s.min||n>s.max||out.includes(n))return null;
  out.push(n);
 }
 return out.sort((a,b)=>b-a);
}
const PAYER_CATEGORY=/^[A-Z][A-Z0-9_]{1,39}$/;
/** Why one payer line cannot be sent, or null when it can: "payer" (empty, too long, the | sign or a control character, or repeated) or "category". */
export function payerProblem(list:readonly PayerCategory[],i:number,reserved:readonly string[]=[]):"payer"|"category"|null{
 const x=list[i],payer=x.payer.trim();
 if(!payer||payer.length>120||payer.includes("|")||/[\u0000-\u001f\u007f]/.test(payer)||list.findIndex(y=>y.payer.trim()===payer)!==i)return "payer";
 return PAYER_CATEGORY.test(x.category)&&!reserved.includes(x.category)?null:"category";
}
/** The payer mapping to send (payers trimmed), or null when a line is not usable or there are more than `max` lines. An empty mapping is allowed: every payer is then unmapped. */
export function checkedPayers(s:Pick<Setting,"max"|"reserved">,list:readonly PayerCategory[]):PayerCategory[]|null{
 if(list.length>s.max)return null;
 for(let i=0;i<list.length;i++)if(payerProblem(list,i,s.reserved??[]))return null;
 return list.map(x=>({payer:x.payer.trim(),category:x.category}));
}
export function showPayers(list:readonly PayerCategory[]):string{return list.map(x=>x.payer+" → "+x.category).join(", ");}
