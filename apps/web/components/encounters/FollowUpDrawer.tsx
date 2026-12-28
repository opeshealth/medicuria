"use client";
/** "Follow-up" from the consultation: the day and why, over the patient's page, saved with one press. The follow-up reaches the doctor's own list and
 * Reception, which gives the time (scheduling-core follow-ups, V100). The full booking page, with the waiting list and its identity check, stays one press away. */
import {useState} from "react";
import {PhoneInput} from "../ui/PhoneInput";
import {CalendarPlus,ExternalLink} from "lucide-react";
import {api,uuid} from "../../lib/scheduling/client";
import {addDays,refusalWords} from "../../lib/scheduling/diary";
import {facilityToday} from "../../lib/facility-profile";
import {DateInput} from "../ui/DateInput";
import {MoreDetails} from "../lab/MoreDetails";
import {Acts,Btn,Drawer,Field,cx,dayWords} from "../dashboards/doctor/drawn/Kit";
import {PatientTaskLink} from "./PatientTaskLink";

const T={
 en:{title:"Follow-up",date:"Date *",reason:"Why should the patient come back? *",phone:"Phone to call if missed",save:"Save follow-up",needDate:"Choose the date.",needWhy:"Write why the patient should come back.",needPhone:"Enter the phone number with digits only, without words.",
  soon:"Choose a day",days:[[7,"In 1 week"],[14,"In 2 weeks"],[28,"In 4 weeks"],[84,"In 12 weeks"]],done:"Follow-up saved for {d}. Reception sees it and gives the time.",full:"Book a time",
  lost:"The answer did not arrive. Press again: it is never recorded twice."},
 fr:{title:"Suivi",date:"Date *",reason:"Pourquoi le patient doit-il revenir\u00a0? *",phone:"Téléphone à appeler en cas d’absence",save:"Enregistrer le suivi",needDate:"Choisissez la date.",needWhy:"Indiquez pourquoi le patient doit revenir.",needPhone:"Saisissez le numéro de téléphone avec des chiffres uniquement, sans mots.",
  soon:"Choisir un jour",days:[[7,"Dans 1 semaine"],[14,"Dans 2 semaines"],[28,"Dans 4 semaines"],[84,"Dans 12 semaines"]],done:"Suivi enregistré pour {d}. L’accueil le voit et donne l’heure.",full:"Réserver une heure",
  lost:"La réponse n’est pas arrivée. Appuyez de nouveau\u00a0: ce n’est jamais enregistré deux fois."}
} as const;

/** What the appointment service accepts as a phone number (scheduling-core FollowUpStore). */
const PHONE=/^\+?[0-9 ()-]{6,32}$/;
export function FollowUpDrawer({patient,encounter,name,lang,onClose,onSaved}:{patient:string;encounter:string;name:string;lang:"en"|"fr";onClose:()=>void;onSaved?:()=>void}){
 const t=T[lang],today=facilityToday();
 const [date,setDate]=useState(""),[reason,setReason]=useState(""),[phone,setPhone]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState("");
 const save=async()=>{
  const why=reason.trim(),tel=phone.replace(/[./]/g," ").trim();
  if(!date){setError(t.needDate);return;}
  if(why.length<2){setError(t.needWhy);return;}
  // The service refuses such a number with "check the date and the reason", which does not say what is wrong.
  if(tel&&!PHONE.test(tel)){setError(t.needPhone);return;}
  if(busy||!uuid.test(patient))return;
  setBusy(true);setError("");
  // The scheduling client keeps the key of this exact request until a definite answer, so pressing again after a lost reply makes no second follow-up.
  const r=await api("POST","follow-ups",{body:{patientRef:patient.toLowerCase(),dueOn:date,reason:why,contactPhone:tel||null,waitlistId:null}});
  setBusy(false);
  if(!r.ok){setError(r.status===0||r.status>=500?t.lost:refusalWords(r.error,lang));return;}
  setDone(t.done.replace("{d}",dayWords(date,lang)));onSaved?.();
 };
 return <Drawer title={t.title+(name?" · "+name:"")} onClose={()=>{if(!busy)onClose();}} lang={lang}>
  {done?<p role="status">{done}</p>:<>
   <div role="group" aria-label={t.soon} className={cx.acts}>{t.days.map(([n,w])=><button key={n} type="button" className={"sm"+(date===addDays(today,n)?" p":"")} aria-pressed={date===addDays(today,n)} onClick={()=>setDate(addDays(today,n))}>{w}</button>)}</div>
   <Field id="cw-fu-date" label={t.date}><DateInput id="cw-fu-date" type="date" className="in" min={today} value={date} onChange={e=>setDate(e.target.value)}/></Field>
   <Field id="cw-fu-why" label={t.reason}><textarea id="cw-fu-why" className="in" rows={2} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></Field>
   <MoreDetails lang={lang}><Field id="cw-fu-phone" label={t.phone}><PhoneInput id="cw-fu-phone" className="in" lang={lang} maxLength={32} value={phone} onValueChange={setPhone}/></Field></MoreDetails>
   {error&&<p role="alert">{error}</p>}</>}
  <Acts>
   {!done&&<Btn primary icon={CalendarPlus} busy={busy} onClick={()=>void save()}>{t.save}</Btn>}
   <PatientTaskLink screen="M02-S02" patient={patient} encounter={encounter} className="sm"><ExternalLink className="icon-md" aria-hidden="true"/>{t.full}</PatientTaskLink>
  </Acts>
 </Drawer>;
}
