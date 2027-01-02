/**
 * Records a print release before a paper is printed (M31 general print releases, V960; contract
 * contracts/openapi/medicuria-operations-m31-print-releases-v1.yaml). The service counts the copy number (1 = ORIGINAL, then COPY) and
 * gives the verification code the QR in the letterhead footer carries. Use it from a print button: await it, render the footer with
 * copyNumber and verifyUrl, then call window.print(). One command id per print intent: a retry after a lost reply gets the same number.
 * Nothing is invented: when the service does not answer, the footer keeps "Not connected".
 */
import {uuidV4} from "../../lib/uuid.ts";
import {facilityToday} from "../../lib/facility-profile.ts";
import {LETTERHEAD_TEXT,qrDataUrl} from "./letterhead-model.ts";
import {readPrintBranding} from "./print-branding.ts";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import {printAndReturn} from "./print-frame.ts";

export type PrintRelease={releaseId:string;copyNumber:number;printKind:"ORIGINAL"|"COPY";verificationCode:string;verificationPath:string;printedAt:string};
export type PrintReleaseRequest={documentKind:string;documentRef:string;documentVersion?:number;documentTitle?:string|null;purpose?:string|null;
 /** Optional: the printed language ("both" = one bilingual FR + EN sheet, V1274) and paper (A4, A5, THERMAL_80, THERMAL_58). Sent only when given. */
 language?:"en"|"fr"|"both";paper?:"A4"|"A5"|"THERMAL_80"|"THERMAL_58"};

const CSRF="__Host-synq_ops_csrf=";
function csrf():string{
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith(CSRF));
 return v?decodeURIComponent(v.slice(CSRF.length)):"";
}

/** A print never waits longer than this for the release service: after it, the paper prints without a code. */
const RELEASE_WAIT_MS=5000;
/** Records that a document is printed and returns its release number. Null means the record could not be made. */
export async function recordPrintRelease(req:PrintReleaseRequest,commandId:string=uuidV4()):Promise<PrintRelease|null>{
 try{
  const r=await fetch("/api/operations/proxy/M31/print-releases",{method:"POST",credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(RELEASE_WAIT_MS),
   headers:{"Content-Type":"application/json",Accept:"application/json","Idempotency-Key":commandId,"x-synq-ops-csrf":csrf()},
   body:JSON.stringify({commandId,documentKind:req.documentKind,documentRef:req.documentRef,documentVersion:req.documentVersion??1,
    documentTitle:req.documentTitle??null,purpose:req.purpose??null,...(req.language?{language:req.language}:{}),...(req.paper?{paper:req.paper}:{})})});
  if(!r.ok)return null;
  const d=await r.json() as Partial<PrintRelease>;
  return typeof d.copyNumber==="number"&&typeof d.verificationPath==="string"?d as PrintRelease:null;
 }catch{return null;}
}

/** How many copies of one document are already recorded (GET M31/print-releases, newest first); 0 for none, null when the service does not answer. */
export async function copiesReleased(documentKind:string,documentRef:string):Promise<number|null>{
 try{
  const r=await fetch("/api/operations/proxy/M31/print-releases?"+new URLSearchParams({documentKind,documentRef}).toString(),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
  if(!r.ok)return null;
  const d=await r.json() as {copyNumber?:unknown}[];
  return Array.isArray(d)?d.reduce((n,x)=>Math.max(n,Number(x?.copyNumber)||0),0):null;
 }catch{return null;}
}

/** The address of the hospital's web app as it is configured. A workstation may have opened the app under another name, which a phone cannot reach. */
let origin="",originRead:Promise<void>|null=null;
/** Read once for the page, before a QR is drawn. Never rejects; an answer that failed is asked for again by the next paper. */
export function readPublicOrigin():Promise<void>{
 if(origin)return Promise.resolve();
 return originRead??=(async()=>{
  try{
   const r=await fetch("/api/consultation/web-origin",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(RELEASE_WAIT_MS)});
   const said=r.ok?(await r.json() as {origin?:unknown}|null)?.origin:null;
   if(typeof said==="string"&&/^https:\/\/[^/?#@\s]+$/.test(said))origin=said;
  }catch{/* the address of this page is used */}
  finally{originRead=null;}
 })();
}
/** The configured address, or the one of this page while it is not known. */
export const publicOrigin=():string=>origin||window.location.origin;
/** The command of one print. The same print sent again after a lost reply keeps its command, so one paper is never counted twice; another paper size or
 *  language is another print, which the service would refuse under the old command. `last` is kept by the caller and emptied when a print was recorded. */
export function commandFor(last:{id:string;of:string},req:PrintReleaseRequest):string{
 const of=JSON.stringify(req);
 if(!last.id||last.of!==of){last.id=uuidV4();last.of=of;}
 return last.id;
}

/** The full address the QR carries (the public check page of this web app). */
export function verifyUrlOf(release:PrintRelease|null):string|null{
 if(!release||typeof window==="undefined")return null;
 return publicOrigin()+release.verificationPath;
}

/** The release of the paper being printed now, shared with every PrintFooter on the page (they show its copy number and QR). */
let current:PrintRelease|null=null;
const listeners=new Set<()=>void>();
export function subscribePrintRelease(f:()=>void){listeners.add(f);return ()=>{listeners.delete(f);};}
export function currentPrintRelease():PrintRelease|null{return current;}
function publish(r:PrintRelease|null){current=r;for(const f of listeners)f();}
const KIND=/^[A-Z][A-Z0-9_]{1,47}$/,REF=/^[A-Za-z0-9._:-]{1,120}$/;
/** A reference the release service accepts: the record's own id, or, for a list or a sheet without one, its kind and the day. Never a name. */
export function releaseRef(ref:string|null|undefined,kind:string):string{
 const r=(ref??"").trim();
 return REF.test(r)?r:(kind+"-"+facilityToday()).slice(0,120);
}
/**
 * The print button of every lettered document: records the release (the service counts the copy number), lets the footers show it, then
 * opens the browser print. When the service does not answer, the paper still prints and the footer keeps "Not connected".
 */
export async function printWithRelease(req:PrintReleaseRequest,commandId?:string):Promise<PrintRelease|null>{
 const kind=KIND.test(req.documentKind)?req.documentKind:"DOCUMENT";
 // The letterhead's French name and footers are read at the same time, once per page (print-branding.ts).
 const [rel]=await Promise.all([recordPrintRelease({...req,documentKind:kind,documentRef:releaseRef(req.documentRef,kind)},commandId),readPrintBranding(),readPublicOrigin()]);
 publish(rel);
 if(typeof window!=="undefined"){
  await new Promise<void>(res=>requestAnimationFrame(()=>requestAnimationFrame(()=>res())));
  const clear=()=>{window.removeEventListener("afterprint",clear);publish(null);};
  window.addEventListener("afterprint",clear);
  (nativePrint??window.print).call(window);
 }
 return rel;
}

/**
 * A paper printed from a frame or a new window: records the release, writes its copy number and QR into the letterhead footer of that
 * document (the .mc-lh-pages and .mc-lh-qr slots footNode draws), then prints it. A document without a lettered footer is still recorded.
 */
export async function printFrameWithRelease(win:Window|null|undefined,req:PrintReleaseRequest):Promise<PrintRelease|null>{
 if(!win)return null;
 const kind=KIND.test(req.documentKind)?req.documentKind:"DOCUMENT";
 const [rel]=await Promise.all([recordPrintRelease({...req,documentKind:kind,documentRef:releaseRef(req.documentRef,kind)}),readPublicOrigin()]);
 if(rel)stampFooter(win.document,rel);
 printAndReturn(win);
 return rel;
}
/** Writes the release into every lettered footer of a document. Text only, never markup from the service. */
export function stampFooter(doc:Document,rel:PrintRelease){
 const t=LETTERHEAD_TEXT[(doc.documentElement.lang||"").startsWith("fr")?"fr":"en"];
 doc.querySelectorAll(".mc-lh-pages").forEach(b=>{b.textContent=t.copyNumber+" "+rel.copyNumber;b.setAttribute("data-copy-number",String(rel.copyNumber));b.removeAttribute("data-awaiting-setting");});
 // The reception sheets write both values as text in one line (letterhead-model.ts deskFootNode).
 doc.querySelectorAll("[data-release-code]").forEach(b=>{b.textContent=rel.verificationCode;});
 doc.querySelectorAll("[data-release-copy]").forEach(b=>{b.textContent=String(rel.copyNumber);});
 const url=typeof window!=="undefined"?publicOrigin()+rel.verificationPath:null;
 const src=url?qrDataUrl(url):null;
 doc.querySelectorAll(".mc-lh-qr").forEach(q=>{
  q.textContent="";q.removeAttribute("data-not-connected");q.removeAttribute("data-awaiting-setting");q.setAttribute("data-verification-code",rel.verificationCode);
  if(src){const img=doc.createElement("img");img.className="mc-lh-qr-img";img.src=src;img.alt=q.getAttribute("data-scan")||t.scan;img.width=58;img.height=58;q.appendChild(img);}
  else{const box=doc.createElement("span");box.className="mc-lh-qr-box";box.textContent=rel.verificationCode;q.appendChild(box);}
 });
}

/**
 * Every other browser print of a page (PageLetterhead puts the letterhead and footer on it): window.print() is wrapped once so the
 * page's own print buttons record a release first. Ctrl+P (Cmd+P) goes the same way, so its paper carries the copy number and QR too; with a
 * print preview open it presses that preview's own Print button, so the paper shown is the paper printed. The browser menu's Print cannot be
 * held back: its paper has no code.
 */
let nativePrint:(()=>void)|null=null;
/** Ctrl+P or Cmd+P alone; with Shift or Alt it stays the browser's own. */
export const isPrintKey=(e:{key:string;ctrlKey:boolean;metaKey:boolean;shiftKey:boolean;altKey:boolean})=>(e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==="p";
/** Makes the browser's own print command record the print as well. It takes over window.print once and calls the original. */
export function installPagePrintReleases(){
 if(typeof window==="undefined"||nativePrint)return;
 nativePrint=window.print;
 window.print=()=>{
  if(current){nativePrint!.call(window);return;}
  const ref=fullAddress().pathname.replace(/[^A-Za-z0-9._:-]+/g,"-").replace(/^-+|-+$/g,"").slice(0,120)||"page";
  void printWithRelease({documentKind:"PAGE",documentRef:ref,documentTitle:document.title.slice(0,160)||null});
 };
 window.addEventListener("keydown",e=>{
  if(!isPrintKey(e)||e.defaultPrevented)return;
  e.preventDefault();
  if(e.repeat)return;
  const preview=document.querySelector<HTMLButtonElement>("[data-print-preview] [data-print-now],#cx-preview .pv-bar .button-primary");
  if(preview){if(!preview.disabled)preview.click();return;}
  window.print();
 });
}
