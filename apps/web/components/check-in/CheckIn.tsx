"use client";
/** What a scanned consultation point shows to signed-in staff: the point, its queue and adding a patient to it. */
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {CircleCheck,Hourglass,LogIn,Printer,QrCode,RefreshCw,UserPlus} from "lucide-react";
import {FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit";
import {PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import actions from "../shared-pickers/actions.module.css";
import {csrfHeader} from "../../lib/clinical-bff";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {SelfRegistration} from "./SelfRegistration";
import styles from "./check-in.module.css";
import {printDocument} from "../print/PrintPreview";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";

type Lang="en"|"fr";
type Point={pointId:string;nameEn:string;nameFr:string;department:string;active:boolean};
type Entry={entryId:string;state:"WAITING"|"CALLED"|"IN_CONSULTATION";emergency:boolean;paymentState:string|null};
type Queue={entries:Entry[];hidden:number;truncated:boolean};
type Reply<T>={ok:true;status:number;data:T}|{ok:false;status:number;error:string};
const BASE="/api/clinical/triage/consultation";

async function call<T>(path:string,body?:unknown):Promise<Reply<T>>{
 try{
  const res=await fetch(BASE+path,{method:body?"POST":"GET",cache:"no-store",credentials:"same-origin",
   headers:{Accept:"application/json",...(body?{"Content-Type":"application/json",...csrfHeader()}:{})},body:body?JSON.stringify(body):undefined});
  const value=await res.json() as {error?:unknown;code?:unknown};
  if(res.ok)return {ok:true,status:res.status,data:value as T};
  return {ok:false,status:res.status,error:String(value.code??value.error??"")};
 }catch{return {ok:false,status:0,error:""};}
}

const TEXT={
 en:{title:"Check-in",badTitle:"This QR code is not valid",bad:"Scan the code displayed at the consultation point again, or ask at reception. You have not been checked in.",
  loading:"Checking this QR code…",failed:"The check-in service did not answer. You have not been checked in.",retry:"Try again",
  patientTitle:"You are not checked in yet",patient:"Sign in to your Patient Portal to check in for eligible appointments, or show this screen to reception or triage staff to be added to the queue.",portalCheckIn:"Open Patient Portal check-in",
  outTitle:"Sign in to check in",out:"Patients: go to reception or triage and say which point you scanned. Staff: sign in, then you come back to this check-in.",signIn:"Staff sign-in",
  closedTitle:"This point is closed",closed:"No patient can be added to its queue. Ask at reception.",
  form:"Check a patient in",submit:"Add to the queue",busy:"Adding…",pick:"Choose the patient first.",
  done:"Checked in",already:"Already in this queue",patientLabel:"Patient",status:"Status",position:"Place in the queue",payment:"Payment",
  WAITING:"Waiting",CALLED:"Called: go to the point now",IN_CONSULTATION:"In consultation",bypass:"Emergency: queued without waiting for payment",
  held:"Not in the queue yet",AWAITING_TRIAGE:"Waiting for triage. The patient joins the queue automatically afterwards.",AWAITING_VITALS:"Waiting for vital signs. The patient joins the queue automatically afterwards.",AWAITING_PAYMENT:"Waiting for payment. The patient joins the queue automatically once payment is cleared.",
  noRole:"Your role cannot check patients in",noRoleBody:"Send the patient to reception or triage. Nobody has been checked in.",
  partial:"Some patients in this queue are not visible to you, so no place is shown.",noStatus:"The queue could not be read. The check-in above was recorded; its current status is not known.",
  gone:"This patient is no longer in the live queue.",refresh:"Refresh status",another:"Check in another patient",
  inactive:"This point is closed.",scope:"This patient or point is not available to you. Nothing was added.",denied:"Your role cannot add patients to this queue.",expired:"Your sign-in has ended. Sign in again; nothing was added.",unknown:"The check-in was not confirmed. Try again: a patient is never added twice to the same point."},
 fr:{title:"Enregistrement d’arrivée",badTitle:"Ce code QR n’est pas valide",bad:"Scannez de nouveau le code affiché au point de consultation, ou adressez-vous à l’accueil. Vous n’êtes pas enregistré.",
  loading:"Vérification du code QR…",failed:"Le service d’enregistrement n’a pas répondu. Vous n’êtes pas enregistré.",retry:"Réessayer",
  patientTitle:"Vous n’êtes pas encore enregistré",patient:"Connectez-vous à votre portail patient pour enregistrer votre arrivée aux rendez-vous éligibles, ou montrez cet écran à l’accueil ou au triage.",portalCheckIn:"Ouvrir le portail patient",
  outTitle:"Connectez-vous pour enregistrer l’arrivée",out:"Patients : allez à l’accueil ou au triage et indiquez le point que vous avez scanné. Personnel : connectez-vous, puis vous reviendrez à cet enregistrement.",signIn:"Connexion du personnel",
  closedTitle:"Ce point est fermé",closed:"Aucun patient ne peut être ajouté à sa file. Adressez-vous à l’accueil.",
  form:"Enregistrer un patient",submit:"Ajouter à la file",busy:"Ajout…",pick:"Choisissez d’abord le patient.",
  done:"Arrivée enregistrée",already:"Déjà dans cette file",patientLabel:"Patient",status:"État",position:"Place dans la file",payment:"Paiement",
  WAITING:"En attente",CALLED:"Appelé : rendez-vous au point maintenant",IN_CONSULTATION:"En consultation",bypass:"Urgence : placé dans la file sans attendre le paiement",
  held:"Pas encore dans la file",AWAITING_TRIAGE:"En attente du triage. Le patient rejoindra ensuite la file automatiquement.",AWAITING_VITALS:"En attente des signes vitaux. Le patient rejoindra ensuite la file automatiquement.",AWAITING_PAYMENT:"En attente du paiement. Le patient rejoindra la file automatiquement dès que le paiement sera validé.",
  noRole:"Votre rôle ne permet pas d’enregistrer les arrivées",noRoleBody:"Envoyez le patient à l’accueil ou au triage. Personne n’a été enregistré.",
  partial:"Certains patients de cette file ne vous sont pas visibles : aucune place n’est affichée.",noStatus:"La file n’a pas pu être lue. L’enregistrement ci-dessus est fait ; son état actuel n’est pas connu.",
  gone:"Ce patient n’est plus dans la file active.",refresh:"Actualiser l’état",another:"Enregistrer un autre patient",
  inactive:"Ce point est fermé.",scope:"Ce patient ou ce point ne vous est pas accessible. Rien n’a été ajouté.",denied:"Votre rôle ne permet pas d’ajouter des patients à cette file.",expired:"Votre session a expiré. Reconnectez-vous ; rien n’a été ajouté.",unknown:"L’enregistrement n’a pas été confirmé. Réessayez : un patient n’est jamais ajouté deux fois au même point."}
} as const;

type Waiting="AWAITING_TRIAGE"|"AWAITING_VITALS"|"AWAITING_PAYMENT";
type Phase={kind:"loading"|"invalid"|"signedOut"|"forbidden"|"failed"}|{kind:"staff";point:Point};

/** patientView (reception's Patient phone frame): always the patient's own form. The staff lookup is skipped, because it would answer with the
 *  receptionist's sign-in and show the staff form instead. */
export function CheckIn({lang,token,patientSession,patientView=false}:{lang:Lang;token:string|null;patientSession:boolean;patientView?:boolean}){
 const t=TEXT[lang];
 const [phase,setPhase]=useState<Phase>({kind:!token?"invalid":patientView?"signedOut":"loading"});
 const load=useCallback(async()=>{
  if(!token||patientView)return;
  setPhase({kind:"loading"});
  const r=await call<Point>("/points/resolve?token="+encodeURIComponent(token));
  setPhase(r.ok?{kind:"staff",point:r.data}:r.status===404?{kind:"invalid"}:r.status===401?{kind:"signedOut"}:r.status===403?{kind:"forbidden"}:{kind:"failed"});
 },[token,patientView]);
 useEffect(()=>{void load();},[load]);
 const signIn=token&&<a className={styles.link} href={"/check-in/sign-in?point="+token+"&lang="+lang}><LogIn className="icon-md" aria-hidden="true"/>{t.signIn}</a>;
 const portalLink=<a className={styles.link} href={screenPath("M18-S04")+"?lang="+lang}><LogIn className="icon-md" aria-hidden="true"/>{t.portalCheckIn}</a>;
 const notice=(title:string,body:string,extra?:React.ReactNode)=><section className={styles.card} role="alert"><h2><QrCode className="icon-md" aria-hidden="true"/>{title}</h2><p>{body}</p>{extra}</section>;
 const retry=<button type="button" className={actions.secondary} onClick={()=>void load()}><RefreshCw className="icon-sm" aria-hidden="true"/>{t.retry}</button>;
 return <div className={styles.stack}>
  <h1 className={patientView?"visually-hidden":undefined}>{t.title}</h1>
  {phase.kind==="loading"&&<p role="status">{t.loading}</p>}
  {phase.kind==="invalid"&&notice(t.badTitle,t.bad)}
  {phase.kind==="failed"&&notice(t.title,t.failed,retry)}
  {phase.kind==="forbidden"&&notice(t.noRole,t.noRoleBody,signIn)}
  {/* Not signed in as staff: the patient registers themselves and gets the day's queue number (V484). When self-registration is not
      available at this point, the earlier guidance (Patient Portal, reception or staff sign-in) is shown unchanged. */}
  {phase.kind==="signedOut"&&token&&<SelfRegistration lang={lang} token={token} staffSignIn={patientView?null:signIn} patientView={patientView}
   onUnavailable={invalid=>invalid?notice(t.badTitle,t.bad):patientView?notice(t.title,t.failed):patientSession?notice(t.patientTitle,t.patient,portalLink):notice(t.outTitle,t.out,signIn)}/>}
  {phase.kind==="staff"&&token&&<>
   <p><strong>{lang==="fr"?phase.point.nameFr:phase.point.nameEn}</strong>{phase.point.department?" · "+phase.point.department:""}</p>
   {phase.point.active?<StaffCheckIn lang={lang} token={token} pointId={phase.point.pointId} signIn={signIn}/>:notice(t.closedTitle,t.closed)}
  </>}
 </div>;
}

function StaffCheckIn({lang,token,pointId,signIn}:{lang:Lang;token:string;pointId:string;signIn:React.ReactNode}){
 const t=TEXT[lang];
 const [patient,setPatient]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[expired,setExpired]=useState(false);
 const [done,setDone]=useState<{patientId:string;entryId:string;created:boolean}|null>(null);
 const [held,setHeld]=useState<{patientId:string;reason:Waiting}|null>(null);
 async function submit(event:FormEvent){
  event.preventDefault();
  if(busy)return;
  if(!patient){setError(t.pick);return;}
  setBusy(true);setError("");setExpired(false);
  const r=await call<{entryId:string|null;created:boolean;state:string}>("/queue",{patientId:patient,pointToken:token,source:"REGISTRATION"});
  setBusy(false);
  if(r.ok){
   // No entry id: the eligibility gate holds the patient; they are not in the queue yet.
   if(r.data.entryId)setDone({patientId:patient,entryId:r.data.entryId,created:r.data.created});
   else setHeld({patientId:patient,reason:r.data.state==="AWAITING_VITALS"||r.data.state==="AWAITING_PAYMENT"?r.data.state:"AWAITING_TRIAGE"});
   return;
  }
  setExpired(r.status===401);
  setError(r.status===401?t.expired:r.status===403?t.denied:r.status===404?t.scope:r.error==="point_inactive"?t.inactive:t.unknown);
 }
 if(done)return <Confirmation lang={lang} pointId={pointId} {...done} onNext={()=>{setDone(null);setPatient("");}}/>;
 if(held)return <Held lang={lang} {...held} onNext={()=>{setHeld(null);setPatient("");}}/>;
 return <form className="form-stack" noValidate onSubmit={submit}>
  <RequiredNote lang={lang}/>
  <FormSection legend={t.form}><PatientPicker id="check-in-patient" lang={lang} label={t.patientLabel+" *"} value={patient} onChange={v=>{setPatient(v);setError("");}}/></FormSection>
  <FormError message={error}/>
  {expired&&signIn}
  <FormActions primary={t.submit} busyLabel={t.busy} busy={busy} icon={<UserPlus className="icon-sm" aria-hidden="true"/>}/>
 </form>;
}

function Held({lang,patientId,reason,onNext}:{lang:Lang;patientId:string;reason:Waiting;onNext:()=>void}){
 const t=TEXT[lang];
 const who=usePatientIdentities([patientId])[patientId];
 return <>
  <section className={styles.card} role="status">
   <h2><Hourglass className="icon-md" aria-hidden="true"/>{t.held}</h2>
   <p><strong>{patientLabel(who,lang)}</strong></p><p>{t[reason]}</p>
  </section>
  <button type="button" onClick={onNext}><UserPlus className="icon-sm" aria-hidden="true"/>{t.another}</button>
 </>;
}

function Confirmation({lang,pointId,patientId,entryId,created,onNext}:{lang:Lang;pointId:string;patientId:string;entryId:string;created:boolean;onNext:()=>void}){
 const t=TEXT[lang];
 const who=usePatientIdentities([patientId])[patientId];
 const [queue,setQueue]=useState<Queue|"failed"|null>(null);
 const read=useCallback(async()=>{
  const r=await call<Queue>("/queue?pointId="+pointId);
  setQueue(r.ok?r.data:"failed");
 },[pointId]);
 useEffect(()=>{void read();},[read]);
 // Audit SY-15: refresh every 15 s only while the page is visible and online, never two reads at once.
 useAutoRefresh(read,true,15000);
 const data=queue&&queue!=="failed"?queue:null;
 const index=data?data.entries.findIndex(e=>e.entryId===entryId):-1;
 const entry=data&&index>=0?data.entries[index]:null;
 const complete=data!==null&&data.hidden===0&&!data.truncated;
 const position=data&&entry?.state==="WAITING"&&complete?data.entries.slice(0,index+1).filter(e=>e.state==="WAITING").length:null;
 // The ticket says what the card above says; what is not known is left out.
 const print=()=>printDocument({kind:"receipt",title:lang==="fr"?"Ticket de file d’attente":"Queue ticket",subject:[[t.patientLabel,patientLabel(who,lang)]],record:{kind:"QUEUE_TICKET",ref:"queue-entry:"+entryId},markCopies:true,
  sections:[{type:"facts",rows:[...(entry?[[t.status,t[entry.state]] as [string,string]]:[]),...(position?[[t.position,position] as [string,number]]:[]),...(entry?.paymentState==="EMERGENCY_BYPASS"?[[t.payment,t.bypass] as [string,string]]:[])]},
   ...(entry&&!complete?[{type:"text" as const,text:t.partial}]:[]),...(data&&!entry?[{type:"text" as const,text:data.truncated||data.hidden?t.partial:t.gone}]:[])]},lang);
 return <>
  <section className={styles.card} role="status">
   <h2><CircleCheck className="icon-md" aria-hidden="true"/>{created?t.done:t.already}</h2>
   <dl>
    <dt>{t.patientLabel}</dt><dd>{patientLabel(who,lang)}</dd>
    {entry&&<><dt>{t.status}</dt><dd>{t[entry.state]}</dd></>}
    {position&&<><dt>{t.position}</dt><dd>{position}</dd></>}
    {entry?.paymentState==="EMERGENCY_BYPASS"&&<><dt>{t.payment}</dt><dd>{t.bypass}</dd></>}
   </dl>
   {entry&&!complete&&<p>{t.partial}</p>}
   {data&&!entry&&<p>{data.truncated||data.hidden?t.partial:t.gone}</p>}
  </section>
  {queue==="failed"&&<FormError message={t.noStatus}/>}
  <button type="button" className={actions.secondary} onClick={()=>void read()}><RefreshCw className="icon-sm" aria-hidden="true"/>{t.refresh}</button>
  <button type="button" className={actions.secondary} aria-haspopup="dialog" onClick={print}><Printer className="icon-sm" aria-hidden="true"/>{lang==="fr"?"Imprimer le ticket":"Print queue ticket"}</button>
  <button type="button" onClick={onNext}><UserPlus className="icon-sm" aria-hidden="true"/>{t.another}</button>
 </>;
}
