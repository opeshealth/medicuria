"use client";
import {doctorRoomsFirst,roomLabel,roomWarning,type RoomStaff} from "../../lib/consultation-rooms.mjs";
import {useEffect,useId,useRef,useState} from "react";
import {ArrowRightLeft,CircleAlert,CornerUpLeft,UserCheck} from "lucide-react";
import {DetailPanel} from "../ui/DetailPanel";
import {StateMessage} from "../dashboards/kit";
import {csrfHeader,newIntentKey} from "../../lib/clinical-bff";
import {answerLostText,serverMessage} from "../../lib/clinical/server-message";
import {QUEUE_API,QUEUE_SEND_TIMEOUT_MS} from "../../lib/consultation/queue-client";

/**
 * Three steps of a consultation that a doctor or nurse needs when the ordinary path ends: take over a colleague's consultation (with the reason),
 * send the patient on to another consultation point, and put a patient who is back with results in the queue again. clinical-core decides each of them.
 */
type Lang="en"|"fr";
const TEXT={
 en:{takeOver:"Take over",sendOn:"Send to another point",takeOverHelp:"The consultation becomes yours. Your colleague's notes and orders stay on the chart.",reason:"Reason (required)",reasonMissing:"Give the reason.",
  sendOnHelp:"Your consultation is finished and the patient waits at the point you choose, with the same visit. No new arrival or fee is recorded.",point:"Consultation point (required)",choose:"Choose a point",pointMissing:"Choose the point.",
  pointsUnread:"The consultation points could not be read.",noPoint:"No other consultation point is open.",confirmTake:"Take over the consultation",confirmSend:"Send the patient",cancel:"Cancel",close:"Close",loading:"Loading the points…",
  back:"Patient is back",backFor:"Patient is back: {name}",sending:"Recording…",backDone:"Waiting for the doctor again.",backWith:"The patient is with a doctor now.",backLate:"The consultation ended too long ago. Register a new arrival at reception.",
  backClosed:"The consultation point is closed. Send the patient to another point from triage.",backDenied:"Your role does not allow this for this patient.",backFailed:"Not recorded. Try again."},
 fr:{takeOver:"Reprendre à mon compte",sendOn:"Envoyer à un autre point",takeOverHelp:"La consultation devient la vôtre. Les notes et prescriptions de votre collègue restent au dossier.",reason:"Motif (obligatoire)",reasonMissing:"Indiquez le motif.",
  sendOnHelp:"Votre consultation est terminée et le patient attend au point choisi, avec la même visite. Aucune nouvelle arrivée ni aucun nouveau paiement n’est enregistré.",point:"Point de consultation (obligatoire)",choose:"Choisir un point",pointMissing:"Choisissez le point.",
  pointsUnread:"Les points de consultation n’ont pas pu être lus.",noPoint:"Aucun autre point de consultation n’est ouvert.",confirmTake:"Reprendre la consultation",confirmSend:"Envoyer le patient",cancel:"Annuler",close:"Fermer",loading:"Chargement des points…",
  back:"Le patient est revenu",backFor:"Le patient est revenu\u00a0: {name}",sending:"Enregistrement…",backDone:"De nouveau en attente du médecin.",backWith:"Le patient est actuellement avec un médecin.",backLate:"La consultation s’est terminée il y a trop longtemps. Enregistrez une nouvelle arrivée à l’accueil.",
  backClosed:"Le point de consultation est fermé. Envoyez le patient à un autre point depuis le triage.",backDenied:"Votre rôle ne permet pas cette action pour ce patient.",backFailed:"Non enregistré. Réessayez."}
} as const;


type Point={pointId:string;nameEn:string;nameFr:string}&RoomStaff;
const POINTS_API="/api/clinical/triage/consultation/points";

/** The panel of "Take over" and "Send to another point". The caller sends the command; a refusal is said by the queue as for any other action. */
export function QueueStepPanel({step,patientName,currentPoint,busy,lang,onClose,onConfirm}:{step:"TAKE_OVER"|"SEND_TO"|null;patientName:string;currentPoint:string;busy:boolean;lang:Lang;onClose:()=>void;onConfirm:(reason:string|undefined,pointId:string|undefined)=>void}){
 const t=TEXT[lang],id=useId();
 const [reason,setReason]=useState(""),[point,setPoint]=useState(""),[missing,setMissing]=useState(false),[points,setPoints]=useState<Point[]|null|"failed">(null),[turn,setTurn]=useState(0);
 useEffect(()=>{setReason("");setPoint("");setMissing(false);},[step,patientName]);
 useEffect(()=>{
  if(step!=="SEND_TO")return;
  let live=true;setPoints(null);
  void fetch(POINTS_API,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}}).then(async r=>{
   const v=r.ok?await r.json() as {points?:(Point&{active?:boolean})[]}:null;
   if(live)setPoints(Array.isArray(v?.points)?doctorRoomsFirst(v.points.filter(p=>p.active===true&&p.pointId!==currentPoint)):"failed");
  }).catch(()=>{if(live)setPoints("failed");});
  return ()=>{live=false;};
 },[step,currentPoint,turn]);
 const take=step==="TAKE_OVER",Icon=take?UserCheck:ArrowRightLeft;
 return <DetailPanel open={step!==null} onClose={()=>{if(!busy)onClose();}} title={(take?t.takeOver:t.sendOn)+(patientName?" · "+patientName:"")} closeLabel={t.close}>
  <form noValidate data-queue-step={step??undefined} onSubmit={event=>{event.preventDefault();if(busy)return;if(take?!reason.trim():!point){setMissing(true);return;}onConfirm(take?reason.trim():undefined,take?undefined:point);}}>
   <p className="form-note">{take?t.takeOverHelp:t.sendOnHelp}</p>
   {take?<p><label htmlFor={id+"-reason"}>{t.reason}</label>
     <input id={id+"-reason"} value={reason} maxLength={200} autoComplete="off" aria-required="true" aria-invalid={missing||undefined} aria-describedby={missing?id+"-error":undefined} onChange={event=>{setReason(event.target.value);setMissing(false);}}/></p>
    :points===null?<StateMessage kind="loading" message={t.loading}/>
    :points==="failed"?<StateMessage kind="error" message={t.pointsUnread} onRetry={()=>setTurn(n=>n+1)} lang={lang}/>
    :points.length===0?<StateMessage kind="empty" message={t.noPoint}/>
    :<p><label htmlFor={id+"-point"}>{t.point}</label>
     <select id={id+"-point"} value={point} aria-required="true" aria-invalid={missing||undefined} aria-describedby={missing?id+"-error":undefined} onChange={event=>{setPoint(event.target.value);setMissing(false);}}>
      <option value="">{t.choose}</option>{points.map(p=><option key={p.pointId} value={p.pointId}>{roomLabel(p,lang)}</option>)}</select>
     {roomWarning(points,point,lang)&&<span role="status" data-room-without-doctor=""><CircleAlert aria-hidden="true"/> {roomWarning(points,point,lang)}</span>}</p>}
   {missing&&<p id={id+"-error"} role="alert"><CircleAlert aria-hidden="true"/> {take?t.reasonMissing:t.pointMissing}</p>}
   <p><button type="submit" className="button-primary" aria-busy={busy||undefined}><Icon aria-hidden="true"/>{take?t.confirmTake:t.confirmSend}</button>{" "}
    <button type="button" className="button-secondary" disabled={busy} onClick={onClose}>{t.cancel}</button></p>
  </form>
 </DetailPanel>;
}

/** "Patient is back": the same doctor's queue again. Pressed twice, or after a lost reply, the patient still waits once. */
export function PatientBackButton({patientId,name,lang,onDone}:{patientId:string;name:string;lang:Lang;onDone?:()=>void}){
 const t=TEXT[lang],[state,setState]=useState<""|"busy"|"backDone"|"backWith"|"backLate"|"backClosed"|"backDenied"|"backFailed"|"backLost"|"backDeceased">("");
 const command=useRef("");
 async function press(){
  if(state==="busy")return;
  setState("busy");
  if(!command.current)command.current=newIntentKey();
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),QUEUE_SEND_TIMEOUT_MS);
  try{
   const r=await fetch(QUEUE_API+"/returns",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal,headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({commandId:command.current,patientId})});
   if(r.ok){command.current="";setState("backDone");onDone?.();return;}
   const code=r.status===409?((await r.json().catch(()=>null)) as {code?:string}|null)?.code:undefined;
   if(r.status<500)command.current="";
   setState(code==="patient_deceased"?"backDeceased":code==="in_consultation"?"backWith":code==="state_conflict"?"backLate":code==="point_inactive"?"backClosed":r.status===403||r.status===404?"backDenied":r.status>=500?"backLost":"backFailed");
   // No answer: the patient may be back in the queue already, so it is not called "not recorded"; the next press has the same id.
  }catch{setState("backLost");}
  finally{clearTimeout(timer);}
 }
 return <>{state!=="backDone"&&<button type="button" className="button-secondary" data-patient-back="" aria-busy={state==="busy"||undefined} aria-label={t.backFor.replace("{name}",name)} onClick={()=>void press()}><CornerUpLeft aria-hidden="true"/>{t.back}</button>}
  <span role="status">{state==="busy"?t.sending:state==="backLost"?answerLostText(lang):state==="backDeceased"?serverMessage("patient_deceased",lang):state?t[state]:""}</span></>;
}
