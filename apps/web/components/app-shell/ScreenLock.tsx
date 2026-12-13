"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {Lock,LockOpen,LogOut} from "lucide-react";
import {csrfHeader} from "../../lib/clinical-bff";
import {SCREEN_LOCK_ROUTE,unlockAnswer} from "./screen-lock.mjs";
import styles from "./app-shell.module.css";

const T={
 en:{title:"Screen locked",kept:"Your work is kept. Patient details are hidden.",pin:"Your PIN",unlock:"Unlock",checking:"Checking…",notMe:"Not me: sign out",
  refused:"That PIN is not right. Try again.",signOut:"The screen cannot be unlocked. Sign in again.",unavailable:"Unlock is not available right now. Sign out and sign in again.",
  empty:"Type your PIN.",idle:(n:number)=>`The screen locks by itself after ${n} minutes without use (hospital setting).`,signedIn:"Signed in as"},
 fr:{title:"Écran verrouillé",kept:"Votre travail est conservé. Les données des patients sont masquées.",pin:"Votre code PIN",unlock:"Déverrouiller",checking:"Vérification…",notMe:"Ce n’est pas moi : se déconnecter",
  refused:"Ce code PIN n’est pas correct. Réessayez.",signOut:"L’écran ne peut pas être déverrouillé. Reconnectez-vous.",unavailable:"Le déverrouillage n’est pas disponible pour le moment. Déconnectez-vous puis reconnectez-vous.",
  empty:"Saisissez votre code PIN.",idle:(n:number)=>`L’écran se verrouille seul après ${n} minutes sans utilisation (paramètre de l’hôpital).`,signedIn:"Connecté en tant que"},
} as const;

/**
 * The lock screen of the doctor and nurse drawings (gate "lock"): it covers the whole shell, keeps the work underneath, and opens only
 * with the person's own PIN, checked by the staff sign-in service through the same-origin route. It cannot be dismissed: the only ways
 * out are the right PIN or signing out. The answer never says why a PIN was refused.
 */
export function ScreenLock({lang,personName,idleMinutes,onUnlocked,onSignedOut}:{lang:"en"|"fr";personName:string|null;idleMinutes:number|null;onUnlocked:()=>void;onSignedOut:()=>void}){
 const t=T[lang];
 const dialog=useRef<HTMLDialogElement>(null);
 const input=useRef<HTMLInputElement>(null);
 const [pin,setPin]=useState("");
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState<string|null>(null);
 const [ended,setEnded]=useState(false);
 useEffect(()=>{
  const d=dialog.current;
  if(d&&!d.open&&typeof d.showModal==="function")d.showModal();
  input.current?.focus();
  // Escape never closes the lock screen.
  const stay=(event:Event)=>event.preventDefault();
  d?.addEventListener("cancel",stay);
  return()=>d?.removeEventListener("cancel",stay);
 },[]);
 const signOut=async()=>{
  setBusy(true);
  try{await fetch(SCREEN_LOCK_ROUTE,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json",...csrfHeader()},body:JSON.stringify({action:"signout"})});}catch{/* the cookies expire with the session anyway */}
  onSignedOut();
 };
 const submit=async(event:FormEvent)=>{
  event.preventDefault();
  if(busy||ended)return;
  if(!pin){setMessage(t.empty);input.current?.focus();return;}
  setBusy(true);setMessage(null);
  let outcome:ReturnType<typeof unlockAnswer>="unavailable";
  try{
   const res=await fetch(SCREEN_LOCK_ROUTE,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json",...csrfHeader()},body:JSON.stringify({action:"unlock",pin})});
   outcome=unlockAnswer(res.status,await res.json().catch(()=>null));
  }catch{/* reported as unavailable */}
  setPin("");setBusy(false);
  if(outcome==="unlocked"){dialog.current?.close();onUnlocked();return;}
  if(outcome==="signOut"){setEnded(true);setMessage(t.signOut);return;}
  setMessage(outcome==="refused"?t.refused:t.unavailable);
  input.current?.focus();
 };
 return <dialog ref={dialog} className={styles.lockScreen} aria-labelledby="screen-lock-title" data-screen-lock>
  <div className={styles.lockBox}>
   <Lock size={32} aria-hidden="true" className={styles.lockIcon}/>
   <h2 id="screen-lock-title">{t.title}</h2>
   {personName&&<p className={styles.lockWho}><span className="visually-hidden">{t.signedIn} </span><strong>{personName}</strong></p>}
   <p className={styles.lockKept}>{t.kept}</p>
   {!ended&&<form onSubmit={submit} noValidate>
    <label htmlFor="screen-lock-pin">{t.pin}</label>
    <input ref={input} id="screen-lock-pin" name="pin" type="password" inputMode="numeric" autoComplete="off" value={pin} maxLength={256}
     onChange={event=>setPin(event.target.value)} aria-invalid={message===t.refused||message===t.empty||undefined} aria-describedby={message?"screen-lock-message":undefined} disabled={busy}/>
    <button type="submit" className={styles.lockPrimary} disabled={busy} data-screen-unlock><LockOpen size={20} aria-hidden="true"/>{busy?t.checking:t.unlock}</button>
   </form>}
   {message&&<p id="screen-lock-message" className={styles.lockMessage} role="alert">{message}</p>}
   <button type="button" className={styles.lockSecondary} onClick={()=>void signOut()} disabled={busy&&!ended} data-screen-lock-signout><LogOut size={20} aria-hidden="true"/>{t.notMe}</button>
   {idleMinutes&&<p className={styles.lockNote}>{t.idle(idleMinutes)}</p>}
  </div>
 </dialog>;
}
