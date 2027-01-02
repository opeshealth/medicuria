/**
 * M05 note attachment references, browser side (PA-04). Medicuria keeps a REFERENCE to a document held in the hospital's document store,
 * with its content digest and consent; it never uploads or stores the bytes, and an external scanner decides whether a document may be
 * released. Labels are EN/FR; server codes are mapped to sentences and never shown raw.
 */
export type Locale="en"|"fr";
export type AttachmentRow={attachmentId:string;mediaType:string;sizeBytes:number;scanStatus:string;consentWithdrawn:boolean;releasable:boolean;registeredAt:string};
export type Result<T>={ok:true;status:number;data:T}|{ok:false;status:number;error:string};
export const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** The clinical service's rules (AttachmentReferenceJdbc), checked here first so the user sees the problem before sending. */
export const STORAGE_REF=/^[A-Za-z0-9][A-Za-z0-9:/_.-]{7,255}$/;
export const MEDIA_TYPE=/^[a-z]+\/[a-z0-9.+-]{1,80}$/;
export const MAX_BYTES=536870912;
export function validStorageRef(v:string){return STORAGE_REF.test(v)&&!v.includes("..")&&!v.includes("//");}
export function validMediaType(v:string){return MEDIA_TYPE.test(v);}
export function sizeLabel(bytes:number,lang:Locale){
 if(!Number.isFinite(bytes)||bytes<0)return "—";
 const fmt=(n:number)=>n.toLocaleString(lang==="fr"?"fr-FR":"en-GB",{maximumFractionDigits:1});
 if(bytes<1024)return fmt(bytes)+(lang==="fr"?" o":" B");
 if(bytes<1048576)return fmt(bytes/1024)+(lang==="fr"?" Ko":" KB");
 return fmt(bytes/1048576)+(lang==="fr"?" Mo":" MB");
}
export async function sha256Hex(data:ArrayBuffer):Promise<string>{
 const digest=await crypto.subtle.digest("SHA-256",data);
 return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
}
const P=(en:string,fr:string)=>({en,fr});
export const SCAN_LABELS:Record<string,{en:string;fr:string}>={
 PENDING:P("Waiting for the malware scan","En attente de l’analyse antivirus"),CLEAN:P("Scanned: clean","Analysé : sain"),
 INFECTED:P("Scanned: infected — blocked","Analysé : infecté — bloqué"),SCAN_FAILED:P("Scan failed — blocked","Échec de l’analyse — bloqué"),
};
export function scanLabel(code:string,lang:Locale){return SCAN_LABELS[code]?.[lang]??(lang==="fr"?"État inconnu — bloqué":"Unknown state — blocked");}
const ERRORS:Record<string,{en:string;fr:string}>={
 permission_denied:P("Your role does not allow this.","Votre rôle ne le permet pas."),
 not_found:P("Not found, or your job does not open it.","Introuvable, ou votre poste ne permet pas de l’ouvrir."),
 command_id_reused:P("This request was already used with different details. Nothing was changed.","Cette demande a déjà servi avec d’autres informations. Rien n’a été modifié."),
 conflict:P("This document is already registered differently. Nothing was changed.","Ce document est déjà enregistré autrement. Rien n’a été modifié."),
 patient_merged:P("This patient record was merged. Open the surviving record.","Ce dossier patient a été fusionné. Ouvrez le dossier conservé."),
 already_withdrawn:P("Consent was already withdrawn for this document.","Le consentement a déjà été retiré pour ce document."),
 invalid_attachment:P("Some document details are not valid.","Certaines informations du document ne sont pas valides."),
 invalid_request:P("Some details are missing or not valid. Nothing was saved.","Des informations manquent ou ne sont pas valides. Rien n’a été enregistré."),
 authentication_required:P("Sign in again.","Reconnectez-vous."),identity_denied:P("Sign in again.","Reconnectez-vous."),
 csrf_denied:P("The session check failed. Reload the page and try again.","Le contrôle de session a échoué. Rechargez la page et réessayez."),
 attachments_not_configured:P("Document attachments are not set up at this hospital.","Les pièces jointes ne sont pas configurées dans cet hôpital."),
 offline:P("This device is offline. Nothing was sent.","Cet appareil est hors ligne. Rien n’a été envoyé."),
};
export function errorLabel(code:string,lang:Locale){return ERRORS[code]?.[lang]??(lang==="fr"?"La demande a échoué. Rien n’a été modifié.":"The request failed. Nothing was changed.");}
function csrf(){
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return v?decodeURIComponent(v.slice("__Host-synq_ops_csrf=".length)):"";
}
export async function attachmentsApi<T>(method:"GET"|"POST",route:string,opts?:{body?:unknown;signal?:AbortSignal}):Promise<Result<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,status:0,error:"offline"};
 try{
  const res=await fetch("/api/attachments/proxy/"+route,{method,cache:"no-store",credentials:"same-origin",redirect:"error",signal:opts?.signal,
   headers:{Accept:"application/json",...(method==="POST"?{"Content-Type":"application/json","x-synq-ops-csrf":csrf()}:{})},
   body:method==="POST"?JSON.stringify(opts?.body??{}):undefined});
  let value:unknown=null;try{value=await res.json();}catch{return {ok:false,status:503,error:"invalid_response"};}
  if(res.ok)return {ok:true,status:res.status,data:value as T};
  const e=value as {error?:unknown}|null;
  return {ok:false,status:res.status,error:typeof e?.error==="string"?e.error:"request_failed"};
 }catch(e){if(e instanceof DOMException&&e.name==="AbortError")throw e;return {ok:false,status:0,error:"attachments_unavailable"};}
}
