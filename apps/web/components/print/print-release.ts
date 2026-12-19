/**
 * Records a print release before a paper is printed (M31 general print releases, V960; contract
 * contracts/openapi/medicuria-operations-m31-print-releases-v1.yaml). The service counts the copy number (1 = ORIGINAL, then COPY) and
 * gives the verification code the QR in the letterhead footer carries. Use it from a print button: await it, render the footer with
 * copyNumber and verifyUrl, then call window.print(). One command id per print intent: a retry after a lost reply gets the same number.
 * Nothing is invented: when the service does not answer, the footer keeps "Not connected".
 */
import {uuidV4} from "../../lib/uuid";

export type PrintRelease={releaseId:string;copyNumber:number;printKind:"ORIGINAL"|"COPY";verificationCode:string;verificationPath:string;printedAt:string};
export type PrintReleaseRequest={documentKind:string;documentRef:string;documentVersion?:number;documentTitle?:string|null;purpose?:string|null};

const CSRF="__Host-synq_ops_csrf=";
function csrf():string{
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith(CSRF));
 return v?decodeURIComponent(v.slice(CSRF.length)):"";
}

export async function recordPrintRelease(req:PrintReleaseRequest,commandId:string=uuidV4()):Promise<PrintRelease|null>{
 try{
  const r=await fetch("/api/operations/proxy/M31/print-releases",{method:"POST",credentials:"same-origin",cache:"no-store",
   headers:{"Content-Type":"application/json",Accept:"application/json","Idempotency-Key":commandId,"x-synq-ops-csrf":csrf()},
   body:JSON.stringify({commandId,documentKind:req.documentKind,documentRef:req.documentRef,documentVersion:req.documentVersion??1,
    documentTitle:req.documentTitle??null,purpose:req.purpose??null})});
  if(!r.ok)return null;
  const d=await r.json() as Partial<PrintRelease>;
  return typeof d.copyNumber==="number"&&typeof d.verificationPath==="string"?d as PrintRelease:null;
 }catch{return null;}
}

/** The full address the QR carries (the public check page of this web app). */
export function verifyUrlOf(release:PrintRelease|null):string|null{
 if(!release||typeof window==="undefined")return null;
 return window.location.origin+release.verificationPath;
}
