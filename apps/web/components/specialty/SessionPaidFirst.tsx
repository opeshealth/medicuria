"use client";
/** On an episode: the session the patient came for, where the hospital asks for the payment first (specialty V111). */
import {useCallback,useEffect,useState} from "react";
import {api,type PlannedSession,type Result} from "../../lib/specialty/client";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {PaidFirst,type PaidFirstWords} from "../ui/PaidFirst";

const WORDS:PaidFirstWords={title:["Clinic session","Séance de spécialité"],plan:["Patient arrived","Patient arrivé"],start:["Start session","Commencer la séance"],waiting:["arrived","arrivé"],started:["session started","séance commencée"]};
/** {@code version} changes when something was recorded on the episode, so the line is read again. */
export function SessionPaidFirst({episode,version,lang,busy,send}:{episode:string;version:string;lang:"en"|"fr";busy:boolean;send:(route:string,body:object)=>Promise<Result<unknown>|undefined>}){
 const [row,setRow]=useState<PlannedSession|null>(null);
 const load=useCallback(async(signal?:AbortSignal)=>{const r=await api<PlannedSession>("GET","session/"+episode,{signal});if(!signal?.aborted&&r.ok)setRow(r.data);},[episode]);
 useEffect(()=>{const stop=new AbortController();void load(stop.signal);return()=>stop.abort();},[load,version]);
 useAutoRefresh(()=>{if(!busy)void load();},!!row&&(row.waits||!!row.state));
 if(!row)return null;
 const act=async(route:string,body:object)=>{await send(route+"/"+episode,body);await load();};
 return <PaidFirst key={row.sessionId??""} lang={lang} words={WORDS} on={row.waits} row={row} busy={busy} onPlan={()=>void act("session",{})}
  onStart={why=>void act("session-start",why?{paymentOverrideReason:why}:{})} onCancel={reason=>void act("session-cancel",{reason})}/>;
}
