"use client";
/** Arrivals that wait for staff: confirm who the person is and place them in the queue. */
import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import {PhoneInput} from "../ui/PhoneInput";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {Ban,Check,IdCard,RefreshCw,Ticket,UserPlus,X} from "lucide-react";
import {Field,FormActions,FormError,FormSection,InFrontDialog,RequiredNote} from "../dashboards/kit";
import {PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import actions from "../shared-pickers/actions.module.css";
import {serverMessage} from "../../lib/clinical/server-message";
import {csrfHeader} from "../../lib/clinical-bff";
import {uuidV4} from "../../lib/uuid";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {arrivalStage} from "../../lib/consultation/arrivals.mjs";
import {doctorRoomsFirst,roomLabel,roomWarning} from "../../lib/consultation-rooms.mjs";
import styles from "./arrivals.module.css";

type Lang="en"|"fr";
type Point={pointId:string;nameEn:string;nameFr:string;department:string;doctorAssigned?:boolean};
type Answer={questionId:string;promptEn:string;promptFr:string;value:string;valueEn?:string;valueFr?:string};
type Arrival={arrivalId:string;pointId:string;pointNameEn:string;pointNameFr:string;queueNumber:number;channel:"SELF"|"GATE"|"TRIAGE"|"APPOINTMENT";identified:boolean;patientId:string|null;
 declaredName:string|null;declaredPhone:string|null;language:string;answers:Answer[];state:string;admission:string|null;queueState:string|null;revision:number;recordedAt:string;bookingReason?:string|null};
type Day={serviceDay:string;arrivals:Arrival[];truncated:boolean;points:Point[];canRegister:boolean;canIdentify:boolean};
type Reply<T>={ok:true;status:number;data:T}|{ok:false;status:number;error:string};
const BASE="/api/clinical/triage/arrivals";

async function call<T>(path:string,body?:unknown):Promise<Reply<T>>{
 try{
  const res=await fetch(BASE+path,{method:body?"POST":"GET",cache:"no-store",credentials:"same-origin",
   headers:{Accept:"application/json",...(body?{"Content-Type":"application/json",...csrfHeader()}:{})},body:body?JSON.stringify(body):undefined});
  const value=await res.json() as {code?:unknown};
  return res.ok?{ok:true,status:res.status,data:value as T}:{ok:false,status:res.status,error:String(value.code??"")};
 }catch{return {ok:false,status:0,error:""};}
}

const TEXT={
 en:{title:"Arrivals and queue numbers",loading:"Loading today’s arrivals…",failed:"Today’s arrivals could not be loaded.",retry:"Retry",denied:"Your role cannot see arrivals.",
  none:"No arrivals yet today.",truncated:"Only the first 500 arrivals are shown.",register:"Register an arrival",point:"Consultation point",choosePoint:"Choose the point…",
  patient:"Registered patient",patientHint:"Search the patient register. Leave empty if the person is not registered yet: give their name below and confirm the identity later.",
  name:"Name given by the person",phone:"Phone number",submit:"Give a queue number",busy:"Registering…",pointMissing:"Choose the consultation point.",nameMissing:"Choose the patient or enter the name.",
  given:"Queue number given",number:"No.",who:"Person",how:"Registered by",stage:"Stage",answers:"Answers",
  SELF:"Self (QR code)",GATE:"Desk",TRIAGE:"Triage",APPOINTMENT:"Appointment",
  IDENTITY:"Identity to confirm",REGISTERED:"Registered",AWAITING_TRIAGE:"Waiting for triage",AWAITING_VITALS:"Waiting for vital signs",AWAITING_PAYMENT:"Waiting for payment",
  WAITING:"In the queue",CALLED:"Called",IN_CONSULTATION:"In consultation",COMPLETED:"Seen",REMOVED:"Left the queue",CANCELLED:"Cancelled",
  outside:"Identified patient (outside your care scope)",identify:"Confirm identity",identifyTitle:"Confirm who this person is",identifyBody:"Choose the registered patient this ticket belongs to. The ticket keeps its number and joins the queue.",
  confirm:"Confirm",cancel:"Cancel ticket",cancelTitle:"Cancel this ticket",reason:"Reason",reasonMissing:"Give the reason.",close:"Close",
  stale:"Someone changed this ticket. The list has been read again.",already:"This patient already holds a ticket at this point today.",inactive:"This point is closed.",
  scope:"This patient is not available to you.",forbidden:"Your role cannot do this.",unknown:"Not confirmed. Try again: nothing is recorded twice.",queueNote:"Queue",held:"The queue gate answered: "},
 fr:{title:"Arrivées et numéros de passage",loading:"Chargement des arrivées du jour…",failed:"Les arrivées du jour n’ont pas pu être chargées.",retry:"Réessayer",denied:"Votre rôle ne permet pas de voir les arrivées.",
  none:"Aucune arrivée aujourd’hui.",truncated:"Seules les 500 premières arrivées sont affichées.",register:"Enregistrer une arrivée",point:"Point de consultation",choosePoint:"Choisir le point…",
  patient:"Patient enregistré",patientHint:"Recherchez dans le registre des patients. Laissez vide si la personne n’est pas encore enregistrée : saisissez son nom ci-dessous et confirmez l’identité plus tard.",
  name:"Nom donné par la personne",phone:"Numéro de téléphone",submit:"Donner un numéro de passage",busy:"Enregistrement…",pointMissing:"Choisissez le point de consultation.",nameMissing:"Choisissez le patient ou saisissez le nom.",
  given:"Numéro de passage donné",number:"N°",who:"Personne",how:"Enregistré par",stage:"Étape",answers:"Réponses",
  SELF:"Lui-même (code QR)",GATE:"Guichet",TRIAGE:"Triage",APPOINTMENT:"Rendez-vous",
  IDENTITY:"Identité à confirmer",REGISTERED:"Enregistré",AWAITING_TRIAGE:"En attente du triage",AWAITING_VITALS:"En attente des signes vitaux",AWAITING_PAYMENT:"En attente du paiement",
  WAITING:"Dans la file",CALLED:"Appelé",IN_CONSULTATION:"En consultation",COMPLETED:"Vu",REMOVED:"Sorti de la file",CANCELLED:"Annulé",
  outside:"Patient identifié (hors de votre périmètre de soins)",identify:"Confirmer l’identité",identifyTitle:"Confirmer l’identité de cette personne",identifyBody:"Choisissez le patient enregistré à qui appartient ce ticket. Le ticket garde son numéro et rejoint la file.",
  confirm:"Confirmer",cancel:"Annuler le ticket",cancelTitle:"Annuler ce ticket",reason:"Motif",reasonMissing:"Indiquez le motif.",close:"Fermer",
  stale:"Quelqu’un a modifié ce ticket. La liste a été relue.",already:"Ce patient a déjà un ticket à ce point aujourd’hui.",inactive:"Ce point est fermé.",
  scope:"Ce patient ne vous est pas accessible.",forbidden:"Votre rôle ne permet pas cette action.",unknown:"Non confirmé. Réessayez : rien n’est enregistré deux fois.",queueNote:"File",held:"Réponse de la file : "}
} as const;
type T=(typeof TEXT)["en"]|(typeof TEXT)["fr"];
function refusal(t:T,r:{status:number;error:string}){
 return r.error==="patient_deceased"?serverMessage("patient_deceased",t===TEXT.fr?"fr":"en"):r.error==="stale_revision"?t.stale:r.error==="already_arrived"?t.already:r.error==="point_inactive"?t.inactive:r.status===404?t.scope:r.status===403?t.forbidden:t.unknown;
}

/**
 * The day's arrivals at the consultation points with their queue numbers, for the gate and the triage desk. Self-registered (QR code) and
 * staff-registered people are listed together in number order; once their identity is confirmed they pass the same queue gate.
 */
export function ArrivalDesk({lang,titled=true,hideWhenDenied=false}:{lang:Lang;titled?:boolean;hideWhenDenied?:boolean}){
 useFacilityProfile();
 const t=TEXT[lang];
 const [day,setDay]=useState<Day|"failed"|"denied"|null>(null);
 const read=useCallback(async()=>{
  const r=await call<Day>("");
  setDay(r.ok?r.data:r.status===403||r.status===404?"denied":"failed");
 },[]);
 useEffect(()=>{void read();},[read]);
 useAutoRefresh(read,true,15000);
 const data=day&&typeof day==="object"?day:null;
 const who=usePatientIdentities(data?data.arrivals.flatMap(a=>a.patientId?[a.patientId]:[]):[]);
 // On a shared page (the gate) a role without arrival rights sees nothing rather than a refusal.
 if(hideWhenDenied&&day==="denied")return null;
 return <section className={styles.desk} aria-labelledby="arrival-desk-title">
  <div className={styles.head}>
   {titled?<h2 id="arrival-desk-title"><Ticket className="icon-md" aria-hidden="true"/>{t.title}</h2>:<span id="arrival-desk-title" className="visually-hidden">{t.title}</span>}
   <button type="button" className={actions.secondary} onClick={()=>void read()}><RefreshCw className="icon-sm" aria-hidden="true"/>{t.retry}</button>
  </div>
  {day===null&&<p role="status">{t.loading}</p>}
  {day==="denied"&&<p>{t.denied}</p>}
  {day==="failed"&&<FormError message={t.failed}/>}
  {data&&<>
   {data.canRegister&&<RegisterForm lang={lang} points={data.points} canPickPatient={data.canIdentify} onDone={read}/>}
   {data.arrivals.length===0?<p>{t.none}</p>:<ul className={styles.list}>{data.arrivals.map(a=><li key={a.arrivalId} className={styles.row}>
    <ArrivalRow lang={lang} arrival={a} label={a.patientId?patientLabel(who[a.patientId],lang):a.identified?t.outside:a.declaredName??""} canIdentify={data.canIdentify} canCancel={data.canRegister} onDone={read}/></li>)}</ul>}
   {data.truncated&&<p>{t.truncated}</p>}
  </>}
 </section>;
}

/** Adds a person who came to the desk to a consultation point, as a known patient or by name only. The command id is dropped on every edit and kept on
 * a retry, so one arrival gets one queue number. */
function RegisterForm({lang,points,canPickPatient,onDone}:{lang:Lang;points:Point[];canPickPatient:boolean;onDone:()=>Promise<void>}){
 const t=TEXT[lang];
 const command=useRef<string|null>(null);
 const [point,setPoint]=useState(""),[patient,setPatient]=useState(""),[name,setName]=useState(""),[phone,setPhone]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[bad,setBad]=useState<"point"|"name"|null>(null),[given,setGiven]=useState<number|null>(null);
 const edit=(f:()=>void)=>{f();command.current=null;setError("");setGiven(null);};
 async function submit(e:FormEvent){
  e.preventDefault();
  if(busy)return;
  if(!point){setBad("point");setError(t.pointMissing);return;}
  if(!patient&&!name.trim()){setBad("name");setError(t.nameMissing);return;}
  setBad(null);setBusy(true);setError("");
  command.current=command.current??uuidV4();
  const r=await call<{queueNumber:number;created:boolean}>("",{commandId:command.current,pointId:point,...(patient?{patientId:patient}:{name:name.trim()}),...(phone.trim()?{phone:phone.trim()}:{}),language:lang});
  setBusy(false);
  if(r.ok){command.current=null;setGiven(r.data.queueNumber);setPatient("");setName("");setPhone("");await onDone();return;}
  setError(refusal(t,r));
 }
 const rooms=doctorRoomsFirst(points),warning=roomWarning(rooms,point,lang);
 return <form className="form-stack" noValidate onSubmit={e=>void submit(e)}>
  <RequiredNote lang={lang}/>
  <FormSection legend={t.register} columns={2}>
   <Field label={t.point} lang={lang} required error={bad==="point"?t.pointMissing:null}>
    <select id="arrival-point" value={point} required onChange={e=>edit(()=>setPoint(e.target.value))}>
     <option value="">{t.choosePoint}</option>
     {rooms.map(p=><option key={p.pointId} value={p.pointId}>{roomLabel(p,lang)+(p.department?" · "+p.department:"")}</option>)}
    </select></Field>
   {warning&&<p className={"form-note "+styles.wide} role="status" data-room-without-doctor="">{warning}</p>}
   {canPickPatient&&<div className={styles.wide}><PatientPicker id="arrival-patient" lang={lang} label={t.patient} value={patient} onChange={v=>edit(()=>setPatient(v))}/><p className="form-note">{t.patientHint}</p></div>}
   {!patient&&<Field label={t.name} lang={lang} required error={bad==="name"?t.nameMissing:null}>
    <input id="arrival-name" maxLength={200} autoComplete="off" value={name} onChange={e=>edit(()=>setName(e.target.value))}/></Field>}
   {!patient&&<Field label={t.phone} lang={lang} optional>
    <PhoneInput id="arrival-phone" lang={lang} maxLength={20} value={phone} onValueChange={v=>edit(()=>setPhone(v))}/></Field>}
  </FormSection>
  <FormError message={error}/>
  {given!==null&&<p role="status" className={styles.given}><Check className="icon-sm" aria-hidden="true"/>{t.given}: <strong>{given}</strong></p>}
  <FormActions primary={t.submit} busyLabel={t.busy} busy={busy} icon={<UserPlus className="icon-sm" aria-hidden="true"/>}/>
 </form>;
}

/** One waiting arrival: say which registered patient it is, or cancel it with a reason. The revision read is sent, so two members of staff cannot
 * decide the same arrival. */
function ArrivalRow({lang,arrival:a,label,canIdentify,canCancel,onDone}:{lang:Lang;arrival:Arrival;label:string;canIdentify:boolean;canCancel:boolean;onDone:()=>Promise<void>}){
 const t=TEXT[lang];
 const stage=arrivalStage(a) as keyof T;
 const [open,setOpen]=useState<"identify"|"cancel"|null>(null);
 const [patient,setPatient]=useState(""),[reason,setReason]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const first=useRef<HTMLButtonElement>(null);
 const close=()=>{setOpen(null);setError("");setPatient("");setReason("");};
 async function run(){
  if(open==="identify"&&!patient){setError(t.nameMissing);return;}
  if(open==="cancel"&&!reason.trim()){setError(t.reasonMissing);return;}
  setBusy(true);setError("");
  const r=open==="identify"?await call("/"+a.arrivalId+"/identify",{expectedRevision:a.revision,patientId:patient})
   :await call("/"+a.arrivalId+"/cancel",{expectedRevision:a.revision,reason:reason.trim()});
  setBusy(false);
  if(r.ok||r.error==="stale_revision"){if(!r.ok)setError(t.stale);else close();await onDone();return;}
  setError(refusal(t,r));
 }
 const answers=a.answers.filter(x=>x.value);
 return <>
  <p className={styles.number} aria-label={t.number+" "+a.queueNumber}>{a.queueNumber}</p>
  <div className={styles.body}>
   <p className={styles.name}><strong>{label}</strong>{a.declaredPhone?<span className={styles.meta}>{" · "+a.declaredPhone}</span>:null}</p>
   <p className={styles.meta}>{lang==="fr"?a.pointNameFr:a.pointNameEn} · {t.how}: {t[a.channel]} · {showTime(a.recordedAt,{part:"time"})}</p>
   <p><span className={styles.stage} data-stage={stage}>{t[stage]??String(stage)}</span></p>
   {a.bookingReason&&<p className={styles.meta}>{t.reason}{lang==="fr"?" : ":": "}{a.bookingReason}</p>}
   {answers.length>0&&<details className={styles.answersToggle}><summary>{t.answers}</summary><dl className={styles.answers}>{answers.map(x=><div key={x.questionId}><dt>{lang==="fr"?x.promptFr:x.promptEn}</dt>
    <dd>{x.value==="YES"?(lang==="fr"?"Oui":"Yes"):x.value==="NO"?(lang==="fr"?"Non":"No"):(lang==="fr"?x.valueFr:x.valueEn)??x.value}</dd></div>)}</dl></details>}
  </div>
  <div className={styles.actions}>
   {canIdentify&&a.state==="AWAITING_IDENTITY"&&<button type="button" onClick={()=>setOpen("identify")}><IdCard className="icon-sm" aria-hidden="true"/>{t.identify}</button>}
   {canCancel&&a.state!=="CANCELLED"&&!a.queueState&&<button type="button" className={actions.secondary} onClick={()=>setOpen("cancel")}><Ban className="icon-sm" aria-hidden="true"/>{t.cancel}</button>}
  </div>
  <InFrontDialog open={open!==null} onClose={close} title={(open==="identify"?t.identifyTitle:t.cancelTitle)+" · "+t.number+" "+a.queueNumber} size="simple" lang={lang} busy={busy} initialFocus={first}
   footer={<><button ref={first} type="button" className={actions.secondary} disabled={busy} onClick={close}><X className="icon-sm" aria-hidden="true"/>{t.close}</button>
    <button type="button" disabled={busy} onClick={()=>void run()}><Check className="icon-sm" aria-hidden="true"/>{open==="identify"?t.confirm:t.cancel}</button></>}>
   {open==="identify"&&<><p>{t.identifyBody}</p><p><strong>{label}</strong></p>
    <PatientPicker id={"identify-"+a.arrivalId} lang={lang} label={t.patient+" *"} value={patient} onChange={v=>{setPatient(v);setError("");}}/></>}
   {open==="cancel"&&<Field label={t.reason} lang={lang} required><input id={"cancel-"+a.arrivalId} maxLength={200} value={reason} onChange={e=>{setReason(e.target.value);setError("");}}/></Field>}
   <FormError message={error}/>
  </InFrontDialog>
 </>;
}
