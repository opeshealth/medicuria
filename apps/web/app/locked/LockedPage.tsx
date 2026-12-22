"use client";
import {useEffect,useState,type ComponentProps} from "react";
import {ScreenLock} from "../../components/app-shell/ScreenLock";
import {SessionKeeper} from "../../components/app-shell/SessionKeeper";
import {LAST_USED_STORE,LOCKED_MARKER,LOCK_CHANNEL,LOCK_NAME_STORE,SCREEN_LOCK_ROUTE,lockMarkerPresent} from "../../components/app-shell/screen-lock.mjs";

/** The lock screen on its own, after a refresh or in another tab. The right PIN gives the session back and the same address is read again. */
export function LockedPage({lang,hospital}:{lang:"en"|"fr";hospital:ComponentProps<typeof ScreenLock>["hospital"]}){
 const [name,setName]=useState<string|null>(null);
 const [idleMinutes,setIdleMinutes]=useState<number|null>(null);
 useEffect(()=>{
  try{setName(sessionStorage.getItem(LOCK_NAME_STORE));}catch{/* storage unavailable */}
  let live=true;
  fetch(SCREEN_LOCK_ROUTE,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).then(async res=>{
   if(!live)return;
   // No held session behind the lock (it ended): the same address again, so the server sends to the sign-in page and remembers where to return.
   if(res.status===401){document.cookie=LOCKED_MARKER+"=; Path=/; Max-Age=0; Secure";window.location.reload();return;}
   const body=res.ok?await res.json().catch(()=>null) as {idleMinutes?:number}|null:null;
   if(live&&Number.isInteger(body?.idleMinutes))setIdleMinutes(body!.idleMinutes!);
  }).catch(()=>{/* the lock stays */});
  // Unlocked or signed out in another tab: the server decides again what this address shows.
  const check=()=>{if(!lockMarkerPresent(document.cookie))window.location.reload();};
  const channel=typeof BroadcastChannel==="function"?new BroadcastChannel(LOCK_CHANNEL):null;
  channel?.addEventListener("message",check);
  window.addEventListener("focus",check);window.addEventListener("pageshow",check);
  return()=>{live=false;channel?.close();window.removeEventListener("focus",check);window.removeEventListener("pageshow",check);};
 },[]);
 const tell=(type:"unlocked"|"signedOut")=>{
  try{sessionStorage.removeItem(LOCK_NAME_STORE);}catch{/* storage unavailable */}
  // The tag of the sign-in that was locked: other tabs of that same sign-in open again with their typed work.
  let tag:string|null=null;
  try{const last=localStorage.getItem(LAST_USED_STORE);tag=last?last.slice(0,last.lastIndexOf(":")):null;}catch{/* storage unavailable */}
  if(typeof BroadcastChannel==="function"){const channel=new BroadcastChannel(LOCK_CHANNEL);channel.postMessage({type,tag});channel.close();}
 };
 return <main><SessionKeeper lang={lang} person={null} tag={null} idleMs={null} locked/><ScreenLock lang={lang} personName={name} idleMinutes={idleMinutes} hospital={hospital}
  onUnlocked={()=>{tell("unlocked");window.location.reload();}}
  onSignedOut={()=>{tell("signedOut");window.location.replace("/login");}}/></main>;
}
