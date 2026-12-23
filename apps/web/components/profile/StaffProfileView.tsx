"use client";
import {useCallback,useEffect,useState} from "react";
import {Panel} from "../dashboards/kit";
import {call} from "../../lib/hr/client";
import type {Result} from "../../lib/hr/client";
import {COPY,CredentialBadge,day,expired,Facts,KIND_LABEL,LoadFailure,StatusBadge} from "./profile-ui";
import type {Contacts,Credential,Lang} from "./profile-ui";
import styles from "./profile.module.css";

type View={profile:Contacts|null;credentials:Credential[]};

/** What the person keeps about themselves, read-only for human resources. No salary: that stays on the employment record. */
export function StaffProfileView({id,lang}:{id:string;lang:Lang}){
 const t=COPY[lang];
 const [state,setState]=useState<Result<View>|null>(null);
 const [tick,setTick]=useState(0);
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{
  const control=new AbortController();
  void call<View>("GET","staff/"+id+"/profile",{signal:control.signal}).then(r=>{if(control.signal.aborted)return;
   // A reply cut on the way has no lists: it is "could not be read", never a crash that takes the unsaved employment form beside it down.
   setState(r.ok&&!Array.isArray(r.data?.credentials)?{ok:false,kind:"unavailable",status:r.status,code:"hr_unavailable",details:[]}:r);});
  return()=>control.abort();
 },[id,tick]);
 if(!state||!state.ok&&state.kind==="forbidden")return null;
 if(!state.ok)return <LoadFailure failure={state} lang={lang} onRetry={reload}/>;
 const p=state.data.profile;
 const join=(...v:(string|null|undefined)[])=>v.filter(Boolean).join(", ");
 return <>
  <Panel title={t.contacts} headingLevel={3}>
   {p?<Facts rows={[[t.preferredName,p.preferredName],[t.workPhone,p.workPhone],[t.personalPhone,p.personalPhone],[t.workEmail,p.workEmail],[t.personalEmail,p.personalEmail],
     [t.address,join(p.addressLine,p.city,p.region,p.country)],[t.emergency,join(p.emergencyName,p.emergencyRelationship,p.emergencyPhone)],
     [t.languages,join(...(p.languages??[]))],[t.points,join(...(p.consultationPoints??[]))]]}/>:<p>{t.notRecorded}</p>}
  </Panel>
  <Panel title={t.credentials} headingLevel={3}>
   {state.data.credentials.length===0?<p>{t.noCredentials}</p>:<ul className={styles.list}>{state.data.credentials.map(c=><li key={c.id} className={styles.item}>
    <div className={styles.head}><strong>{c.title}</strong><CredentialBadge c={c} lang={lang}/>{expired(c)&&<StatusBadge status={t.expired} lang={lang}/>}</div>
    <Facts rows={[[t.kind,KIND_LABEL[c.kind]?.[lang]],[t.number,c.number],[t.issuer,c.issuer],[t.issuedOn,day(c.issuedOn)],[t.expiresOn,day(c.expiresOn)],[t.documentRef,c.documentRef]]}/>
   </li>)}</ul>}
  </Panel>
 </>;
}
