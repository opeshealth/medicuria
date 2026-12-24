"use client";
/**
 * One line above every administrator page while the staff messages stand still. Every other warning travels as a message, so this one is read from the
 * service instead. Nothing is shown while messages go out, or to a person who may not read their delivery.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {CriticalAlert,CriticalAlerts} from "../dashboards/kit/Kit";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";

type State={undeliveredSince:string|null};
export function MessagesStopped(){
 const [shell]=useShellLanguage();const say=(en:string,fr:string)=>shell==="fr"?fr:en;
 const [since,setSince]=useState<string|null>(null),[silent,setSilent]=useState(false);
 useFacilityProfile(); // the time is written in the hospital’s format and zone
 const missed=useRef(0);
 const read=useCallback(async()=>{
  try{
   const r=await fetch("/api/operations/proxy/connectors/M37/delivery-state",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
   if(r.ok){missed.current=0;setSilent(false);setSince(((await r.json()) as State).undeliveredSince);return;}
   if(r.status<500){missed.current=0;setSilent(false);setSince(null);return;}
  }catch{/* counted below */}
  // One missed answer may be a restart; the second one is told.
  if(++missed.current>=2)setSilent(true);
 },[]);
 useEffect(()=>{void read();},[read]);
 useAutoRefresh(read);
 if(!since&&!silent)return null;
 return <CriticalAlerts label={say("Staff messages","Messages au personnel")}>
  <CriticalAlert id="messages-stopped" title={since?say("Messages have not been delivered since ","Les messages ne sont plus remis depuis ")+showTime(since):say("The message service does not answer","Le service des messages ne répond pas")}
   detail={say("Critical results and warnings may not reach anyone. Tell the departments by telephone and call support.","Les résultats critiques et les avertissements peuvent ne joindre personne. Prévenez les services par téléphone et appelez l’assistance.")}/>
 </CriticalAlerts>;
}
