"use client";
/** Screen lock over the whole application, opened by the app shell and by /locked. The PIN goes to the same-origin route
 * app/api/operations/auth/screen-lock and is checked by the staff sign-in service, never here. Only the right PIN or a sign-out ends it. */
import {useEffect,useRef,useState,type FormEvent} from "react";
import {Lock,LockOpen,LogIn,LogOut,UserRound} from "lucide-react";
import {csrfHeader} from "../../lib/clinical-bff";
import {SCREEN_LOCK_ROUTE,unlockAnswer} from "./screen-lock.mjs";
import {oneAtATime} from "./session-keeper.mjs";
import {Seal,WhiteSeal} from "../brand/Brand";
import {Dw2} from "../drawn/Dw2";
import {LoginAnatomy,LoginStatus} from "../../app/login/LoginAnatomy";
import {LOGIN_TEXT} from "../../app/login/login-text";
import "../../styles/gate.css";
import styles from "./app-shell.module.css";
import {facilityClockIn} from "../../lib/facility-format";
import {facilityZone} from "../../lib/facility-profile";

const T={
 en:{title:"Screen locked",kept:"Your work is kept. Patient details are hidden.",pin:"Your PIN",unlock:"Unlock",checking:"Checking.",notMe:"Not me: sign out",
  refused:"That PIN is not right. Try again.",signOut:"Your sign-in has ended, so the PIN cannot open this screen. Sign in again in the new tab, then come back here: your page opens as you left it. If somebody else signs in, what you typed is cleared.",signInAgain:"Sign in again (new tab)",unavailable:"Unlock is not available right now. Sign out and sign in again.",
  empty:"Type your PIN.",idle:(n:number)=>`The screen locks by itself after ${n} minutes without use (hospital setting).`,signedIn:"Signed in as",
  descriptor:"Integrated Hospital Information System",note:"Authorised staff only. Every access is recorded."},
 fr:{title:"Écran verrouillé",kept:"Votre travail est conservé. Les données des patients sont masquées.",pin:"Votre code PIN",unlock:"Déverrouiller",checking:"Vérification.",notMe:"Ce n’est pas moi : se déconnecter",
  refused:"Ce code PIN n’est pas correct. Réessayez.",signOut:"Votre connexion est terminée : le code PIN ne peut plus ouvrir cet écran. Reconnectez-vous dans le nouvel onglet, puis revenez ici : votre page s’ouvre telle que vous l’avez laissée. Si une autre personne se connecte, votre saisie est effacée.",signInAgain:"Se reconnecter (nouvel onglet)",unavailable:"Le déverrouillage n’est pas disponible pour le moment. Déconnectez-vous puis reconnectez-vous.",
  empty:"Saisissez votre code PIN.",idle:(n:number)=>`L’écran se verrouille seul après ${n} minutes sans utilisation (paramètre de l’hôpital).`,signedIn:"Connecté en tant que",
  descriptor:"Système d’information hospitalier intégré",note:"Réservé au personnel autorisé. Chaque accès est enregistré."},
} as const;

type Hospital={name?:string|null;city?:string|null;sealMediaType?:string|null;sealBase64?:string|null;address?:string|null;phone?:string|null};

/**
 * The lock screen of the doctor and nurse drawings (gate "lock"): it covers the whole shell, keeps the work underneath, and opens only
 * with the person’s own PIN, checked by the staff sign-in service through the same-origin route. It cannot be dismissed: the only ways
 * out are the right PIN or signing out. The answer never says why a PIN was refused.
 * The look is the drawing’s gate (class names gbrand, gform, gseal, gclock, gwho, gfield, gnote and sm are the drawing’s). The seal and
 * name are the hospital’s own facility settings, read by the shell once the person has signed in.
 */
export function ScreenLock({lang,personName,personJob,idleMinutes,hospital,sessionEnded=false,onUnlocked,onSignedOut}:{lang:"en"|"fr";personName:string|null;personJob?:string|null;idleMinutes:number|null;hospital?:Hospital;/** The held sign-in is over: no PIN opens the screen, the person signs in again. */sessionEnded?:boolean;onUnlocked:()=>void;onSignedOut:()=>void}){
 const t=T[lang],g=LOGIN_TEXT[lang];
 const dialog=useRef<HTMLDialogElement>(null);
 const input=useRef<HTMLInputElement>(null);
 /** True once the right PIN was accepted: only then may the dialog close. */
 const opened=useRef(false);
 const [pin,setPin]=useState("");
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState<string|null>(null);
 const [refusedForGood,setEnded]=useState(false);
 const ended=refusedForGood||sessionEnded;
 const [now,setNow]=useState<Date|null>(null);
 const [online,setOnline]=useState(true);
 useEffect(()=>{
  const read=()=>setOnline(navigator.onLine);read();
  window.addEventListener("online",read);window.addEventListener("offline",read);
  return()=>{window.removeEventListener("online",read);window.removeEventListener("offline",read)};
 },[]);
 useEffect(()=>{
  const d=dialog.current;
  if(d&&!d.open&&typeof d.showModal==="function")d.showModal();
  input.current?.focus();
  // Escape never closes the lock screen, also not a second Escape (browsers then close a dialog without asking): it opens again at once.
  const stay=(event:Event)=>event.preventDefault();
  d?.addEventListener("cancel",stay);
  if(!d)return;
  const outside=(target:EventTarget|null)=>!(target instanceof Node&&d.contains(target));
  // No shortcut of the page behind works (Ctrl+K and the like), and no key, click or focus reaches it.
  const keys=(event:KeyboardEvent)=>{
   const typed=event.getModifierState("AltGraph"),chord=!typed&&(event.ctrlKey||event.metaKey||event.altKey),letter=event.key.toLowerCase();
   const allowed=["a","c","v","x","z"].includes(letter)&&!event.altKey;
   if(event.key!=="Escape"&&!outside(event.target)&&(!chord||allowed))return;
   event.stopImmediatePropagation();
   // Moving on with Tab and reading the page again stay possible: a refresh shows the lock again.
   if(event.key!=="Tab"&&event.key!=="F5"&&!(chord&&letter==="r"))event.preventDefault();
  };
  const block=(event:Event)=>{if(outside(event.target)){event.stopImmediatePropagation();event.preventDefault();}};
  const focus=(event:FocusEvent)=>{if(outside(event.target)&&event.target!==document&&event.target!==window){event.stopImmediatePropagation();input.current?.focus();}};
  // A window that the page opens while it is locked would lie on top: the lock goes back to the top.
  const reopen=()=>{if(!opened.current&&d.isConnected&&!d.open){d.showModal();input.current?.focus();}};
  d.addEventListener("close",reopen);
  const onTop=()=>{
   const others=[...document.querySelectorAll<HTMLDialogElement>("dialog:modal")].filter(other=>other!==d);
   if(others.length===before)return;
   before=others.length;
   if(d.open)d.close();
   d.showModal();input.current?.focus();
  };
  let before=document.querySelectorAll("dialog:modal").length-1;
  const watch=new MutationObserver(onTop);
  watch.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:["open"]});
  window.addEventListener("keydown",keys,true);window.addEventListener("focusin",focus,true);
  const pointer=["pointerdown","mousedown","click","dblclick","contextmenu","touchstart"];
  for(const name of pointer)window.addEventListener(name,block,{capture:true,passive:false});
  return()=>{d.removeEventListener("cancel",stay);d.removeEventListener("close",reopen);watch.disconnect();window.removeEventListener("keydown",keys,true);window.removeEventListener("focusin",focus,true);
   for(const name of pointer)window.removeEventListener(name,block,{capture:true});};
 },[]);
 useEffect(()=>{
  setNow(new Date());
  const tick=window.setInterval(()=>setNow(new Date()),15000);
  return()=>window.clearInterval(tick);
 },[]);
 /** Ends the sign-in from the lock. The cover goes to the sign-in page also when the server does not answer. */
 const signOut=async()=>{
  setBusy(true);
  try{await oneAtATime(()=>fetch(SCREEN_LOCK_ROUTE,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json",...csrfHeader()},body:JSON.stringify({action:"signout"})}));}catch{/* the cookies expire with the session anyway */}
  onSignedOut();
 };
 /** Sends the PIN once and empties the field at once, whatever the answer. A refusal never says why. After too many refusals the server ends the sign-in
  * and only signing in again remains. */
 const submit=async(event:FormEvent)=>{
  event.preventDefault();
  if(busy||ended)return;
  if(!pin){setMessage(t.empty);input.current?.focus();return;}
  setBusy(true);setMessage(null);
  let outcome:ReturnType<typeof unlockAnswer>="unavailable";
  try{
   const res=await oneAtATime(()=>fetch(SCREEN_LOCK_ROUTE,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json",...csrfHeader()},body:JSON.stringify({action:"unlock",pin})}));
   outcome=unlockAnswer(res.status,await res.json().catch(()=>null));
  }catch{/* reported as unavailable */}
  setPin("");setBusy(false);
  if(outcome==="unlocked"){opened.current=true;dialog.current?.close();onUnlocked();return;}
  if(outcome==="signOut"){setEnded(true);setMessage(null);return;}
  setMessage(outcome==="refused"?t.refused:t.unavailable);
  input.current?.focus();
 };
 const locale=lang==="fr"?"fr-FR":"en-GB";
 return <dialog ref={dialog} className={styles.lockScreen} aria-labelledby="screen-lock-title" data-screen-lock>
  <Dw2>
   <div id="gate" className="gx">
    <LoginStatus online={online} onlineText={g.serverOnline} offlineText={g.serverOffline}/>
    <div className="gbrand">
     <div><Seal hospitalName={hospital?.name} city={hospital?.city} sealMediaType={hospital?.sealMediaType} sealBase64={hospital?.sealBase64} size={112} id="lock-seal" className="gseal"/></div>
     <div>
      <h1>{hospital?.name||"Medicuria"}</h1>
      <p>{t.descriptor}</p>
     </div>
     <LoginAnatomy locale={lang} labels={{hr:g.heartRate,bp:g.bloodPressure,temp:g.temperature,breath:g.breathing,only:g.illustration}}/>
     <div className="gfoot2">
      <span>{[hospital?.address,hospital?.phone].filter(Boolean).join(" · ")}</span>
      <span>{g.poweredBy} <b>Medicuria IHIS</b></span>
     </div>
    </div>
    <div className="gform">
     <WhiteSeal className="gx-white-seal" sealMediaType={hospital?.sealMediaType} sealBase64={hospital?.sealBase64}/>
     {now&&<>
      <p className="gclock" aria-hidden="true">{facilityClockIn(now,facilityZone())}</p>
      <p className="gsub" aria-hidden="true">{now.toLocaleDateString(locale,{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:facilityZone()??undefined})}</p>
     </>}
     <h2 id="screen-lock-title">{t.title}</h2>
     <p className="gsub">{t.kept}</p>
     {personName&&<div className="gwho"><span aria-hidden="true"><UserRound size={24}/></span><div><b><span className="visually-hidden">{t.signedIn} </span>{personName}</b>{personJob&&<small>{personJob}</small>}</div></div>}
     {!ended&&<form onSubmit={submit} noValidate>
      <label htmlFor="screen-lock-pin">{t.pin}<span className="gfield">
       <input ref={input} id="screen-lock-pin" name="pin" type="password" inputMode="numeric" autoComplete="off" className="in gx-pin" value={pin} maxLength={256}
        onChange={event=>setPin(event.target.value)} aria-invalid={message===t.refused||message===t.empty||undefined} aria-describedby={message?"screen-lock-message":undefined} disabled={busy}/>
       <Lock size={20} aria-hidden="true"/>
      </span></label>
      <button type="submit" className="sm p" disabled={busy} data-screen-unlock><LockOpen size={20} aria-hidden="true"/>{busy?t.checking:t.unlock}</button>
     </form>}
     {(ended||message)&&<p id="screen-lock-message" className="gx-msg" role="alert">{ended?t.signOut:message}</p>}
     {ended&&<a className="sm p" href={"/login?lang="+lang} target="_blank" rel="noopener" data-screen-lock-signin><LogIn size={20} aria-hidden="true"/>{t.signInAgain}</a>}
     <button type="button" className="sm gx-quiet" onClick={()=>void signOut()} disabled={busy&&!ended} data-screen-lock-signout><LogOut size={20} aria-hidden="true"/>{t.notMe}</button>
     {idleMinutes&&<small className="gx-note">{t.idle(idleMinutes)}</small>}
     <p className="gnote">{t.note}</p>
    </div>
   </div>
  </Dw2>
 </dialog>;
}
