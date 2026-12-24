"use client";
import {useEffect,useRef,useState} from "react";
import {api,commandAttempt,sessionMarker,type CommandAttempt,type Result} from "../../lib/specialty/client";

// One unresolved command in this tab. Retained across specialty navigation only in memory.
// A session change clears its payload. The marker is a CSRF/session boundary, never authorization.
let outstanding:CommandAttempt|null=null;
function current(){if(outstanding?.session!==sessionMarker())outstanding=null;return outstanding;}
/** Sends one specialty command. A lost answer is kept as "pending" and can only be repeated as it was, with the same id and content. */
export function useSpecialtyCommand(){
 const [pending,setPending]=useState<CommandAttempt|null>(()=>current());
 const [busy,setBusy]=useState(false);const running=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
  if(!pending)return;
  const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};
  window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);
 },[pending]);
 async function send<T>(route:string,body:object):Promise<Result<T>>{
  if(running.current)return {ok:false,error:"command_in_progress",status:409};
  const old=current();
  if(old&&(old.route!==route||old.body!==JSON.stringify(body)))return {ok:false,error:"command_outcome_unknown",status:409};
  const attempt=old??commandAttempt(route,body);outstanding=attempt;setPending(attempt);
  running.current=true;setBusy(true);
  try{
   const result=await api<T>("POST",route,{body,attempt});
   const unresolved=!result.ok&&(result.status===0||result.status>=500||result.status===408);
   if(!unresolved&&outstanding===attempt)outstanding=null;
   if(mounted.current)setPending(current());
   return result;
  }finally{running.current=false;if(mounted.current)setBusy(false);}
 }
 return {send,busy,pending,retry:<T,>()=>{
  const attempt=current();
  return attempt?send<T>(attempt.route,JSON.parse(attempt.body)):Promise.resolve<Result<T>>({ok:false,error:"session_changed",status:401});
 }};
}
