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
export function encodeAnswers(fields:Field[],answers:Record<string,Answer>):string{
 const byId=new Map(fields.map(f=>[f.id,f]));
 if(!Object.keys(answers).length||fields.some(f=>f.required&&!Object.hasOwn(answers,f.id)))throw Error("typed_required_missing");
 return '{'+Object.entries(answers).map(([id,a])=>{
  const field=byId.get(id);if(!field||!field.allowedStates.includes(a.state)||!Object.hasOwn(VALUE_STATES,a.state))throw Error("typed_answer_inventory");
  const value=a.state==="KNOWN"?encodeNode(field.node,a.value):JSON.stringify(a.reason);
  if(a.state!=="KNOWN"&&(typeof a.reason!=="string"||!a.reason.trim()||a.reason.length>1000))throw Error("typed_reason_required");
  return JSON.stringify(id)+':{"state":'+JSON.stringify(a.state)+','+JSON.stringify(a.state==="KNOWN"?'value':'reason')+':'+value+'}';
 }).join(',')+'}';
}
