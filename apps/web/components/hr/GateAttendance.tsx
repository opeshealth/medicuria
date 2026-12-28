"use client";
/** Arrival and departure at the gate by scanning the staff badge; used by the gate, reception and "My workday". Calls the HR service through
 * lib/hr/client, which wants a proof from the hospital's own network. */
import {LogIn,LogOut,RotateCw,ScanLine,X} from "lucide-react";
import {InFrontDisclosure} from "../dashboards/kit";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useEffect,useRef,useState} from "react";
import {call,newKey,UUID_RE} from "../../lib/hr/client";
import {scanType,witness,type ScanType} from "../../lib/hr/gate-witness";
import type {Lang} from "../../lib/hr/i18n";
import {QrCamera} from "./QrCamera";
import styles from "./gate.module.css";
import {numberName,shownNumber} from "../../lib/hr/staff-number";

const labels={
 en:{self:"Scan at the gate",badge:"Scan a staff ID",gateHint:"Point the camera at the QR code posted at the hospital gate.",
  badgeHint:"Check the name on the staff ID, then aim your enrolled gate phone at the badge QR code.",
  IN:"Check in",OUT:"Check out",cancel:"Close camera",camera:"Camera preview",cameraError:"Camera unavailable. Allow camera access and try again.",
  wrong:"This QR code does not match this scanner.",pending:"Recording crossing…",retry:"Retry this crossing",
  entered:"Check-in recorded",exited:"Check-out recorded",verify:"The gate could not verify this scan. Check the hospital network and retry.",
  notSet:"Scanning at the gate is not set up in this hospital yet. Tell the administrator: the gate device must be registered first.",
  denied:"This account or staff badge is unavailable for this action.",conflict:"This movement conflicts with the latest attendance record.",
  unknown:"The result is unconfirmed. Retry this crossing."},
 fr:{self:"Scanner au poste de garde",badge:"Scanner un badge du personnel",gateHint:"Visez le code QR affiché à l’entrée de l’établissement.",
  badgeHint:"Vérifiez le nom sur le badge, puis visez son code QR avec le téléphone enregistré du poste de garde.",
  IN:"Pointer l’entrée",OUT:"Pointer la sortie",cancel:"Fermer la caméra",camera:"Aperçu de la caméra",cameraError:"Caméra indisponible. Autorisez son accès et réessayez.",
  wrong:"Ce code QR ne correspond pas à ce lecteur.",pending:"Enregistrement du passage…",retry:"Réessayer ce passage",
  entered:"Entrée enregistrée",exited:"Sortie enregistrée",verify:"Le poste de garde n’a pas pu vérifier ce pointage. Vérifiez le réseau de l’établissement et réessayez.",
  notSet:"Le pointage au poste de garde n’est pas encore configuré dans cet hôpital. Prévenez l’administrateur : l’appareil du poste doit d’abord être enregistré.",
  denied:"Ce compte ou ce badge ne permet pas ce pointage.",conflict:"Ce passage est incompatible avec le dernier pointage.",
  unknown:"Le résultat reste à confirmer. Réessayez ce passage."}
};
type Direction="IN"|"OUT";
type Pending={scan:string;direction:Direction;key:string;proof?:string};
type Receipt={visitId:string;at:string;direction:Direction;gate:string;commandId:string;staffNumber:string};

/** Opens in front of the page. embedded: already inside another dialog (My workday), so it renders in place instead of stacking a second one. */
export function GateAttendance({lang,kind="BADGE",next,onRecorded,embedded=false}:{lang:Lang;kind?:ScanType;next?:Direction;onRecorded?:()=>void;embedded?:boolean}){
 useFacilityProfile();
 const t=labels[lang];
 const [camera,setCamera]=useState<Direction|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const pending=useRef<Pending|null>(null),locked=useRef(false),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
 /** Asks the HR service for a challenge, then records the scan with its proof. The scan is kept while the answer is uncertain and dropped after a
  * definite refusal. */
 async function submit(action:Pending){
  if(locked.current)return;
  locked.current=true;pending.current=action;setBusy(true);setMessage(t.pending);
  const body={scan:action.scan,direction:action.direction};
  try{
   if(!action.proof){
    const intent=await call<{origin:string;challenge:string}>("POST","gate/intent",{key:action.key,body});
    if(!mounted.current)return;
    if(!intent.ok){
     if([400,401,403,404,409,422].includes(intent.status))pending.current=null;
     setMessage(intent.status===409?t.conflict:intent.status===403||intent.status===404?t.denied:intent.code==="gate_not_configured"?t.notSet:t.verify);return;
    }
    try{action.proof=await witness(intent.data.origin,"attest",intent.data.challenge,kind==="GATE"?action.scan:undefined);}
    catch{setMessage(t.verify);return;}
   }
   if(!mounted.current)return;
   const r=await call<Receipt>("POST","gate/punch",{key:action.key,body:{...body,proof:action.proof}});
   if(!mounted.current)return;
   if(r.ok&&r.data?.commandId===action.key&&r.data.direction===action.direction&&UUID_RE.test(r.data.visitId)&&
    typeof r.data.gate==="string"&&r.data.gate.length>0&&typeof r.data.staffNumber==="string"&&r.data.staffNumber.length>0&&Number.isFinite(Date.parse(r.data.at))){
    pending.current=null;
    setMessage([action.direction==="IN"?t.entered:t.exited,numberName(r.data,lang)+" "+shownNumber(r.data),showTime(r.data.at)].join(" · "));
    onRecorded?.();return;
   }
   if(!r.ok&&r.code==="gate_proof_denied"){delete action.proof;setMessage(t.verify);return;}
   if(!r.ok&&[400,401,403,404,409,422].includes(r.status)){
    pending.current=null;setMessage(r.status===409?t.conflict:t.denied);return;
   }
   setMessage(t.unknown);
  }catch{if(mounted.current)setMessage(t.unknown);}
  finally{locked.current=false;if(mounted.current)setBusy(false);}
 }
 /** Takes one code from the camera. A code of the wrong kind is refused before anything is sent. */
 function read(value:string){
  if(!camera||locked.current)return;
  setCamera(null);
  if(scanType(value)!==kind){setMessage(t.wrong);return;}
  void submit({scan:value,direction:camera,key:newKey()});
 }
 function start(direction:Direction){setMessage("");setCamera(direction);}
 const title=kind==="GATE"?t.self:t.badge;
 const body=<><p>{kind==="GATE"?t.gateHint:t.badgeHint}</p>
  <div className={styles.actions}>
   {camera?<button type="button" className="button-secondary" onClick={()=>setCamera(null)}><X aria-hidden="true" className="icon-md"/>{t.cancel}</button>:
    pending.current?<button type="button" className="button-secondary" disabled={busy} onClick={()=>pending.current&&void submit(pending.current)}><RotateCw aria-hidden="true" className="icon-md"/>{t.retry}</button>:
    (next?[next]:["IN","OUT"] as Direction[]).map(dir=><button key={dir} type="button" className="button-secondary" disabled={busy} onClick={()=>start(dir)}>{dir==="IN"?<LogIn aria-hidden="true" className="icon-md"/>:<LogOut aria-hidden="true" className="icon-md"/>}{t[dir]}</button>)}
  </div>
  {camera&&<QrCamera label={t.camera} onRead={read} onError={()=>{setCamera(null);setMessage(t.cameraError);}}/>}
  <p role="status">{message}</p></>;
 if(embedded)return <section className={styles.gatePanel} aria-label={title}><h3>{title}</h3>{body}</section>;
 return <InFrontDisclosure label={title} icon={ScanLine} title={title} lang={lang} busy={busy} initialFocus="close" onOpenChange={open=>{if(!open)setCamera(null);}}>{body}</InFrontDisclosure>;
}
