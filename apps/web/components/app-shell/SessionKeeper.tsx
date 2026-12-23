"use client";
import {useEffect,useRef,useState} from "react";
import {LogIn} from "lucide-react";
import {csrfHeader} from "../../lib/clinical-bff";
import {SIGN_IN_ENDED,newPerson} from "../../lib/ui/forget-on-new-person";
import {ACTIVITY_EVENTS,LAST_USED_STORE,SCREEN_LOCK_ROUTE,idleDelay,idleLeft} from "./screen-lock.mjs";
import {LOOK_MS,USED_WITHIN_MINUTES,createKeeper,oneAtATime,sessionNotice,type SessionAnswer,type SessionNotice} from "./session-keeper.mjs";
import styles from "./app-shell.module.css";

const T={
 en:{ended:"Your sign-in has ended. What you typed is still on this page, but it is not saved. Sign in again in the new tab, then come back here.",again:"Sign in again (new tab)",
  who:"Checking who is signed in.",
  soon:(n:number)=>`Your sign-in ends in ${n} ${n===1?"minute":"minutes"}. Save your work, then sign in again.`},
 fr:{ended:"Votre connexion est terminée. Votre saisie est encore sur cette page, mais elle n’est pas enregistrée. Reconnectez-vous dans le nouvel onglet, puis revenez ici.",again:"Se reconnecter (nouvel onglet)",
  who:"Vérification de la personne connectée.",
  soon:(n:number)=>`Votre connexion se termine dans ${n} ${n===1?"minute":"minutes"}. Enregistrez votre travail, puis reconnectez-vous.`},
} as const;

/** The server's answer to a renewal; null when none came. Without the readable form token the session cookies have already run out. */
export async function askSession():Promise<SessionAnswer|null>{
 const headers=csrfHeader();
 if(!headers["x-synq-ops-csrf"])return {state:"ended"};
 const stop=new AbortController(),timer=window.setTimeout(()=>stop.abort(),12000);
 try{
  const res=await fetch(SCREEN_LOCK_ROUTE,{method:"POST",credentials:"same-origin",cache:"no-store",signal:stop.signal,headers:{"Content-Type":"application/json",...headers},body:JSON.stringify({action:"renew"})});
  return res.ok?await res.json() as SessionAnswer:null;
 }catch{return null;}
 finally{window.clearTimeout(timer);}
}

/**
 * Keeps the sign-in while the person uses the screen, up to the hospital's longest sign-in, and says in words when it ends. Somebody who stops
 * using the screen is covered by the screen lock; behind the lock the sign-in is kept too, and only their own PIN opens it. The page is never
 * left or read again when the sign-in ends, so what was typed stays; only when another person has signed in is it read again. After any new
 * sign-in in this browser the page is covered until the server has said that it is the same person.
 */
export function SessionKeeper({lang,person,tag,idleMs,locked,onTag}:{lang:"en"|"fr";person:string|null;tag:string|null;idleMs:number|null;locked:boolean;/** The same person signed in again: the tag of their new sign-in, so use of any of their tabs counts for the idle lock. */onTag?:(tag:string)=>void}){
 const [notice,setNotice]=useState<SessionNotice>({show:"none"});
 const [asking,setAsking]=useState(false);
 const at=useRef({person,tag,idleMs,locked,onTag});
 at.current={person,tag,idleMs,locked,onTag};
 useEffect(()=>{
  let used=Date.now(),live=true,again=0,mark=csrfHeader()["x-synq-ops-csrf"];
  const cover=(on:boolean)=>{const page=document.getElementById("app-content");if(page)page.style.visibility=on?"hidden":"";setAsking(on);};
  const inUse=()=>{
   if(at.current.locked)return true;
   let stored:string|null=null;try{stored=localStorage.getItem(LAST_USED_STORE);}catch{/* storage unavailable */}
   return idleLeft(Date.now(),at.current.idleMs??idleDelay(USED_WITHIN_MINUTES)!,used,stored,at.current.tag)>0;
  };
  const show=(answer:SessionAnswer)=>{
   if(!live)return;
   const next=sessionNotice(answer,at.current.person);
   if(next.show==="reload"){cover(true);newPerson();window.setTimeout(()=>window.location.reload(),50);return;}
   mark=csrfHeader()["x-synq-ops-csrf"]||mark;window.clearTimeout(again);cover(false);
   if(answer.state==="active"&&answer.tag&&answer.person===at.current.person&&answer.tag!==at.current.tag)at.current.onTag?.(answer.tag);
   setNotice(next);
  };
  const keeper=createKeeper({ask:()=>oneAtATime(askSession),inUse,show});
  const look=()=>void keeper.look();
  const touch=()=>{used=Date.now();look();};
  // Back on this tab, perhaps after signing in again in another one: ask at once.
  const back=()=>{if(document.visibilityState==="visible")void keeper.look(true);};
  // Somebody signed in in this browser since the last answer: nothing typed here is shown before it is known who.
  const changed=()=>{const now=csrfHeader()["x-synq-ops-csrf"];return !!at.current.person&&!!now&&now!==mark;};
  const check=()=>{if(!live||document.visibilityState!=="visible"||!changed())return;cover(true);void keeper.look(true);window.clearTimeout(again);again=window.setTimeout(check,3000);};
  document.addEventListener("visibilitychange",check);window.addEventListener("focus",check);
  const refused=()=>void keeper.look(true);
  window.addEventListener(SIGN_IN_ENDED,refused);
  look();
  const timer=window.setInterval(look,LOOK_MS);
  for(const name of ACTIVITY_EVENTS)window.addEventListener(name,touch,{passive:true,capture:true});
  document.addEventListener("visibilitychange",back);
  return()=>{live=false;window.clearTimeout(again);cover(false);document.removeEventListener("visibilitychange",check);window.removeEventListener("focus",check);window.removeEventListener(SIGN_IN_ENDED,refused);window.clearInterval(timer);document.removeEventListener("visibilitychange",back);for(const name of ACTIVITY_EVENTS)window.removeEventListener(name,touch,{capture:true});};
 },[]);
 if(asking&&!locked)return <p role="status" className={styles.sessionNotice} data-session-notice="who">{T[lang].who}</p>;
 if(locked||notice.show==="none"||notice.show==="reload")return null;
 const t=T[lang];
 return <p role="alert" className={styles.sessionNotice} data-session-notice={notice.show}>
  {notice.show==="ended"?t.ended:notice.show==="soon"?t.soon(notice.minutes):null}
  {notice.show==="ended"&&<a href={"/login?lang="+lang} target="_blank" rel="noopener"><LogIn size={20} aria-hidden="true"/>{t.again}</a>}
 </p>;
}
