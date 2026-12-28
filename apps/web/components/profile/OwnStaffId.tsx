"use client";
import {IdCard,KeyRound} from "lucide-react";
import {useEffect,useState} from "react";
import {parseOwnStaffId} from "../../lib/identity-and-access/sign-ins.mjs";
import {COPY} from "./profile-ui";
import type {Lang} from "./profile-ui";
import styles from "./profile.module.css";

/**
 * The person's own staff ID as the sign-in knows it, for a profile whose staff file is not linked to the account yet: nobody opens My profile
 * without finding their ID. The web server takes the person from the verified session; this page never names them. Without an answer, or for a
 * session without a staff sign-in, nothing is shown.
 */
export function OwnStaffId({lang}:{lang:Lang}){
 const [id,setId]=useState<string|null>(null);
 useEffect(()=>{
  const left=new AbortController();
  void fetch("/api/operations/auth/sign-ins",{cache:"no-store",credentials:"same-origin",signal:left.signal}).then(async r=>{if(r.ok){const own=parseOwnStaffId(await r.json());if(!left.signal.aborted)setId(own);}}).catch(()=>{/* shown when it can be read */});
  return()=>left.abort();
 },[]);
 return id?<section className={styles.identity} aria-label={COPY[lang].staffNumber} data-own-staff-id>
  <IdCard aria-hidden="true" className="icon-md"/>
  <div><p className={styles.staffId}>{COPY[lang].staffNumber}: {id}</p>
   {/* The PIN belongs to the sign-in, not to the staff file: it can be changed before the file is linked. */}
   <p><a className="button-secondary" href="/staff-signin/change-pin"><KeyRound aria-hidden="true"/>{COPY[lang].changePin}</a></p></div>
 </section>:null;
}
