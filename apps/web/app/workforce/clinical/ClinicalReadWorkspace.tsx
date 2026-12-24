"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {Building2,CircleCheck,RefreshCw,Wifi} from "lucide-react";
import {screenLabel} from "../../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {Badge,Button,Panel,StateMessage} from "../../../components/dashboards/kit";
import "./clinical-read.css";

/**
 * Two check screens: the hospital the signed-in person is working in (G-S03) and whether the hospital system answers (G-S10).
 * The check runs when the page opens. Nothing is entered or changed here.
 */
export type LiveScreenId="G-S03"|"G-S10";
type Status="loading"|"ready"|"unauthenticated"|"not-disclosed"|"unavailable";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
const copy={
 en:{again:"Check again",checked:"Checked at",confirmed:"Confirmed",working:"Working",login:"Your session has ended. Sign in again to continue.",
  "G-S03":{panel:"Your hospital",loading:"Checking your hospital assignment.",ready:"You are signed in to this hospital and can start work.",unnamed:"The hospital name is not set yet. An administrator can add it in the hospital profile.",
   denied:"You are not assigned to a hospital. Ask your manager or the administrator to assign you.",unavailable:"Your hospital assignment could not be checked. Check the connection and try again."},
  "G-S10":{panel:"Hospital system",loading:"Checking the hospital system.",ready:"The hospital system is answering. You can keep working.",unnamed:"",
   denied:"Your role cannot check the hospital system. Ask the administrator if you need this.",unavailable:"The hospital system is not answering. Clinical actions are paused until it is back. Try again in a moment."}},
 fr:{again:"Vérifier de nouveau",checked:"Vérifié à",confirmed:"Confirmé",working:"En service",login:"Votre session est terminée. Reconnectez-vous pour continuer.",
  "G-S03":{panel:"Votre hôpital",loading:"Vérification de votre affectation.",ready:"Vous êtes connecté à cet hôpital et pouvez commencer.",unnamed:"Le nom de l’hôpital n’est pas encore défini. Un administrateur peut l’ajouter dans le profil de l’hôpital.",
   denied:"Vous n’êtes affecté à aucun hôpital. Demandez à votre responsable ou à l’administrateur de vous affecter.",unavailable:"Votre affectation n’a pas pu être vérifiée. Vérifiez la connexion et réessayez."},
  "G-S10":{panel:"Système de l’hôpital",loading:"Vérification du système de l’hôpital.",ready:"Le système de l’hôpital répond. Vous pouvez continuer à travailler.",unnamed:"",
   denied:"Votre rôle ne permet pas de vérifier le système de l’hôpital. Adressez-vous à l’administrateur si nécessaire.",unavailable:"Le système de l’hôpital ne répond pas. Les actions cliniques sont suspendues jusqu’à son retour. Réessayez dans un instant."}}
} as const;

/**
 * Checks the person's hospital assignment (G-S03) or whether the clinical service answers (G-S10). An answer of an unexpected form counts as "not
 * available".
 */
export default function ClinicalReadWorkspace({screenId}:{screenId:LiveScreenId}){
 const profile=useFacilityProfile();
 const [lang]=useShellLanguage(),t=copy[lang],s=t[screenId];
 const facility=screenId==="G-S03";
 const [status,setStatus]=useState<Status>("loading"),[checkedAt,setCheckedAt]=useState("");
 const current=useRef<AbortController|null>(null);
 const run=useCallback(async()=>{
  current.current?.abort();const abort=new AbortController();current.current=abort;
  setStatus("loading");setCheckedAt("");
  try{
   const response=await fetch(facility?"/api/clinical/facility":"/api/clinical/health",{method:"GET",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:abort.signal});
   if(abort.signal.aborted)return;
   if(response.status===401){setStatus("unauthenticated");return;}
   if(response.status===404){setStatus("not-disclosed");return;}
   if(response.status!==200||!response.headers.get("content-type")?.includes("application/json")){setStatus("unavailable");return;}
   const raw:unknown=await response.json();
   if(abort.signal.aborted)return;
   if(!raw||typeof raw!=="object"||Array.isArray(raw)){setStatus("unavailable");return;}
   const d=raw as Record<string,unknown>;
   const valid=facility?typeof d.facilityId==="string"&&uuid.test(d.facilityId)&&Number.isSafeInteger(d.revision):d.process==="alive"&&d.readiness==="ready"&&d.clinicalCertification===false;
   if(!valid){setStatus("unavailable");return;}
   setCheckedAt(showTime(Date.now(),{seconds:true}));setStatus("ready");
  }catch{if(!abort.signal.aborted)setStatus("unavailable");}
 },[facility]);
 useEffect(()=>{
  void run();
  const reset=()=>{current.current?.abort();setCheckedAt("");setStatus("unauthenticated");};
  window.addEventListener("medicuria:session-reset",reset);
  return()=>{current.current?.abort();window.removeEventListener("medicuria:session-reset",reset);};
 },[run]);
 const hospital=profile.values.hospitalName;
 return <section className="syn-live" lang={lang} data-real-screen-id={screenId} data-clinical-read-status={status}>
  <h1>{screenLabel(screenId,lang)}</h1>
  <Panel title={s.panel} icon={facility?Building2:Wifi} action={<Button icon={RefreshCw} disabled={status==="loading"} onClick={()=>void run()}>{t.again}</Button>}>
   {status==="loading"&&<StateMessage kind="loading" message={s.loading}/>}
   {status==="unauthenticated"&&<StateMessage kind="login" message={t.login}/>}
   {status==="not-disclosed"&&<StateMessage kind="denied" message={s.denied}/>}
   {status==="unavailable"&&<StateMessage kind="unavailable" message={s.unavailable} onRetry={()=>void run()} lang={lang}/>}
   {status==="ready"&&<div className="syn-live-result" role="status">
    {facility&&hospital&&<p className="syn-live-name">{hospital}</p>}
    <Badge tone="good" icon={CircleCheck}>{facility?t.confirmed:t.working}</Badge>
    <p>{s.ready}</p>
    {facility&&!hospital&&<p className="form-note">{s.unnamed}</p>}
    <p className="form-note">{t.checked} {checkedAt}</p>
   </div>}
  </Panel>
 </section>;
}
