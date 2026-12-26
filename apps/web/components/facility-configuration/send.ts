import {csrf} from "../../lib/facility-configuration/api";
/** Sends one setting change with its command key and gives back the status only; the page then reads the setting again. */
export async function post(path:string,body:unknown,key:string,method:"POST"|"PUT"="POST",headers:Record<string,string>={}){
 const res=await fetch(path,{method,credentials:"same-origin",cache:"no-store",
  headers:{"Accept":"application/json","Content-Type":"application/json","x-synq-ops-csrf":csrf(),"Idempotency-Key":key,...headers},body:JSON.stringify(body)});
 return res.status;
}
