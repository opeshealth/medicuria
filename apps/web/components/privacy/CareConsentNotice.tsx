"use client";
import {useEffect,useId,useRef,useState} from "react";
import {Check,Clock,RotateCcw,Signature,TriangleAlert,X} from "lucide-react";
import {call} from "../../lib/privacy/client";
import {careConsentText,CHOICES,consentFailure,consentNotice,consentRequest,type CareConsent,type ConsentNotice} from "../../lib/privacy/care-consent.mjs";
import {showTime} from "../../lib/facility-profile";
import {uuidV4} from "../../lib/uuid";
import styles from "./care-consent-notice.module.css";

/**
 * Consent for care of one patient, said in plain words where the record would open. Nothing is shown while it is read or when consent is recorded.
 * Those who may record it (reception, a nurse or a doctor with the patient) do so here; everyone else is told that reception can.
 * onStop: true while the record is closed for lack of consent. onSaved: the state changed, so the page reads the record again.
 */
export function CareConsentNotice({patientId,lang,source="RECEPTION",onSaved,onStop}:{patientId:string;lang:"en"|"fr";source?:string;onSaved?:()=>void;onStop?:(stopped:boolean)=>void}){
 const t=careConsentText(lang),id=useId();
 const [tick,setTick]=useState(0),[notice,setNotice]=useState<ConsentNotice|null>(null),[open,setOpen]=useState(false);
 const [choice,setChoice]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState("");
 // One key per answer for this patient: trying again after a lost reply sends the same command and records one consent.
 const sent=useRef<{answer:string;key:string}|null>(null);
 useEffect(()=>{setOpen(false);setChoice("");setError("");setDone("");sent.current=null;},[patientId]);
 useEffect(()=>{let live=true;setNotice(null);
  void call<CareConsent>("GET","care-consents",{query:{subjectRef:patientId}}).then(r=>{if(!live)return;
   const n=consentNotice(r,patientId,lang,v=>showTime(v));setNotice(n);onStop?.(n?.stops===true);});
  return()=>{live=false;};},[patientId,lang,tick]);   // eslint-disable-line react-hooks/exhaustive-deps
 async function save(){
  const request=consentRequest(choice,patientId,{source,emergency:source==="EMERGENCY"});if(!request||busy)return;
  const answer=patientId+"|"+choice;if(sent.current?.answer!==answer)sent.current={answer,key:uuidV4()};
  setBusy(true);setError("");
  const r=await call<CareConsent>("POST",request.route,{key:sent.current.key,body:request.body});
  setBusy(false);
  if(!r.ok){setError(consentFailure(r,lang));return;}
  sent.current=null;setOpen(false);setChoice("");setDone(choice==="given"||choice==="relative"?t.collected:"");setTick(n=>n+1);onSaved?.();
 }
 if(!notice||notice.quiet&&source!=="RECEPTION")return done?<p role="status" className={styles.note}><Check aria-hidden="true"/><span>{done}</span></p>:null;
 const Icon=notice.stops?TriangleAlert:Clock;
 return <section className={styles.box} data-stops={notice.stops||undefined} data-care-consent={notice.state} aria-label={t.record}>
  <p className={styles.note} role={notice.stops?"alert":"status"}><Icon aria-hidden="true"/><span>{notice.text}</span></p>
  {notice.mayRecord&&!open&&<button type="button" className="button-primary" onClick={()=>setOpen(true)} data-record-consent><Signature aria-hidden="true"/><span>{t.record}</span></button>}
  {open&&<div className={styles.form}>
   <label htmlFor={id}>{t.title}</label>
   <select id={id} value={choice} disabled={busy} onChange={e=>{setChoice(e.target.value);setError("");}}><option value="">{t.choose}</option>{CHOICES.map(c=><option key={c} value={c}>{t[c]}</option>)}</select>
   {error&&<p className={styles.note} role="alert"><TriangleAlert aria-hidden="true"/><span>{error}</span></p>}
   <div className={styles.acts}><button type="button" className="button-secondary" disabled={busy} onClick={()=>{setOpen(false);setError("");}}><X aria-hidden="true"/><span>{t.cancel}</span></button>
    <button type="button" className="button-primary" disabled={!choice||busy} aria-busy={busy||undefined} onClick={()=>void save()} data-save-consent>{error?<RotateCcw aria-hidden="true"/>:<Check aria-hidden="true"/>}<span>{error?t.retry:t.save}</span></button></div>
  </div>}
 </section>;
}
