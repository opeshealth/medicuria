"use client";
/** Keeps the sign-in alive while the person works and covers the page when it ends or when somebody else signs in in this browser. Mounted by the app
 * shell and /locked. It asks the server for each renewal and grants nothing itself. */
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {LogIn,RotateCw} from "lucide-react";
import {csrfHeader} from "../../lib/clinical-bff";
import {SIGN_IN_ENDED,newPerson} from "../../lib/ui/forget-on-new-person";
import {ACTIVITY_EVENTS,LAST_USED_STORE,SCREEN_LOCK_ROUTE,idleDelay,idleLeft} from "./screen-lock.mjs";
import {LOOK_MS,USED_WITHIN_MINUTES,createKeeper,oneAtATime,sessionNotice,type SessionAnswer,type SessionNotice} from "./session-keeper.mjs";
import {READS_BACK} from "../../lib/steady-reads.mjs";
import {leaveForGood} from "./unsaved-text.ts";
import styles from "./app-shell.module.css";

const T={
 en:{ended:"Your sign-in has ended. What you typed is still on this page, but it is not saved. Sign in again in the new tab, then come back here.",again:"Sign in again (new tab)",
  who:"Checking who is signed in.",unknown:"It is not known who is signed in now, so this page stays covered. What was typed is kept for the person who typed it.",retry:"Try again",
  soon:(n:number)=>`Your sign-in ends in ${n} ${n===1?"minute":"minutes"}. Save your work, then sign in again.`},
 fr:{ended:"Votre connexion est terminée. Votre saisie est encore sur cette page, mais elle n’est pas enregistrée. Reconnectez-vous dans le nouvel onglet, puis revenez ici.",again:"Se reconnecter (nouvel onglet)",
  who:"Vérification de la personne connectée.",unknown:"On ne sait pas qui est connecté : cette page reste masquée. La saisie est gardée pour la personne qui l’a faite.",retry:"Réessayer",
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
 * sign-in in this browser the page is covered until the server has said that it is the same person; without an answer it stays covered.
 */
export function SessionKeeper({lang,person,tag,idleMs,locked,onTag}:{lang:"en"|"fr";person:string|null;tag:string|null;idleMs:number|null;locked:boolean;/** The same person signed in again: the tag of their new sign-in, so use of any of their tabs counts for the idle lock. */onTag?:(tag:string)=>void}){
 const [notice,setNotice]=useState<SessionNotice>({show:"none"});
 const [who,setWho]=useState<"look"|"unknown"|null>(null);
 const retry=useRef<()=>void>(()=>{}),box=useRef<HTMLDialogElement>(null);
 const at=useRef({person,tag,idleMs,locked,onTag});
 at.current={person,tag,idleMs,locked,onTag};
 useEffect(()=>{
  let used=Date.now(),live=true,covered=false,leaving=false,askedAt=0,mark=csrfHeader()["x-synq-ops-csrf"];
  /** The last answer that really came, with the sign-in it was asked under; null when none came. */
  let reply:{answer:SessionAnswer;under:string|undefined}|null=null;
  const tokenNow=()=>csrfHeader()["x-synq-ops-csrf"];
  // At once, before the next drawing: the whole document (also open windows) and the page itself.
  const cover=(on:boolean)=>{
   if(on&&!covered)setWho("look");else if(!on)setWho(null);
   covered=on;document.documentElement.toggleAttribute("data-who-unknown",on);
   const page=document.getElementById("app-content");if(page)page.style.visibility=on?"hidden":"";
  };
  /** Whether the person is working, in this tab or another of the same sign-in. Only a session in use is renewed, so an abandoned computer runs out. */
  const inUse=()=>{
   if(covered||at.current.locked)return true;
   let stored:string|null=null;try{stored=localStorage.getItem(LAST_USED_STORE);}catch{/* storage unavailable */}
   return idleLeft(Date.now(),at.current.idleMs??idleDelay(USED_WITHIN_MINUTES)!,used,stored,at.current.tag)>0;
  };
  // Somebody signed in in this browser since the last answer that named this person.
  const changed=()=>{const now=tokenNow();return !!at.current.person&&!!now&&now!==mark;};
  const show=(answer:SessionAnswer)=>{
   if(!live||leaving)return;
   const next=sessionNotice(answer,at.current.person);
   if(next.show==="reload"){leaving=true;cover(true);newPerson();window.setTimeout(again,50);
    // Still here: the browser did not read the page again. The cover then offers its button, which tries once more.
    window.setTimeout(()=>{if(live)setWho("unknown");},3000);return;}
   if(changed())cover(true);
   if(covered){
    // Only an answer that came, was asked under the sign-in the browser has now and names this person opens the page. A lost answer, a late one
    // from before the change, or nobody signed in: it stays covered.
    const now=tokenNow();
    if(!reply||reply.answer!==answer||!now||reply.under!==now||answer.state==="ended"||!answer.person||answer.person!==at.current.person){setWho("unknown");return;}
    mark=now;cover(false);
   }
   if(answer.state==="active"&&answer.tag&&answer.person===at.current.person&&answer.tag!==at.current.tag)at.current.onTag?.(answer.tag);
   setNotice(next);
   // The device slept and the sign-in goes on: what the lists could not read meanwhile is read now.
   if(answer.state==="active"&&answer.resumed)window.dispatchEvent(new Event(READS_BACK));
  };
  const ask=()=>oneAtATime(async()=>{
   reply=null;const under=tokenNow(),answer=await askSession();
   if(answer&&under===tokenNow())reply={answer,under};
   return answer;
  });
  const keeper=createKeeper({ask,inUse,show});
  const look=()=>void keeper.look();
  const touch=()=>{used=Date.now();look();};
  // Back on this tab, perhaps after signing in again in another one: ask at once.
  const back=()=>{if(document.visibilityState==="visible")void keeper.look(true);};
  const again=()=>leaveForGood(()=>window.location.reload());
  const askWho=async()=>{if(leaving){again();return;}askedAt=Date.now();await keeper.look(true);if(live&&covered&&!leaving&&!reply)setWho("unknown");};
  // A tab in the background covers itself too, so nothing is seen when it comes to the front; it asks once it is in front.
  const check=(event?:Event)=>{
   if(!live||leaving)return;
   if(changed()||covered)cover(true);
   if(covered&&document.visibilityState==="visible"&&(event||Date.now()-askedAt>=3000))void askWho();
  };
  retry.current=()=>void askWho();
  const cookies=(window as {cookieStore?:EventTarget}).cookieStore;
  // A browser that does not report a changed cookie is looked at more often, so a second window beside this one is covered at once as well.
  const watch=window.setInterval(()=>check(),cookies?1000:200);
  cookies?.addEventListener?.("change",check);
  document.addEventListener("visibilitychange",check);window.addEventListener("focus",check);window.addEventListener("pageshow",check);
  const refused=()=>void keeper.look(true);
  window.addEventListener(SIGN_IN_ENDED,refused);
  look();
  const timer=window.setInterval(look,LOOK_MS);
  for(const name of ACTIVITY_EVENTS)window.addEventListener(name,touch,{passive:true,capture:true});
  document.addEventListener("visibilitychange",back);
  return()=>{live=false;window.clearInterval(watch);cover(false);cookies?.removeEventListener?.("change",check);window.removeEventListener("pageshow",check);document.removeEventListener("visibilitychange",check);window.removeEventListener("focus",check);window.removeEventListener(SIGN_IN_ENDED,refused);window.clearInterval(timer);document.removeEventListener("visibilitychange",back);for(const name of ACTIVITY_EVENTS)window.removeEventListener(name,touch,{capture:true});};
 },[]);
 const covering=who!==null&&!locked;
 // In front of any window that was open on the page, so its buttons can be used.
 useLayoutEffect(()=>{const d=box.current;if(covering&&d&&!d.open){try{d.showModal();}catch{d.setAttribute("open","");}}},[covering]);
 if(covering)return <dialog ref={box} className={styles.whoCover} aria-label={T[lang].who} data-session-notice="who" onCancel={e=>e.preventDefault()}
  // Browsers let a second Escape close a window without asking: it opens again at once, or an empty page without a button would stay.
  onClose={()=>{const d=box.current;if(d?.isConnected&&!d.open)d.showModal();}}>
  <p role="status">{who==="look"?T[lang].who:T[lang].unknown}</p>
  {who==="unknown"&&<div>
   <button type="button" className="button-primary" data-who-retry onClick={()=>retry.current()}><RotateCw size={20} aria-hidden="true"/>{T[lang].retry}</button>
   <a className="button-secondary" href={"/login?lang="+lang} target="_blank" rel="noopener"><LogIn size={20} aria-hidden="true"/>{T[lang].again}</a>
  </div>}
 </dialog>;
 if(locked||notice.show==="none"||notice.show==="reload")return null;
 const t=T[lang];
 return <p role="alert" className={styles.sessionNotice} data-session-notice={notice.show}>
  {notice.show==="ended"?t.ended:notice.show==="soon"?t.soon(notice.minutes):null}
  {notice.show==="ended"&&<a href={"/login?lang="+lang} target="_blank" rel="noopener"><LogIn size={20} aria-hidden="true"/>{t.again}</a>}
 </p>;
}
