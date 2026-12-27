"use client";
import {useEffect,useId,useRef,useState} from "react";
import {Check,Clock,RotateCcw,ShieldAlert,Signature,TriangleAlert,X} from "lucide-react";
import {call} from "../../lib/privacy/client";
import {bff} from "../../lib/clinical-bff";
import {ageFrom,careConsentText,CHOICES,consentFailure,consentNotice,consentRequest,guardianProblem,type CareConsent,type ConsentNotice} from "../../lib/privacy/care-consent.mjs";
import {showTime} from "../../lib/facility-profile";
import {uuidV4} from "../../lib/uuid";
import styles from "./care-consent-notice.module.css";

/**
 * Consent for care of one patient, said in plain words where the record would open. Nothing is shown while it is read or when consent is recorded.
 * Those who may record it (reception, a nurse or a doctor with the patient) do so here; everyone else is told that reception can.
 * ageYears: the patient's age when the page knows it, else it is read from the register when the form opens: a child's consent names the parent or
 * guardian on every page (setting privacy.guardianUnderAge). An age that cannot be read never stops the consent; the form then says what to do for a child.
 * A patient who asked that the record is used for care only is said so to everyone who opens it; care is never stopped by it.
 * onStop: true while the record is closed for lack of consent. onSaved: the state changed, so the page reads the record again.
 */
export function CareConsentNotice({patientId,lang,source="RECEPTION",ageYears=null,onSaved,onStop}:{patientId:string;lang:"en"|"fr";source?:string;ageYears?:number|null;onSaved?:()=>void;onStop?:(stopped:boolean)=>void}){
 const t=careConsentText(lang),id=useId();
 const [tick,setTick]=useState(0),[notice,setNotice]=useState<ConsentNotice|null>(null),[open,setOpen]=useState(false);
 const [choice,setChoice]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState("");
 const [limited,setLimited]=useState(false),[underAge,setUnderAge]=useState(0),[giver,setGiver]=useState({name:"",link:""});
 const [found,setFound]=useState<{patient:string;age:number|null}|null>(null);
 const reading=ageYears===null&&found?.patient!==patientId,age=ageYears??(found?.patient===patientId?found.age:null);
 // One key per answer for this patient: trying again after a lost reply sends the same command and records one consent.
 const sent=useRef<{answer:string;key:string}|null>(null);
 useEffect(()=>{setOpen(false);setChoice("");setError("");setDone("");setLimited(false);setGiver({name:"",link:""});sent.current=null;},[patientId]);
 useEffect(()=>{let live=true;setNotice(null);
  void call<CareConsent>("GET","care-consents",{query:{subjectRef:patientId}}).then(r=>{if(!live)return;
   const n=consentNotice(r,patientId,lang,v=>showTime(v));setNotice(n);setLimited(r.ok&&r.data?.subjectRef===patientId&&!!r.data.useLimitedSince);onStop?.(n?.stops===true);});
  return()=>{live=false;};},[patientId,lang,tick]);   // eslint-disable-line react-hooks/exhaustive-deps
 // The age below which a guardian is named is read when the form opens; unread, the service still checks it.
 useEffect(()=>{if(!open)return;let live=true;void call<{guardianUnderAge?:number}>("GET","care-consents/settings").then(r=>{if(live&&r.ok)setUnderAge(r.data.guardianUnderAge??0);});return()=>{live=false;};},[open]);
 useEffect(()=>{if(!open||ageYears!==null)return;let live=true;
  const known=(value:number|null)=>{if(live)setFound(f=>f?.patient===patientId?f:{patient:patientId,age:value});};
  // The register is not waited for longer than this: the consent itself matters more than the age.
  const late=setTimeout(()=>known(null),5000);
  void bff<{dateOfBirth?:string|null;estimatedAgeYears?:number|null}>("registry","GET","read/"+patientId).then(r=>known(r.ok?ageFrom(r.data.dateOfBirth??null)??r.data.estimatedAgeYears??null:null));
  return()=>{live=false;clearTimeout(late);};},[open,ageYears,patientId]);
 async function save(){
  const who={ageYears:age,relativeName:giver.name,relationship:giver.link};
  const request=consentRequest(choice,patientId,{source,emergency:source==="EMERGENCY",...who});if(!request||busy||reading)return;
  const problem=guardianProblem(choice,{...who,underAge},lang);if(problem){setError(problem);return;}
  const answer=[patientId,choice,giver.name.trim(),giver.link.trim()].join("|");if(sent.current?.answer!==answer)sent.current={answer,key:uuidV4()};
  setBusy(true);setError("");
  const r=await call<CareConsent>("POST",request.route,{key:sent.current.key,body:request.body});
  setBusy(false);
  if(!r.ok){setError(consentFailure(r,lang));return;}
  sent.current=null;setOpen(false);setChoice("");setDone(choice==="given"||choice==="relative"?t.collected:"");setTick(n=>n+1);onSaved?.();
 }
 const only=limited?<p role="status" className={styles.note} data-use-limited><ShieldAlert aria-hidden="true"/><span>{t.limited}</span></p>:null;
 if(!notice||notice.quiet&&source!=="RECEPTION")return done||only?<>{only}{done&&<p role="status" className={styles.note}><Check aria-hidden="true"/><span>{done}</span></p>}</>:null;
 const Icon=notice.stops?TriangleAlert:Clock;
 return <>{only}<section className={styles.box} data-stops={notice.stops||undefined} data-care-consent={notice.state} aria-label={t.record}>
  <p className={styles.note} role={notice.stops?"alert":"status"}><Icon aria-hidden="true"/><span>{notice.text}</span></p>
  {notice.mayRecord&&!open&&<button type="button" className="button-primary" onClick={()=>setOpen(true)} data-record-consent><Signature aria-hidden="true"/><span>{t.record}</span></button>}
  {open&&<div className={styles.form}>
   <label htmlFor={id}>{t.title}</label>
   <select id={id} value={choice} disabled={busy} onChange={e=>{setChoice(e.target.value);setError("");}}><option value="">{t.choose}</option>{CHOICES.map(c=><option key={c} value={c}>{t[c]}</option>)}</select>
   {choice==="relative"&&<><label htmlFor={id+"-n"}>{t.guardianName}</label><input id={id+"-n"} value={giver.name} maxLength={160} autoComplete="off" disabled={busy} onChange={e=>{setGiver(g=>({...g,name:e.target.value}));setError("");}}/>
    <label htmlFor={id+"-l"}>{t.guardianLink}</label><input id={id+"-l"} value={giver.link} maxLength={80} autoComplete="off" disabled={busy} onChange={e=>{setGiver(g=>({...g,link:e.target.value}));setError("");}}/></>}
   {choice==="given"&&!reading&&age===null&&underAge>0&&<p className={styles.note} role="status"><ShieldAlert aria-hidden="true"/><span>{t.ageUnknown}</span></p>}
   {error&&<p className={styles.note} role="alert"><TriangleAlert aria-hidden="true"/><span>{error}</span></p>}
   <div className={styles.acts}><button type="button" className="button-secondary" disabled={busy} onClick={()=>{setOpen(false);setError("");}}><X aria-hidden="true"/><span>{t.cancel}</span></button>
    <button type="button" className="button-primary" disabled={!choice||busy||reading} aria-busy={busy||reading||undefined} onClick={()=>void save()} data-save-consent>{error?<RotateCcw aria-hidden="true"/>:<Check aria-hidden="true"/>}<span>{error?t.retry:t.save}</span></button></div>
  </div>}
 </section></>;
}
