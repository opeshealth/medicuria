import {cookies} from "next/headers";
import {opsConfig,OPS_COOKIE} from "../operations-auth";
import {serviceBearer} from "../service-token";
import {requestLanguage} from "./request-language";
import {displayProfileOf,NEUTRAL_PROFILE,type Profile} from "../facility-configuration/facility-settings";

/** Each value is null when the person is not signed in, or the read was refused or late: the browser then reads it itself, as before. */
export type HospitalAnswer={profile:Profile|null;/** The print branding (French name, footers): read only for a page in French, whose top bar shows the French name. */branding:Record<string,unknown>|null};
const NOTHING:HospitalAnswer={profile:null,branding:null};
// Software timing, not a hospital choice: how long a page may wait. The read is one small row; the person's own record beside it may take longer.
const WAIT_MS=800;
/**
 * Server only. The display profile of the signed-in person's hospital (name, seal, language, time zone, currency), read while the page is made, so
 * the first answer already carries it and the browser does not ask again. These are the same service routes the browser reads, with the same person's
 * token; the service decides. They are read for every page load and never kept, so a new name or seal shows at the next one.
 */
export async function readHospitalProfile():Promise<HospitalAnswer>{
 try{
  const token=(await cookies()).get(OPS_COOKIE.token)?.value;
  if(!token)return NOTHING;
  const bearer=serviceBearer(token,"operations",true),signal=AbortSignal.timeout(WAIT_MS),french=await requestLanguage()==="fr";
  const inTime=(path:string)=>Promise.race([read(path,bearer,signal),new Promise<null>(resolve=>setTimeout(()=>resolve(null),WAIT_MS))]);
  const [shown,print]=await Promise.all([inTime("M29/facility-profile/display"),french?inTime("M31/print-branding"):null]);
  const profile=shown===null?NEUTRAL_PROFILE:displayProfileOf(shown),branding=(print as {branding?:unknown}|null)?.branding;
  return {profile:profile===NEUTRAL_PROFILE?null:profile,branding:branding&&typeof branding==="object"&&!Array.isArray(branding)?branding as Record<string,unknown>:null};
 }catch{return NOTHING;}
}
/** One GET on operations-core; null when it is refused, late or not JSON. */
async function read(path:string,bearer:ReturnType<typeof serviceBearer>,signal:AbortSignal):Promise<unknown>{
 try{
  const token=await bearer;
  if(!token.ok)return null;
  const res=await fetch(new URL("/api/v1/operations/"+path,opsConfig().apiOrigin),{headers:{Accept:"application/json",Authorization:"Bearer "+token.token},cache:"no-store",redirect:"error",signal});
  return res.ok?await res.json():null;
 }catch{return null;}
}
