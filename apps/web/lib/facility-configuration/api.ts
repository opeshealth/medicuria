/** Browser calls to the operations service through the web app's own address. A write carries the form token; the access token is never seen here. */
export class OperationsError extends Error{status:number;constructor(code:string,status:number){super(code);this.status=status;}}
export function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";
}
export async function call<T>(path:string,init?:{method:"POST"|"PUT";body:unknown}):Promise<T>{
 const res=await fetch("/api/operations/proxy/"+path,{method:init?.method||"GET",credentials:"same-origin",cache:"no-store",
  headers:{"Accept":"application/json",...(init?{"Content-Type":"application/json","x-synq-ops-csrf":csrf()}:{})},
  ...(init?{body:JSON.stringify(init.body)}:{})});
 let value:unknown;
 try{value=await res.json();}catch{throw new OperationsError("operations_unavailable",res.status);}
 if(!res.ok)throw new OperationsError(value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable",res.status);
 return value as T;
}
