import {NONE,publicIdentity,type PublicIdentity} from "./public-identity";

/**
 * Reads the public hospital identity (name, address, phone, seal) from operations-core for pages shown before sign-in: the sign-in page and
 * the public letterhead. No cookie, header or query of the visitor is sent; the facility is chosen by the server. The answer is kept for half a
 * minute, so a new name or seal reaches the sign-in page soon after it is saved. When the service cannot be reached or has no profile the answer is NONE and nothing is invented.
 */
export async function readPublicIdentity(timeoutMs=5000):Promise<{identity:PublicIdentity;reached:boolean}>{
 const raw=process.env.MEDICURIA_OPS_API_ORIGIN;
 if(!raw)return {identity:NONE,reached:true};
 try{
  const url=new URL("/api/v1/operations/public/hospital-identity",new URL(raw).origin);
  const r=await fetch(url,{redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(timeoutMs),next:{revalidate:30}});
  return r.ok?{identity:publicIdentity(await r.json()),reached:true}:{identity:NONE,reached:false};
 }catch{return {identity:NONE,reached:false};}
}
