"use client";
import {rememberPatientNumbers,patientNumberSearch} from "../../../lib/registry/patient-number.mjs";
import {PhoneInput} from "../../../components/ui/PhoneInput";
import {DateInput} from "../../../components/ui/DateInput";
import {useCallback,useEffect,useMemo,useRef,useState,type FormEvent} from "react";
import Link from "next/link";
import {CalendarDays,FolderOpen,House,KeyRound,LifeBuoy,LogIn,LogOut,ShieldCheck,UserRoundSearch,X} from "lucide-react";
import {stateLabel} from "../../../lib/clinical/server-message";
import {screenLabel,screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {csrfHeader} from "../../../lib/clinical-bff";
import {uuidV4} from "../../../lib/uuid";
import {LIVE_SEARCH_WAIT_MS,liveSearch} from "../../../lib/registry/live-search.ts";
import {recordNumber} from "../../../lib/registry/patient-search";
import {setPatientHandoff} from "../../../components/encounters/patient-handoff";
import {Button,Field,FormActions,FormSection,Panel,StateMessage,WorklistTable,type Column,type StateProps} from "../../../components/dashboards/kit";
import "./ops001-workspace.css";

/** Sign-in, session and access screens shared by every role, and the patient search page. */
export type Ops001Screen="G-S01"|"G-S02"|"G-S04"|"G-S05"|"G-S07"|"G-S08"|"G-S09";
type Locale="en"|"fr";
type Assignment="checking"|"verified"|"signin"|"denied"|"unavailable";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
const summaries:Record<Ops001Screen,{en:string;fr:string}>={
 "G-S01":{en:"Sign in with your hospital account.",fr:"Connectez-vous avec votre compte hospitalier."},
 "G-S02":{en:"The second sign-in step and account recovery happen in the hospital sign-in service. This page never asks for a code or a password.",
  fr:"La seconde étape de connexion et la récupération du compte se font dans le service de connexion de l’hôpital. Cette page ne demande ni code ni mot de passe."},
 "G-S04":{en:"Check your hospital assignment before starting work.",fr:"Vérifiez votre affectation avant de commencer."},
 "G-S05":{en:"Search for a patient by name, record number, date of birth or phone number.",fr:"Recherchez un patient par nom, numéro de dossier, date de naissance ou téléphone."},
 "G-S07":{en:"Patient information stays hidden until you sign in again.",fr:"Les données des patients restent masquées jusqu’à votre nouvelle connexion."},
 "G-S08":{en:"What to do when a page or a record is not open to you.",fr:"Que faire lorsqu’une page ou un dossier ne vous est pas ouvert."},
 "G-S09":{en:"Emergency access is recorded and reviewed afterwards.",fr:"L’accès d’urgence est enregistré puis revu."}
};
const t=(locale:Locale,en:string,fr:string)=>locale==="en"?en:fr;
const read={method:"GET",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}} as const;

function SignInService({locale}:{locale:Locale}){
 const [status,setStatus]=useState<"loading"|"ready"|"unavailable">("loading");
 const check=useCallback(async(signal?:AbortSignal)=>{
  setStatus("loading");
  try{
   const r=await fetch("/api/auth/status",{...read,signal});
   const dto:unknown=r.status===200?await r.json():null;
   if(signal?.aborted)return;
   setStatus(dto!==null&&typeof dto==="object"&&!Array.isArray(dto)&&(dto as {ready?:unknown}).ready===true?"ready":"unavailable");
  }catch{if(!signal?.aborted)setStatus("unavailable");}
 },[]);
 useEffect(()=>{const controller=new AbortController();void check(controller.signal);return ()=>controller.abort();},[check]);
 return <Panel title={t(locale,"Hospital sign-in","Connexion de l’hôpital")} icon={ShieldCheck}>
  {status==="loading"&&<StateMessage kind="loading" message={t(locale,"Checking the hospital sign-in service.","Vérification du service de connexion de l’hôpital.")}/>}
  {status==="unavailable"&&<StateMessage kind="unavailable" lang={locale} onRetry={()=>void check()}
   message={t(locale,"The hospital sign-in service is not available. Try again, or ask the administrator.","Le service de connexion de l’hôpital n’est pas disponible. Réessayez ou adressez-vous à l’administrateur.")}/>}
  {status==="ready"&&<div className="ops001-actions"><a className="button-primary" href="/api/auth/oidc/start"><LogIn aria-hidden="true"/>{t(locale,"Continue to sign-in","Continuer vers la connexion")}</a>
   <a className="button-secondary" href={"/staff-signin/recover?lang="+locale}><KeyRound aria-hidden="true"/>{t(locale,"Recover your account","Récupérer votre compte")}</a></div>}
 </Panel>;
}

/** Whether the signed-in person is assigned to this hospital, asked again with verify(). A newer check cancels the one before it. */
function useAssignment(){
 const [assignment,setAssignment]=useState<Assignment>("checking");
 const current=useRef<AbortController|null>(null);
 const verify=useCallback(async()=>{
  current.current?.abort();
  const ctl=new AbortController();current.current=ctl;setAssignment("checking");
  try{
   const r=await fetch("/api/ops001/facility",{...read,signal:ctl.signal});
   if(ctl.signal.aborted)return;
   if(r.status!==200){setAssignment(r.status===401?"signin":r.status===404?"denied":"unavailable");return;}
   const dto:unknown=await r.json();
   if(ctl.signal.aborted)return;
   const ok=!!dto&&typeof dto==="object"&&!Array.isArray(dto)&&uuid.test((dto as {facilityId?:string}).facilityId||"")&&
    Number.isSafeInteger((dto as {revision?:number}).revision)&&(dto as {revision:number}).revision>0;
   setAssignment(ok?"verified":"unavailable");
  }catch{if(!ctl.signal.aborted)setAssignment("unavailable");}
 },[]);
 useEffect(()=>{
  void verify();
  const onReset=()=>{current.current?.abort();setAssignment("signin");};
  window.addEventListener("medicuria:session-reset",onReset);
  return ()=>{current.current?.abort();window.removeEventListener("medicuria:session-reset",onReset);};
 },[verify]);
 return {assignment,verify};
}
function RoleHub({locale}:{locale:Locale}){
 const {assignment,verify}=useAssignment();
 return <Panel title={t(locale,"Your hospital assignment","Votre affectation")}>
  {assignment==="checking"&&<StateMessage kind="loading" message={t(locale,"Checking your hospital assignment.","Vérification de votre affectation.")}/>}
  {assignment==="signin"&&<StateMessage kind="login" message={t(locale,"Your session has ended. Sign in again to continue.","Votre session est terminée. Reconnectez-vous pour continuer.")}/>}
  {assignment==="denied"&&<StateMessage kind="denied" message={t(locale,"You are not assigned to this hospital. Ask your manager or the administrator to assign you.","Vous n’êtes pas affecté à cet hôpital. Demandez à votre responsable ou à l’administrateur de vous affecter.")}/>}
  {assignment==="unavailable"&&<StateMessage kind="unavailable" lang={locale} onRetry={()=>void verify()}
   message={t(locale,"Your assignment could not be checked. Check the connection and try again.","Votre affectation n’a pas pu être vérifiée. Vérifiez la connexion et réessayez.")}/>}
  {assignment==="verified"&&<>
   <p className="ops001-text">{t(locale,"Your assignment is confirmed. Your tasks are on your work page.","Votre affectation est confirmée. Vos tâches sont sur votre page de travail.")}</p>
   <div className="ops001-actions"><Button variant="primary" icon={House} href="/workforce">{t(locale,"Go to my work","Aller à mon travail")}</Button></div>
  </>}
 </Panel>;
}

type Match={id:string;mrn?:string;fullName?:string;birthDate?:string;status?:string};
/** Patient search by name, birth date or phone. What was typed and found stays in memory only and can be erased from the screen. */
function PatientLookup({locale}:{locale:Locale}){
 const [query,setQuery]=useState(""),[dob,setDob]=useState(""),[phone,setPhone]=useState("");
 const [matches,setMatches]=useState<Match[]>([]);
 const [status,setStatus]=useState<"idle"|"loading"|"invalid"|"signin"|"denied"|"unavailable"|"ready">("idle");
 // Search while typing: after a short pause, from two letters; the search before it is cancelled and its answer is never shown under newer words.
 const live=useMemo(()=>liveSearch(async(body:Record<string,string>,signal:AbortSignal):Promise<{status:"signin"|"denied"|"unavailable"|"ready";matches:Match[]}>=>{
  // The registry serves search as POST "search" with the text in the body (never the URL); it matches on the patient number, or on legal name and date of birth.
  const r=await fetch("/api/registry/proxy/search",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",signal,
   headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":uuidV4(),...csrfHeader()},body:JSON.stringify(body)});
  if(r.status===401)return {status:"signin",matches:[]};
  if(r.status===403||r.status===404)return {status:"denied",matches:[]};
  if(!r.ok)return {status:"unavailable",matches:[]};
  const dto:unknown=await r.json();
  rememberPatientNumbers(dto);
  const raw=Array.isArray(dto)?dto:Array.isArray((dto as {items?:unknown[]})?.items)?(dto as {items:unknown[]}).items:[];
  return {status:"ready",matches:raw.map((row:unknown)=>{
   const x=(row&&typeof row==="object"?row:{}) as Record<string,unknown>;
   const full=String(x.fullName??([x.givenName,x.familyName].filter(Boolean).join(" ")||x.displayName||"")).trim();
   return {
    id:String(x.patientId??x.id??""),
    mrn:x.mrn?String(x.mrn):x.identifier?String(x.identifier):undefined,
    fullName:full||undefined,
    birthDate:x.birthDate?String(x.birthDate):x.dateOfBirth?String(x.dateOfBirth):undefined,
    status:x.identityStatus?String(x.identityStatus):x.status?String(x.status):undefined
   };
  }).filter(x=>x.id)};
 },{searching:on=>{if(on)setStatus("loading");},answer:found=>{setMatches(found.matches);setStatus(found.status);},failed:()=>setStatus("unavailable")}),[]);
 const erase=useCallback(()=>{live.cancel();setMatches([]);setQuery("");setDob("");setPhone("");setStatus("idle");},[live]);
 useEffect(()=>{
  window.addEventListener("medicuria:session-reset",erase);
  return ()=>{live.cancel();window.removeEventListener("medicuria:session-reset",erase);};
 },[erase,live]);
 /** asked: Enter or the Search button, which search at once and say what is missing; typing waits, and stays quiet until two letters (or a patient number, or a date of birth) are there. */
 const search=useCallback((asked:boolean,words:string=query,born:string=dob)=>{
  setMatches([]);
  const q=words.trim(),numbered=patientNumberSearch(q);
  if((!q&&!born)||(!asked&&!numbered&&!born&&q.length<2)){live.type(null);setStatus(asked?"invalid":"idle");return;}
  live.type(numbered??{...(q?{legalName:q}:{}),...(born?{dateOfBirth:born}:{})},asked?0:LIVE_SEARCH_WAIT_MS);
 },[query,dob,live]);
 const none="—";
 const columns:Column<Match>[]=[
  {key:"name",label:t(locale,"Patient","Patient"),render:m=><strong>{m.fullName??t(locale,"Name not shown","Nom non affiché")}</strong>},
  {key:"record",label:t(locale,"Record no.","N° de dossier"),render:m=>m.mrn??recordNumber(m.id)},
  {key:"dob",label:t(locale,"Date of birth","Date de naissance"),render:m=>m.birthDate??none},
  {key:"status",label:t(locale,"Status","Statut"),render:m=>m.status?stateLabel(m.status,locale):none},
  {key:"open",label:t(locale,"Actions","Actions"),render:m=><Link className="button-quiet" href={screenPath("M01-S03")} onClick={()=>setPatientHandoff(m.id)}><FolderOpen aria-hidden="true"/>{t(locale,"Open record","Ouvrir le dossier")}</Link>}
 ];
 const state:StateProps|undefined=status==="loading"?{kind:"loading",message:t(locale,"Searching for patients.","Recherche des patients.")}
  :status==="signin"?{kind:"login",message:t(locale,"Your session has ended. Sign in again to continue.","Votre session est terminée. Reconnectez-vous pour continuer.")}
  :status==="denied"?{kind:"denied",message:t(locale,"Your role cannot search for patients. Ask the administrator if you need it.","Votre rôle ne permet pas de rechercher des patients. Adressez-vous à l’administrateur si nécessaire.")}
  :status==="unavailable"?{kind:"unavailable",lang:locale,onRetry:()=>search(true),message:t(locale,"The search could not be done. Check the connection and try again.","La recherche n’a pas pu être effectuée. Vérifiez la connexion et réessayez.")}
  :matches.length===0?{kind:"empty",message:t(locale,"No patient matches. Check the spelling or try another detail.","Aucun patient ne correspond. Vérifiez l’orthographe ou essayez un autre critère.")}:undefined;
 return <>
  <form className="form-stack" autoComplete="off" noValidate onSubmit={(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();search(true);}}>
   <FormSection legend={t(locale,"Find a patient","Trouver un patient")} columns={2}>
    <Field label={t(locale,"Name or record number","Nom ou numéro de dossier")} lang={locale} wide
     error={status==="invalid"?t(locale,"Enter a name, a record number, a date of birth or a phone number.","Saisissez un nom, un numéro de dossier, une date de naissance ou un téléphone."):null}>
     <input type="search" value={query} maxLength={120} autoCapitalize="off" autoComplete="off" spellCheck={false} data-live-search="" onChange={e=>{setQuery(e.target.value);search(false,e.target.value,dob);}}/>
    </Field>
    <Field label={t(locale,"Date of birth","Date de naissance")} lang={locale} optional><DateInput type="date" value={dob} onChange={e=>{setDob(e.target.value);search(false,query,e.target.value);}}/></Field>
    <Field label={t(locale,"Phone number","Téléphone")} lang={locale} optional><PhoneInput value={phone} onValueChange={v=>{setPhone(v);setStatus("idle");}}/></Field>
    <FormActions primary={t(locale,"Search","Rechercher")} icon={<UserRoundSearch aria-hidden="true"/>} busy={status==="loading"} busyLabel={t(locale,"Searching","Recherche")}
     secondary={<Button icon={X} onClick={erase}>{t(locale,"Clear","Effacer")}</Button>}/>
   </FormSection>
  </form>
  {status!=="idle"&&status!=="invalid"&&<WorklistTable caption={t(locale,"Patients found","Patients trouvés")} columns={columns} rows={matches} rowKey={m=>m.id} state={state}/>}
 </>;
}

type BrowserSessions={staff:boolean;operations:boolean};
type LockState="absent"|"pending"|"complete"|"uncertain";
/**
 * Ends the staff session and the operations session of this browser and says of each whether the sign-out was confirmed. An unconfirmed one is never
 * shown as done.
 */
function SessionLock({locale,sessions}:{locale:Locale;sessions:BrowserSessions}){
 const [staff,setStaff]=useState<LockState>(sessions.staff?"pending":"absent");
 const [operations,setOperations]=useState<LockState>(sessions.operations?"pending":"absent");
 const [staffRetry,setStaffRetry]=useState(false);
 const once=useRef(false);
 // A 503 may already have ended the sign-in. A repeat request would then answer 204 for an absent sign-in
 // and look like a confirmed sign-out, so only refused or undelivered requests can be tried again.
 async function signOutStaff(){
  setStaff("pending");setStaffRetry(false);
  try{
   const response=await fetch("/api/auth/logout",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
   setStaff(response.status===204?"complete":"uncertain");
   setStaffRetry(response.status!==204&&response.status!==503);
  }catch{setStaff("uncertain");setStaffRetry(true);}
 }
 async function signOutOperations(){
  setOperations("pending");
  try{
   const response=await fetch("/api/operations/auth/logout",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json",...csrfHeader()}});
   const confirmed=response.status===200&&(await response.json()).signedOut===true;
   setOperations(confirmed?"complete":"uncertain");
  }catch{setOperations("uncertain");}
 }
 useEffect(()=>{
  if(once.current)return;
  once.current=true;
  if(sessions.staff)void signOutStaff();
  if(sessions.operations)void signOutOperations();
 },[sessions.staff,sessions.operations]);
 const busy=staff==="pending"||operations==="pending",unsure=staff==="uncertain"||operations==="uncertain";
 return <Panel title={t(locale,"This screen is locked","Cet écran est verrouillé")}>
  <div aria-live="polite" className="ops001-stack">
   {staff==="absent"&&operations==="absent"&&<StateMessage kind="empty" message={t(locale,"You are not signed in on this browser.","Vous n’êtes pas connecté dans ce navigateur.")}/>}
   {busy&&<StateMessage kind="loading" message={t(locale,"Signing you out. Other open tabs stay signed in until this is confirmed.","Déconnexion en cours. Les autres onglets restent connectés jusqu’à la confirmation.")}/>}
   {!busy&&!unsure&&(staff==="complete"||operations==="complete")&&<StateMessage kind="empty" message={t(locale,"You are signed out.","Vous êtes déconnecté.")}/>}
   {unsure&&<StateMessage kind="error" message={t(locale,"The sign-out could not be confirmed. Keep this workstation locked and contact your administrator.","La déconnexion n’a pas pu être confirmée. Gardez ce poste verrouillé et contactez votre administrateur.")}/>}
  </div>
  <div className="ops001-actions">
   {staff==="uncertain"&&staffRetry&&<Button variant="primary" icon={LogOut} onClick={()=>void signOutStaff()}>{t(locale,"Try signing out again","Réessayer la déconnexion")}</Button>}
   {operations==="uncertain"&&<Button variant={staff==="uncertain"&&staffRetry?"secondary":"primary"} icon={LogOut} onClick={()=>void signOutOperations()}>{t(locale,"Try signing out of operations again","Réessayer la déconnexion des opérations")}</Button>}
   {!busy&&<>
    {sessions.staff&&<Button variant={unsure?"secondary":"primary"} icon={LogIn} href={screenPath("G-S01")}>{t(locale,"Sign in again","Se reconnecter")}</Button>}
    {(sessions.operations||!sessions.staff)&&<Button variant={unsure||sessions.staff?"secondary":"primary"} icon={LogIn} href="/login?workspace=operations">{t(locale,"Go to sign-in","Aller à la connexion")}</Button>}
   </>}
  </div>
 </Panel>;
}
function ReviewAccess({locale}:{locale:Locale}){
 return <StateMessage kind="denied"
  message={t(locale,"You do not have access to this page. This does not say whether a patient record exists. Ask your manager or the administrator for access.",
   "Vous n’avez pas accès à cette page. Cela n’indique pas si un dossier patient existe. Demandez l’accès à votre responsable ou à l’administrateur.")}
  action={<Button icon={LifeBuoy} href={screenPath("G-S11")}>{t(locale,"Help and support","Aide et assistance")}</Button>}/>;
}
/** Explains what emergency access asks of a person. It opens nothing itself. */
function EmergencyAccess({locale}:{locale:Locale}){
 return <Panel title={t(locale,"What emergency access needs","Ce qu’exige l’accès d’urgence")}>
  <ul className="ops001-checklist">
   <li>{t(locale,"Your name, confirmed by signing in again","Votre nom, confirmé par une nouvelle connexion")}</li>
   <li>{t(locale,"The patient concerned","Le patient concerné")}</li>
   <li>{t(locale,"The reason, a short time limit and an approval","Le motif, une durée courte et une approbation")}</li>
   <li>{t(locale,"A record of what was opened, reviewed afterwards","Une trace de ce qui a été ouvert, revue ensuite")}</li>
  </ul>
  <StateMessage kind="empty" message={t(locale,"Emergency access is not switched on at this hospital. Ask the administrator.","L’accès d’urgence n’est pas activé dans cet hôpital. Adressez-vous à l’administrateur.")}/>
 </Panel>;
}
/** lead: a role's own line under the title (the nurse drawing for My workday); without it the page keeps its summary. */
export default function SharedOps001Workspace({screenId,sessions={staff:false,operations:false},lead}:{screenId:Ops001Screen;sessions?:BrowserSessions;lead?:{en:string;fr:string}}){
 const [locale]=useShellLanguage();
 return <section className="ops001-page" data-screen-id={screenId} data-acceptance="partial-not-certified" lang={locale}>
  {/* My workday (G-S04) carries the drawn page head of FINAL-reception.html workday(): icon mark beside a 28px navy title. */}
  {screenId==="G-S04"?<header className="ops001-drawn-head"><span className="ops001-drawn-mark"><CalendarDays aria-hidden="true"/></span><div><h1>{screenLabel(screenId,locale)}</h1><p className="form-note">{lead?.[locale]??summaries[screenId][locale]}</p></div></header>
  :<header><h1>{screenLabel(screenId,locale)}</h1><p className="form-note">{summaries[screenId][locale]}</p></header>}
  {(screenId==="G-S01"||screenId==="G-S02")&&<SignInService locale={locale}/>}
  {screenId==="G-S04"&&<RoleHub locale={locale}/>}
  {screenId==="G-S05"&&<PatientLookup locale={locale}/>}
  {screenId==="G-S07"&&<SessionLock locale={locale} sessions={sessions}/>}
  {screenId==="G-S08"&&<ReviewAccess locale={locale}/>}
  {screenId==="G-S09"&&<EmergencyAccess locale={locale}/>}
 </section>;
}
