/** Same-origin calls of the signing panels. The browser carries the one-minute M05 attestation from the clinical service to the operations service and keeps nothing. */
import {uuidV4} from "../uuid.ts";
export class SigningError extends Error{constructor(code:string,public status:number){super(code);}}
function csrf(){
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.slice("__Host-synq_ops_csrf=".length)):"";
}
async function request<T>(url:string,body:Record<string,unknown>|undefined,headers:Record<string,string>):Promise<T>{
 let res:Response;
 try{res=await fetch(url,{method:body?"POST":"GET",credentials:"same-origin",cache:"no-store",
  headers:{"Accept":"application/json",...(body?{"Content-Type":"application/json","x-synq-ops-csrf":csrf(),...headers}:{})},...(body?{body:JSON.stringify(body)}:{})});}
 catch{throw new SigningError("unavailable",0);}
 const value=await res.json().catch(()=>null) as Record<string,unknown>|null;
 if(!res.ok)throw new SigningError(String(value?.error??value?.code??"unavailable"),res.status);
 if(!value)throw new SigningError("unavailable",0);
 return value as T;
}
export const operations=<T>(path:string,body?:Record<string,unknown>)=>request<T>("/api/operations/proxy/"+path,body,{});
/** M05 routes of the clinical service, through the diagnosis BFF. */
// The command id of the caller is the key too, so a repeat after a lost answer is the same command.
export const clinical=<T>(route:string,body?:Record<string,unknown>,key?:string)=>request<T>("/api/diagnoses/proxy/"+route,body,{"Idempotency-Key":key??(typeof body?.commandId==="string"?body.commandId:uuidV4())});
export async function attest():Promise<string>{
 const r=await clinical<{attestation?:unknown}>("attestation/self",{});
 if(typeof r.attestation!=="string")throw new SigningError("unavailable",0);
 return r.attestation;
}
/** The same request keeps its command id until the server has answered, so a lost answer never records twice. */
export class Commands{
 private last:{key:string;id:string}|null=null;
 id(key:string){if(this.last?.key!==key)this.last={key,id:uuidV4()};return this.last.id;}
 answered(){this.last=null;}
}
