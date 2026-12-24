"use client";
import {useCallback,useRef,useState} from "react";
import LongitudinalReadWorkspace from "../../app/workforce/clinical/LongitudinalReadWorkspace";
import {ObservationCorrection,ObservationVerification,type ObservationSelection} from "./ObservationLifecycle";

/** Asks before typed text is lost: true lets the patient or the visit change. */
type ContextGuard=()=>boolean|Promise<boolean>;
/** A selection is a hint only: the reader and command pane each authorize their own reads. */
export default function ObservationWorkspace({screenId}:{screenId:"M06-S03"|"M06-S05"}){
 const [selection,setSelection]=useState<ObservationSelection|null>(null),[readBusy,setReadBusy]=useState(false),[actionBusy,setActionBusy]=useState(false),[refresh,setRefresh]=useState(0),[reset,setReset]=useState(0);
 const guard=useRef<ContextGuard|null>(null);
 const beforeChange=useCallback(()=>guard.current?.()??true,[]);
 const registerGuard=useCallback((next:ContextGuard|null)=>{guard.current=next;},[]);
 const selected=useCallback((next:ObservationSelection|null)=>setSelection(previous=>previous?.patient===next?.patient&&previous?.encounter===next?.encounter?previous:next),[]);
 const clear=useCallback(()=>setSelection(null),[]);
 const denied=useCallback(()=>{setSelection(null);setReset(value=>value+1);},[]);
 const complete=useCallback(()=>setRefresh(value=>value+1),[]);
 const pane={initialContext:selection,embedded:true,externalBusy:readBusy,onBusyChange:setActionBusy,onCommandComplete:complete,onAccessDenied:denied,onClearContext:denied,onContextGuard:registerGuard};
 return <><LongitudinalReadWorkspace key={reset} screenId={screenId} contextLocked={actionBusy} refreshContext={refresh} beforeContextChange={beforeChange} onSelectedContextChange={selected} onContextCleared={clear} onAccessDenied={denied} onReadBusy={setReadBusy}/>{screenId==="M06-S03"?<ObservationVerification {...pane}/>:<ObservationCorrection {...pane}/>}</>;
}
