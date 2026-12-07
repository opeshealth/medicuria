// Facility settings of one module: the shared shape of every `facility-settings` API. A setting without a saved value shows its shipped default.
export type Code={code:string;en:string;fr:string};
export type Setting={key:string;type:"INTEGER"|"CODES";labelEn:string;labelFr:string;value:number|Code[];default:number|Code[];min:number;max:number;locked:string[];version:number};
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
/** `attempt` is the identity of one decision: the same value is sent again when the answer was lost. */
export function saveSetting(base:string,key:string,value:number|Code[],expectedVersion:number,reason:string,attempt:string):Promise<Outcome>{
 // The operations proxy forwards no Idempotency-Key header, so that service reads commandId from the body; the others read the header.
 const inBody=base.startsWith("/api/operations/");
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
/** Text typed in the list editor, one entry per line: CODE | English | French. Returns null when a line is not usable. */
export function parseCodes(text:string):Code[]|null{
 const out:Code[]=[];
 for(const line of text.split("\n").map(x=>x.trim()).filter(Boolean)){
  const p=line.split("|").map(x=>x.trim());
  if(p.length!==3||!/^[A-Z][A-Z0-9_]+$/.test(p[0])||!p[1]||!p[2]||out.some(x=>x.code===p[0]))return null;
  out.push({code:p[0],en:p[1],fr:p[2]});
 }
 return out.length?out:null;
}
export function showCodes(list:Code[]):string{return list.map(x=>x.code+" | "+x.en+" | "+x.fr).join("\n");}
