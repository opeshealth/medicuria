/** UI adapter for the existing m17-typed-v1 compiler. Definitions and choices must come
 * from the commissioned service. This module supplies no clinical definitions or grants. */
export type Locale="en"|"fr";
export type Label={en:string;fr:string};
export type Node={kind:string;maxLength?:number;precision?:number;scale?:number;values?:string[];
 system?:string;version?:string;modules?:string[];recordKinds?:string[];subjectMode?:string;
 properties?:Record<string,Node>;required?:string[];item?:Node;minItems?:number;maxItems?:number};
export type Field={id:string;stableKey:string;labelEn:string;labelFr:string;type:string;required:boolean;allowedStates:string[];node:Node};
export type Answer={state:string;value?:unknown;reason?:string};
export type Choice={key:string;label:Label;value:unknown};
export const VALUE_STATES={KNOWN:{en:"Known",fr:"Connu"},UNKNOWN:{en:"Unknown",fr:"Inconnu"},NOT_ASKED:{en:"Not asked",fr:"Non demandé"},NOT_MEASURED:{en:"Not measured",fr:"Non mesuré"},DECLINED:{en:"Declined",fr:"Refusé"},NOT_APPLICABLE:{en:"Not applicable",fr:"Sans objet"}} as const;
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const exactKeys=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export function permittedChoice(node:Node,value:unknown):boolean{
 if(!object(value))return false;
 if(node.kind==="CODE")return exactKeys(value,["system","version","code"])&&value.system===node.system&&value.version===node.version&&typeof value.code==="string"&&value.code.length>0&&value.code.length<=120;
 if(node.kind==="REF")return exactKeys(value,["ownerModule","recordKind","recordRef","revision"])&&node.modules?.includes(String(value.ownerModule))===true&&node.recordKinds?.includes(String(value.recordKind))===true&&typeof value.recordRef==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value.recordRef)&&Number.isSafeInteger(value.revision)&&Number(value.revision)>0&&Number(value.revision)<=2147483647;
 return false;
}
/** Decimal drafts remain strings until encoded as exact JSON numbers. Never round
 * clinical values through JavaScript Number, and never accept raw JSON from a user. */
export function encodeNode(node:Node,value:unknown,depth=0):string{
 if(depth>5)throw Error("typed_schema_complexity");
 const fail=()=>{throw Error("typed_value_invalid");};
 switch(node.kind){
  case "DECIMAL":{
   if(typeof value!=="string"||! /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value))return fail();
   const unsigned=value.replace(/^-/,'');const digits=unsigned.replace('.','').replace(/^0+/,'')||'0';
   const scale=unsigned.split('.')[1]?.length??0;
   if(digits.length>(node.precision??0)||scale>(node.scale??-1))return fail();return value;
  }
  case "TEXT":if(typeof value!=="string"||!value.trim()||value.length>(node.maxLength??0))return fail();return JSON.stringify(value);
  case "BOOLEAN":if(typeof value!=="boolean")return fail();return String(value);
  case "ENUM":if(typeof value!=="string"||!node.values?.includes(value))return fail();return JSON.stringify(value);
  case "DATE":{
   if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000'))return fail();
   const time=Date.parse(value+'T00:00:00Z');if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==value)return fail();return JSON.stringify(value);
  }
  case "INSTANT":{if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value)))return fail();
   encodeNode({kind:"DATE"},value.slice(0,10));
   const [,hours,minutes,seconds]=value.match(/T(\d{2}):(\d{2}):(\d{2})/)??[];
   const offset=value.match(/[+-](\d{2}):(\d{2})$/);
   if(Number(hours)>23||Number(minutes)>59||Number(seconds)>59||(offset&&(Number(offset[1])>18||Number(offset[2])>59||(Number(offset[1])===18&&Number(offset[2])!==0))))return fail();
   return JSON.stringify(value);
  }
  case "CODE":case "REF":if(!permittedChoice(node,value))return fail();return JSON.stringify(value);
  case "OBJECT":{
   if(!object(value)||!node.properties||!node.required?.every(k=>Object.hasOwn(value,k))||Object.keys(value).some(k=>!Object.hasOwn(node.properties!,k)))return fail();
   return '{'+Object.entries(value).map(([key,v])=>JSON.stringify(key)+':'+encodeNode(node.properties![key],v,depth+1)).join(',')+'}';
  }
  case "LIST":if(!Array.isArray(value)||!node.item||value.length<(node.minItems??1)||value.length>(node.maxItems??0))return fail();return '['+value.map(v=>encodeNode(node.item!,v,depth+1)).join(',')+']';
  default:return fail();
 }
}
/** An unbound group is never encoded. When the server's field access map is passed, only fields it allows are encoded;
 * a missing entry counts as not allowed. The server re-checks all of it. */
export function encodeAnswers(fields:Field[],answers:Record<string,Answer>,access?:Record<string,string>):string{
 const byId=new Map(fields.map(f=>[f.id,f]));
 if(!Object.keys(answers).length||fields.some(f=>f.required&&!Object.hasOwn(answers,f.id)))throw Error("typed_required_missing");
 return '{'+Object.entries(answers).map(([id,a])=>{
  const field=byId.get(id);if(!field||!field.allowedStates.includes(a.state)||!Object.hasOwn(VALUE_STATES,a.state))throw Error("typed_answer_inventory");
  if(field.type==="unbound")throw Error("typed_field_unbound");
  if(access&&(!Object.hasOwn(access,id)||access[id]!=="allowed"))throw Error("typed_field_access");
  const value=a.state==="KNOWN"?encodeNode(field.node,a.value):JSON.stringify(a.reason);
  if(a.state!=="KNOWN"&&(typeof a.reason!=="string"||!a.reason.trim()||a.reason.length>1000))throw Error("typed_reason_required");
  return JSON.stringify(id)+':{"state":'+JSON.stringify(a.state)+','+JSON.stringify(a.state==="KNOWN"?'value':'reason')+':'+value+'}';
 }).join(',')+'}';
}
/** Client-side masking of a typed read: keeps only answers of known, bound fields the server marked allowed.
 * Defence in depth only. The service must not send a value the reader may not see. */
export function maskAnswers(fields:Field[],access:Record<string,string>,answers:Record<string,Answer>):Record<string,Answer>{
 const out:Record<string,Answer>={};
 for(const field of fields){
  if(field.type==="unbound"||!Object.hasOwn(access,field.id)||access[field.id]!=="allowed"||!Object.hasOwn(answers,field.id))continue;
  out[field.id]=answers[field.id];
 }
 return out;
}
/** One record offered by an owner module, in the shape of framework section 5 `reference`, plus the record kind and a bilingual label. */
export type OwnerRecord={ownerModule:string;recordKind:string;recordRef:string;revision:number;subjectRef:string;status:string;sourceTime:string;label:Label};
export const OWNER_STATUSES=["CONFIRMED","HISTORICAL","WITHDRAWN","UNAVAILABLE","DENIED"] as const;
export const MAX_OWNER_RECORDS=200;
const uuidText=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const ownerKeys=["ownerModule","recordKind","recordRef","revision","subjectRef","status","sourceTime","label"];
/** Turns an owner feed into choices for one REF field, or undefined when the feed cannot be trusted.
 * undefined means unavailable and is not an empty list: a missing, oversized, malformed, duplicated or other-patient
 * feed is refused whole. Only CONFIRMED records that the field definition permits become choices. No owner is called here. */
export function ownerChoices(node:Node,feed:unknown,subjectRef:string):Choice[]|undefined{
 if(node.kind!=="REF"||typeof subjectRef!=="string"||!uuidText.test(subjectRef)||!Array.isArray(feed)||feed.length>MAX_OWNER_RECORDS)return undefined;
 const out:Choice[]=[],seen=new Set<string>();
 for(const row of feed){
  if(!object(row)||!exactKeys(row,ownerKeys))return undefined;
  const label=row.label;
  if(!object(label)||!exactKeys(label,["en","fr"])||typeof label.en!=="string"||typeof label.fr!=="string"||!label.en.trim()||!label.fr.trim()||label.en.length>200||label.fr.length>200)return undefined;
  if(typeof row.status!=="string"||!(OWNER_STATUSES as readonly string[]).includes(row.status))return undefined;
  if(typeof row.sourceTime!=="string"||!Number.isFinite(Date.parse(row.sourceTime)))return undefined;
  if(typeof row.subjectRef!=="string"||row.subjectRef.toLowerCase()!==subjectRef.toLowerCase())return undefined;
  const value={ownerModule:row.ownerModule,recordKind:row.recordKind,recordRef:row.recordRef,revision:row.revision};
  if(typeof value.ownerModule!=="string"||typeof value.recordKind!=="string"||typeof value.recordRef!=="string"||!uuidText.test(value.recordRef)||typeof value.revision!=="number"||!Number.isSafeInteger(value.revision))return undefined;
  const key=value.ownerModule+":"+value.recordKind+":"+value.recordRef.toLowerCase()+":"+value.revision;
  if(seen.has(key))return undefined;
  seen.add(key);
  if(row.status==="CONFIRMED"&&permittedChoice(node,value))out.push({key,label:{en:label.en,fr:label.fr},value});
 }
 return out;
}
