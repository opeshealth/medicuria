"use client";
/** Issues, prints and revokes a staff badge. A new badge ends the one before. */
import {Ban,Check,IdCard,Printer,RotateCw,X} from "lucide-react";
import {useEffect,useRef,useState} from "react";
import qrcode from "qrcode-generator";
import {call,newKey} from "../../lib/hr/client";
import {scanType} from "../../lib/hr/gate-witness";
import type {Lang} from "../../lib/hr/i18n";
import styles from "./hr.module.css";
import {InFrontDisclosure} from "../dashboards/kit";

const labels={
 en:{title:"Staff ID badge",issue:"Issue or replace badge",revoke:"Revoke badge",print:"Print staff ID",id:"Staff ID",
  replace:"Issuing a badge disables any previously issued badge for this employee.",stop:"Revoke this employee’s current badge?",
  confirm:"Confirm",cancel:"Cancel",retry:"Retry the same request",denied:"Badge management is unavailable for this employee.",
  unknown:"The result is unconfirmed.",shown:"The badge was issued, but its code is shown only once and did not reach this page. Issue a replacement badge.",revoked:"Badge revoked",ready:"Badge ready to print",image:"Staff attendance QR code",
  printHelp:"Use Print staff ID to print this badge by itself."},
 fr:{title:"Badge du personnel",issue:"Émettre ou remplacer le badge",revoke:"Révoquer le badge",print:"Imprimer le badge",id:"Matricule",
  replace:"L’émission désactive tout badge précédent de cette personne.",stop:"Révoquer le badge actuel de cette personne ?",
  confirm:"Confirmer",cancel:"Annuler",retry:"Réessayer la même demande",denied:"La gestion du badge est indisponible pour cette personne.",
  unknown:"Le résultat reste à confirmer.",shown:"Le badge a été émis, mais son code n’est affiché qu’une fois et n’est pas parvenu à cette page. Émettez un badge de remplacement.",revoked:"Badge révoqué",ready:"Badge prêt à imprimer",image:"Code QR de pointage",
  printHelp:"Utilisez Imprimer le badge pour imprimer uniquement ce badge."}
};
type Action="issue"|"revoke";
type Issued={scan:string|null;staffNumber:string;revision:number};

export function StaffBadge({id,number,name,active,lang}:{id:string;number:string;name:string;active:boolean;lang:Lang}){
 const t=labels[lang],lock=useRef(false);
 const [command,setCommand]=useState<{action:Action;key:string}|null>(null);
 const [busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[message,setMessage]=useState("");
 const [image,setImage]=useState(""),frame=useRef<HTMLIFrameElement|null>(null);
 useEffect(()=>()=>{frame.current?.remove();},[]);
 /** Starts one badge action (issue or revoke) with its own key; the person still confirms it. */
 function prepare(action:Action){setCommand({action,key:newKey()});setUncertain(false);setMessage("");}
 async function apply(){
  if(!command||lock.current)return;
  lock.current=true;setBusy(true);setImage("");frame.current?.remove();setMessage("");
  try{
   const revoke=command.action==="revoke";
   const result=await call<Issued&{status:string}>("POST","staff/"+id+"/badge"+(revoke?"/revoke":""),{key:command.key,body:{}});
   if(result.ok&&result.data&&Number.isSafeInteger(result.data.revision)&&result.data.revision>0){
    if(revoke&&result.data.status==="REVOKED"){setMessage(t.revoked);setCommand(null);return;}
    if(!revoke&&result.data.staffNumber===number&&result.data.scan===null){setMessage(t.shown);setCommand(null);return;}
    if(!revoke&&result.data.staffNumber===number&&result.data.scan&&scanType(result.data.scan)==="BADGE"){
     const qr=qrcode(0,"M");qr.addData(result.data.scan);qr.make();
     setImage(qr.createDataURL(8,32));setMessage(t.ready);setCommand(null);return;
    }
   }
   if(!result.ok&&[400,401,403,404,409,422].includes(result.status)){setCommand(null);setMessage(t.denied);return;}
   setMessage(t.unknown);setUncertain(true);
  }catch{setMessage(t.unknown);setUncertain(true);}
  finally{lock.current=false;setBusy(false);}
 }
 async function print(){
  if(!image)return;
  frame.current?.remove();
  const f=document.createElement("iframe");frame.current=f;f.title=t.print;f.style.cssText="position:fixed;width:1px;height:1px;border:0;inset:0;opacity:0;pointer-events:none";
  document.body.appendChild(f);
  const doc=f.contentDocument,win=f.contentWindow;if(!doc||!win){setMessage(t.printHelp);return;}
  doc.documentElement.lang=lang;doc.title=t.title;
  const style=doc.createElement("style");style.textContent="@page{margin:10mm}body{margin:0;font-family:sans-serif;color:black;background:white}article{box-sizing:border-box;display:grid;grid-template-columns:minmax(0,1fr) 36mm;align-items:center;gap:2mm;width:86mm;min-height:54mm;padding:3mm;border:1px solid black;break-inside:avoid}p{overflow-wrap:anywhere;margin:2mm 0}img{width:36mm;height:36mm;image-rendering:pixelated}";
  doc.head.appendChild(style);
  const card=doc.createElement("article"),lines=doc.createElement("div");
  for(const line of ["Medicuria",t.title,name,t.id+" · "+number]){
   const p=doc.createElement("p");p.textContent=line;lines.appendChild(p);
  }
  const qr=doc.createElement("img");qr.alt=t.image;qr.src=image;card.append(lines,qr);doc.body.appendChild(card);
  try{await qr.decode();if(f.isConnected){win.focus();win.print();}}catch{setMessage(t.printHelp);}
 }
 return <InFrontDisclosure label={t.title} icon={IdCard} title={t.title} description={name+" · "+number} size="simple" lang={lang} busy={busy} initialFocus="close" onOpenChange={open=>{if(!open){setImage("");frame.current?.remove();}}}>
  {command?<><p><strong>{name}</strong> · {command.action==="issue"?t.replace:t.stop}</p><div className={styles.actions}>
   <button type="button" className={command.action==="revoke"?"button-danger":"button-primary"} disabled={busy} onClick={()=>void apply()}>{uncertain?<RotateCw aria-hidden="true" className="icon-md"/>:<Check aria-hidden="true" className="icon-md"/>}{uncertain?t.retry:t.confirm}</button>
   {!uncertain&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>setCommand(null)}><X aria-hidden="true" className="icon-md"/>{t.cancel}</button>}
  </div></>:<div className={styles.actions}>
   {active&&<button type="button" className="button-secondary" onClick={()=>prepare("issue")}><IdCard aria-hidden="true" className="icon-md"/>{t.issue}</button>}
   <button type="button" className="button-secondary" onClick={()=>prepare("revoke")}><Ban aria-hidden="true" className="icon-md"/>{t.revoke}</button>
  </div>}
  {image&&<><img width="180" height="180" src={image} alt={t.image} className={styles.gateQr}/><p>{name} · {number}</p>
   <button type="button" className="button-secondary" onClick={()=>void print()}><Printer aria-hidden="true" className="icon-md"/>{t.print}</button></>}
  <p role="status">{message}</p>
 </InFrontDisclosure>;
}
