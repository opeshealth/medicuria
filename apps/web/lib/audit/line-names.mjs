/**
 * The names beside the lines of the activity log, on the web server. The audit service has already answered which of the asked people stand on a
 * line the signed-in person may see, and in which facility (contract medicuria-m34-audit-v1.yaml, selectActivityPeople); the sign-in service gives
 * the name and staff ID of exactly these people (medicuria-staff-signin-v1.yaml, readStaffNames). Nothing is decided here, and the browser cannot
 * reach the second service with a list of its own.
 */
import {readFileSync} from "node:fs";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const word=v=>typeof v==="string"&&v.trim()?v.trim():null;
function channel(env){
 const url=env.MEDICURIA_STAFF_SIGNIN_INTERNAL_URL?.replace(/\/$/,""),file=env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET_FILE;
 let secret=env.MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET??"";
 if(!secret&&file){try{secret=readFileSync(file,"utf8").trim();}catch{return null;}}
 if(!url||secret.length<32)return null;
 try{const u=new URL(url);if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.search||u.hash)return null;}catch{return null;}
 return {url,secret};
}
/** @returns {Promise<{status:number,body:object}>} people: {ref,name,staffId}[]; a person nobody knows is left out. */
export async function lineNames(visible,env=process.env,fetchImpl=fetch){
 const refs=visible?.refs,facility=visible?.facilityId,failed={status:503,body:{error:"names_unavailable"}};
 if(!uuid.test(facility??"")||!Array.isArray(refs)||refs.length>200||refs.some(r=>typeof r!=="string"||!uuid.test(r)))return failed;
 if(!refs.length)return {status:200,body:{people:[]}};
 const c=channel(env);if(!c)return failed;
 const form=new URLSearchParams({facility_id:facility});for(const r of refs)form.append("user_ref",r);
 try{
  const res=await fetchImpl(c.url+"/internal/workforce/staff-names",{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(9000),
   headers:{Authorization:"Bearer "+c.secret,"Content-Type":"application/x-www-form-urlencoded"},body:form.toString()});
  if(res.status!==200)return failed;
  const people=(await res.json())?.people;if(!Array.isArray(people))return failed;
  const asked=new Set(refs.map(r=>r.toLowerCase()));
  return {status:200,body:{people:people.filter(p=>asked.has(String(p?.user_ref).toLowerCase())).map(p=>({ref:p.user_ref.toLowerCase(),name:word(p.name),staffId:word(p.staff_id)}))}};
 }catch{return failed;}
}
