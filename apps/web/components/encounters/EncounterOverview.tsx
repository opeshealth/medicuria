"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import LongitudinalReadWorkspace from "../../app/workforce/clinical/LongitudinalReadWorkspace";
import {EncounterStatePanel} from "./EncounterCommands";
import {takeEncounterContext,type EncounterContext} from "./encounter-context";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** One existing selector supplies both preserved panes; every pane still reauthorizes its own summary. */
export function EncounterOverview(){
 const handed=useRef<EncounterContext|null>(null);
 const [seed,setSeed]=useState<EncounterContext|null|undefined>(undefined),[authorized,setAuthorized]=useState<EncounterContext|null>(null);
 const [readBusy,setReadBusy]=useState(false),[actionBusy,setActionBusy]=useState(false),[refresh,setRefresh]=useState(0);
 useEffect(()=>{
  let next=takeEncounterContext()??handed.current;
  if(!next&&typeof window!=="undefined"&&window.location.search){
   const params=new URLSearchParams(window.location.search);
   const p=params.get("patientId")?.trim()??"";
   const e=params.get("encounterId")?.trim()??"";
   if(UUID.test(p)&&UUID.test(e)){
    next={patient:p.toLowerCase(),encounter:e.toLowerCase()};
    try{window.history.replaceState(null,"",window.location.pathname);}catch{/* ignore */}
   }
  }
  handed.current=next;
  setSeed(handed.current);
 },[]);
 const clear=useCallback(()=>setAuthorized(null),[]);
 const accept=useCallback((context:EncounterContext)=>setAuthorized(previous=>previous?.patient===context.patient&&previous.encounter===context.encounter?previous:context),[]);
 const completed=useCallback(()=>setRefresh(value=>value+1),[]);
 if(seed===undefined)return <p role="status">Loading encounter context / Chargement du contexte</p>;
 return <><LongitudinalReadWorkspace screenId="M04-S02" initialContext={seed} contextLocked={actionBusy} refreshContext={refresh} onContextCleared={clear} onAuthorizedContext={accept} onReadBusy={setReadBusy}/><EncounterStatePanel embedded initialContext={authorized} externalBusy={readBusy} onBusyChange={setActionBusy} onCommandComplete={completed} onAccessDenied={completed}/></>;
}
