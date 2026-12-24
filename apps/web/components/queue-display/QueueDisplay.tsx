"use client";
/**
 * The screen in the waiting room: which number is called to which door (drawing 4, "Waiting room screen"). It reads the calls of one point from the
 * triage service, speaks them, and never shows a name.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {DoorOpen,History,LogIn,RefreshCw,Users,Volume2,VolumeX} from "lucide-react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {showTime} from "../../lib/facility-profile";
import {callText,readDisplay,speechText,toAnnounce} from "../../lib/queue-calls/queue-call-text.mjs";
import {ticketNo} from "../../lib/consultation/ticket-no";
import styles from "./queue-display.module.css";

type Lang="en"|"fr";
type Called={callId:string;queueNumber:number;door:string|null;outcome:"CALLED"|"RECALLED";stage:"TRIAGE"|"CONSULTATION"|"LABORATORY";calledAt:string};
type Board={point:{pointId:string;nameEn:string;nameFr:string;door:string|null;active:boolean};called:Called[];waiting:number[];waitingWithoutNumber:number;earlier:number[]};
// Section words as drawn (docs/drawings/4-reception.html, Waiting room screen): "Now calling · Appel en cours", "Next · Suivants",
// "Earlier · Déjà appelés" (the numbers already called today, from the server's `earlier` list; how many is facility setting m03.queueDisplay.earlierCount).
const TEXT={
 en:{title:"Waiting room",now:"Now calling",none:"Nobody is being called right now.",waiting:"Next",noWaiting:"Nobody is waiting.",number:"Number",door:"Door",
  noDoor:"Door not set",unnumbered:"waiting without a number",loading:"Loading the queue…",failed:"The queue could not be read. This screen may be out of date.",
  signIn:"Sign in with the display account to show this queue.",denied:"This account cannot show this consultation point.",missing:"Open this screen from the waiting-room display link of a consultation point.",
  retry:"Try again",voiceOn:"Turn voice on",voiceOff:"Turn voice off",voiceNone:"This browser cannot speak; numbers are shown only.",inactive:"This point is closed.",updated:"Updated",earlier:"Earlier",noEarlier:"No number called yet today."},
 fr:{title:"Salle d’attente",now:"Appel en cours",none:"Personne n’est appelé pour le moment.",waiting:"Suivants",noWaiting:"Personne n’attend.",number:"Numéro",door:"Porte",
  noDoor:"Porte non définie",unnumbered:"en attente sans numéro",loading:"Chargement de la file…",failed:"La file n’a pas pu être lue. Cet écran peut être périmé.",
  signIn:"Connectez-vous avec le compte d’affichage pour montrer cette file.",denied:"Ce compte ne peut pas afficher ce point de consultation.",missing:"Ouvrez cet écran depuis le lien d’affichage de la salle d’attente d’un point de consultation.",
  retry:"Réessayer",voiceOn:"Activer la voix",voiceOff:"Couper la voix",voiceNone:"Ce navigateur ne peut pas parler ; les numéros sont seulement affichés.",inactive:"Ce point est fermé.",updated:"Mis à jour à",earlier:"Déjà appelés",noEarlier:"Aucun numéro appelé aujourd’hui."}
} as const;

/**
 * The public waiting-room screen of one consultation point: the numbers being called and the door to go to, large, and the numbers still waiting.
 * No name and no patient id ever reach this screen. A new call is spoken with the browser's own speech synthesis in the chosen languages, once
 * someone has turned the voice on (browsers refuse speech before a tap).
 */
export function QueueDisplay({lang,pointId,voices}:{lang:Lang;pointId:string|null;voices:Lang[]}){
 const t=TEXT[lang];
 const [board,setBoard]=useState<Board|null>(null),[state,setState]=useState<"loading"|"ready"|"failed"|"signin"|"denied">("loading"),[stale,setStale]=useState(false);
 const [at,setAt]=useState<Date|null>(null),[voice,setVoice]=useState(false);
 // Known only in the browser (null until then), so the server and the first client render agree.
 const [speech,setSpeech]=useState<boolean|null>(null);
 useEffect(()=>{setSpeech("speechSynthesis" in window);},[]);
 const canSpeak=speech===true;
 const seen=useRef(new Set<string>()),first=useRef(true),voiceOn=useRef(false);
 voiceOn.current=voice;
 const speak=useCallback((calls:Called[])=>{
  if(!voiceOn.current||!canSpeak)return;
  for(const c of calls)for(const l of voices){
   const said=speechText(l,c);if(!said)continue;
   const u=new SpeechSynthesisUtterance(said);u.lang=l==="fr"?"fr-FR":"en-GB";u.rate=.9;
   window.speechSynthesis.speak(u);
  }
 },[canSpeak,voices]);
 const load=useCallback(async()=>{
  if(!pointId)return;
  try{
   const r=await fetch("/api/clinical/triage/queue-calls/display/"+pointId,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   if(r.status===401){setState("signin");return;}
   if(r.status===403||r.status===404){setState("denied");return;}
   const v=r.status===200?readDisplay(await r.json()) as Board|null:null;
   if(!v){setStale(true);setState(s=>s==="ready"?s:"failed");return;}
   speak(toAnnounce(seen.current,v.called,first.current) as Called[]);
   first.current=false;
   setBoard(v);setState("ready");setStale(false);setAt(new Date());
  }catch{setStale(true);setState(s=>s==="ready"?s:"failed");}
 },[pointId,speak]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,Boolean(pointId)&&state!=="signin"&&state!=="denied",5_000);
 useEffect(()=>()=>{if(canSpeak)window.speechSynthesis.cancel();},[canSpeak]);

 if(!pointId)return <p className={styles.notice} role="alert">{t.missing}</p>;
 if(state==="signin")return <p className={styles.notice} role="alert"><LogIn aria-hidden="true"/>{t.signIn} <a href={"/login?lang="+lang}>{lang==="fr"?"Connexion":"Sign in"}</a></p>;
 if(state==="denied")return <p className={styles.notice} role="alert">{t.denied}</p>;
 if(state==="loading")return <p className={styles.notice} role="status">{t.loading}</p>;
 if(state==="failed"||!board)return <p className={styles.notice} role="alert">{t.failed} <button type="button" onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button></p>;
 const name=lang==="fr"?board.point.nameFr:board.point.nameEn;
 const [latest,...stillCalled]=board.called;
 return <div className={styles.board}>
  <div className={styles.top}>
   <h1>{t.title} · {name}</h1>
   {speech===null?null:canSpeak?<button type="button" onClick={()=>{setVoice(v=>!v);if(voice)window.speechSynthesis.cancel();}}>{voice?<VolumeX aria-hidden="true"/>:<Volume2 aria-hidden="true"/>}{voice?t.voiceOff:t.voiceOn}</button>
    :<p className={styles.meta}>{t.voiceNone}</p>}
  </div>
  {!board.point.active&&<p className={styles.notice} role="status">{t.inactive}</p>}
  {stale&&<p className={styles.notice} role="alert">{t.failed}</p>}
  <section aria-labelledby="qd-now" className={styles.now}>
   <h2 id="qd-now">{t.now}</h2>
   {/* Polite live region: a screen reader hears each new call once, the same words the voice says. */}
   <div aria-live="polite" aria-atomic="true">
    {latest?<div className={styles.current}>
     <p className={styles.label}>{t.number}</p><p className={styles.number}>{ticketNo(latest.queueNumber)}</p>
     <p className={styles.door}><DoorOpen aria-hidden="true"/>{latest.stage==="LABORATORY"?(lang==="fr"?"Laboratoire":"Laboratory"):latest.door?t.door+" "+latest.door:t.noDoor}</p>
     <p className={styles.sr}>{callText(lang,latest)}</p>
    </div>:<p className={styles.meta}>{t.none}</p>}
   </div>
   {stillCalled.length>0&&<ul className={styles.earlier}>{stillCalled.map(c=><li key={c.callId}><span className={styles.small}>{ticketNo(c.queueNumber)}</span><span><DoorOpen aria-hidden="true"/>{c.stage==="LABORATORY"?(lang==="fr"?"Laboratoire":"Laboratory"):c.door?t.door+" "+c.door:t.noDoor}</span></li>)}</ul>}
  </section>
  <section aria-labelledby="qd-waiting" className={styles.waiting}>
   <h2 id="qd-waiting"><Users aria-hidden="true"/>{t.waiting}</h2>
   {board.waiting.length===0&&board.waitingWithoutNumber===0?<p className={styles.meta}>{t.noWaiting}</p>:
    <ul className={styles.numbers}>{board.waiting.map(n=><li key={n}>{ticketNo(n)}</li>)}</ul>}
   {board.waitingWithoutNumber>0&&<p className={styles.meta}>+{board.waitingWithoutNumber} {t.unnumbered}</p>}
   {/* Drawn as one muted line under "Next": "Earlier · Déjà appelés: 23 · 22 · 21", or a dash when nobody was called yet today.
       A real list for screen readers; the dots between numbers are decoration only. */}
   <div className={styles.earlierLine}>
    <h3 id="qd-earlier"><History aria-hidden="true"/>{t.earlier}</h3>
    {board.earlier.length===0?<p className={styles.meta}><span aria-hidden="true">—</span><span className={styles.sr}>{t.noEarlier}</span></p>:
     <ul aria-labelledby="qd-earlier">{board.earlier.map((n,i)=><li key={n}>{i>0&&<span aria-hidden="true">·</span>}{ticketNo(n)}</li>)}</ul>}
   </div>
  </section>
  {at&&<p className={styles.meta}>{t.updated} {showTime(at.toISOString())}</p>}
 </div>;
}
