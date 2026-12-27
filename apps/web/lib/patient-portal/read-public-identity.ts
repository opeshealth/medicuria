import {NONE,publicIdentity,type PublicIdentity} from "./public-identity";
import {withHospitalDisplay,type Env} from "../app-shell/hospital-display";

/**
 * Reads the public hospital identity (name, address, phone, seal) from operations-core for pages shown before sign-in: the sign-in page and
 * the public letterhead. No cookie, header or query of the visitor is sent; the facility is chosen by the server. The answer is kept for half a
 * minute, so a new name or seal reaches the sign-in page soon after it is saved. When the service cannot be reached or has no profile the answer is NONE and nothing is invented.
 * `display` holds the page size, staff app address and privacy notice the hospital saved on the settings page; what it never chose, and every
 * value while the service cannot be reached, stays as this server was installed.
 */
export async function readPublicIdentity(timeoutMs=5000):Promise<{identity:PublicIdentity;reached:boolean;display:Env}>{
 const raw=process.env.MEDICURIA_OPS_API_ORIGIN;
 if(!raw)return {identity:NONE,reached:true,display:process.env};
 try{
  const url=new URL("/api/v1/operations/public/hospital-identity",new URL(raw).origin);
  const r=await fetch(url,{redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(timeoutMs),next:{revalidate:30}});
  if(!r.ok)return {identity:NONE,reached:false,display:process.env};
  const answer:unknown=await r.json();
  return {identity:publicIdentity(answer),reached:true,display:withHospitalDisplay(answer,process.env)};
 }catch{return {identity:NONE,reached:false,display:process.env};}
}
