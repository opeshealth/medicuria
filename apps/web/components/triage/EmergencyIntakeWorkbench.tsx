"use client";
/** Emergency arrival. A patient without a known identity can be registered, so care does not wait. */
import {useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {handsSince} from "../app-shell/person-now";
import {DateInput} from "../ui/DateInput";
import {uuidV4} from "../../lib/uuid";
import {findPatients} from "../../lib/registry/find-patients";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {IfOpen} from "../app-shell/IfOpen";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useEffect,useRef,useState,type MouseEvent} from "react";
import Link from "next/link";
import {Ambulance,ArrowRightLeft,BedDouble,Check,CalendarCheck,CalendarDays,CalendarX,Car,ClipboardCheck,FileText,Footprints,Hourglass,MoreHorizontal,Plus,Save,Send,Shield,Siren,UserPlus,type LucideIcon} from "lucide-react";
import {facilityToday,showTime,useFacilityProfile} from "../../lib/facility-profile";
import styles from "./EmergencyIntakeWorkbench.module.css";
import {csrfHeader,uuid} from "../../lib/clinical-bff";
import {answerLostText,serverMessage} from "../../lib/clinical/server-message";
import act from "../shared-pickers/actions.module.css";
import {StateMessage,useConfirmDialog} from "../dashboards/kit";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {isEncounterNavigation} from "../encounters/encounter-context";
import {knownHits,knownEmergencyBody} from "../../lib/triage/emergency-known.mjs";
import {useEdSettings} from "../dashboards/triage/emergency/ed-events";
type Locale="en"|"fr";
/** The ways the service always takes (TriageIntakeService.ARRIVAL_CHANNELS). A hospital adds its own in the control panel (emergency.arrival_modes); they are shown as it wrote them. */
const ARRIVAL=["WALK_IN","AMBULANCE","APPOINTMENT","REFERRAL","TRANSFER","PRIVATE_VEHICLE","POLICE","OTHER"] as const;
const ARRIVAL_ORDER=["WALK_IN","AMBULANCE","REFERRAL","TRANSFER","APPOINTMENT","PRIVATE_VEHICLE","POLICE","OTHER"] as const;
const BIRTH=["UNKNOWN","ESTIMATED_AGE","KNOWN"] as const;
/** 10-emergency drawn select order: Walk-in, Ambulance, Referral, Transfer, Appointment. */
const DRAWN_ORDER=["WALK_IN","AMBULANCE","REFERRAL","TRANSFER","APPOINTMENT","PRIVATE_VEHICLE","POLICE","OTHER"] as const;
type Arrival=typeof ARRIVAL[number];type Birth=typeof BIRTH[number];
type Done={patientId:string;caseId:string;revision:number;replay:boolean;name:string;arrival:string;at:string;onFile?:boolean};
type FieldError="dob"|"age"|"name";
/** Why the known patients are not listed: refused, signed out, too many searches, failed, or found without a name to show. */
type SearchGap="sDenied"|"sSignin"|"sLimited"|"sFailed"|"sUnnamed";
type Notice="invalid"|"ok"|"replay"|"e401"|"e404"|"e503"|"reconcile"|"deceased";
const ARRIVAL_ICON:Record<Arrival,LucideIcon>={WALK_IN:Footprints,AMBULANCE:Ambulance,APPOINTMENT:CalendarCheck,REFERRAL:Send,TRANSFER:ArrowRightLeft,PRIVATE_VEHICLE:Car,POLICE:Shield,OTHER:MoreHorizontal};
const BIRTH_ICON:Record<Birth,LucideIcon>={UNKNOWN:CalendarX,ESTIMATED_AGE:Hourglass,KNOWN:CalendarDays};
const CONCERN_PRESETS:Record<Locale,readonly string[]>={
 en:["Chest pain","Shortness of breath","Trauma / injury","Fever / suspected sepsis","Altered mental status","Severe abdominal pain"],
 fr:["Douleur thoracique","Détresse respiratoire","Traumatisme / blessure","Fièvre / suspicion de sepsis","Altération de la conscience","Douleur abdominale aiguë"],
};
const emptyArrival=()=>({arrival:"WALK_IN" as string,birth:"UNKNOWN" as Birth,name:"",dob:"",age:"",lang:"en" as Locale,sex:"" as ""|"male"|"female",kin:"",known:""});
const dict={
 en:{title:"Emergency intake",language:"Language",
  arrival:"Arrival mode",arrivalNames:{WALK_IN:"Walk-in",AMBULANCE:"Ambulance",APPOINTMENT:"Appointment",REFERRAL:"Referral",TRANSFER:"Transfer",PRIVATE_VEHICLE:"Private vehicle",POLICE:"Brought by the police",OTHER:"Other"} as Record<Arrival,string>,
  birth:"Date of birth",birthNames:{UNKNOWN:"Unknown",ESTIMATED_AGE:"Estimated age",KNOWN:"Known"} as Record<Birth,string>,
  name:"Name (optional)",nameHint:"Leave empty if unknown",dob:"Date of birth",dobHint:"YYYY-MM-DD",age:"Estimated age (years)",lang2:"Patient's preferred language",
  submit:"Register emergency arrival",sending:"Registering…",
  invalid:"Check the date of birth or estimated age.",ok:"Emergency arrival registered.",replay:"This arrival was already registered; the original result is shown.",
  resultTitle:"Arrival registered",provisional:"Provisional identity",sumName:"Patient",unknownName:"Name not known",sumArrival:"Arrival mode",sumAt:"Registered at",
  assess:"Start triage assessment",assessHint:"The assessment opens with this patient already selected.",another:"Register another arrival",toBeds:"Place in bed",toChart:"Patient chart",
  concern:"Presenting concern (optional)",concernHint:"Why the patient came. Choose a common concern or type up to 500 characters.",concernQuick:"Common emergency concerns",concernSave:"Save presenting concern",concernSaved:"Presenting concern saved on this case.",concernFail:"The presenting concern was not saved. Try again, or record it in the triage assessment.",
  errDob:"Enter a real date as YYYY-MM-DD, not in the future.",errAge:"Enter a whole number of years from 0 to 130.",errName:"Use 200 characters or fewer.",
  retry:"Retry the original registration",next:"Register a different patient",reconcile:"Check the previous arrival with the intake team before entering that person again.",
  e401:"Your session has ended. Sign in again.",e404:"You do not have access to emergency intake.",e503:"Registration is unconfirmed. Retry the original request to finish this arrival.",
  dKnown:"Already registered? Choose the record",dKnownWhy:"Not connected: choosing an existing record at arrival needs the intake service to accept a record.",dArrival:"Arrival mode",
  sDenied:"Your role cannot search known patients.",sSignin:"Known patients could not be searched: your session has ended. Sign in again.",sLimited:"Too many searches in a short time. Wait a moment, then try again.",sFailed:"Known patients could not be searched.",sUnnamed:"Some known patients were found but could not be shown.",
  sAfter:"This patient may already have a record. In an emergency, register the arrival now and have the record checked afterwards.",
  dName:"Name (leave empty if unknown)",dSex:"Sex (leave empty until examined)",male:"Male",female:"Female",dSexWhy:"Not connected: the intake service does not take the sex yet; it is recorded at triage.",
  dAge:"Estimated age (years)",dConcern:"Presenting concern",dKin:"Accompanying person",dKinWhy:"Not connected: the intake service does not store an accompanying person yet.",dSubmit:"Register arrival"},
 fr:{title:"Admission en urgence",language:"Langue",
  arrival:"Mode d'arrivée",arrivalNames:{WALK_IN:"Sans rendez-vous",AMBULANCE:"Ambulance",APPOINTMENT:"Rendez-vous",REFERRAL:"Référence",TRANSFER:"Transfert",PRIVATE_VEHICLE:"Véhicule privé",POLICE:"Amené par la police",OTHER:"Autre"} as Record<Arrival,string>,
  birth:"Date de naissance",birthNames:{UNKNOWN:"Inconnue",ESTIMATED_AGE:"Âge estimé",KNOWN:"Connue"} as Record<Birth,string>,
  name:"Nom (facultatif)",nameHint:"Laisser vide si inconnu",dob:"Date de naissance",dobHint:"AAAA-MM-JJ",age:"Âge estimé (années)",lang2:"Langue préférée du patient",
  submit:"Enregistrer l’arrivée en urgence",sending:"Enregistrement…",
  invalid:"Vérifiez la date de naissance ou l’âge estimé.",ok:"Arrivée en urgence enregistrée.",replay:"Cette arrivée était déjà enregistrée ; le résultat initial est affiché.",
  resultTitle:"Arrivée enregistrée",provisional:"Identité provisoire",sumName:"Patient",unknownName:"Nom inconnu",sumArrival:"Mode d’arrivée",sumAt:"Enregistrée à",
  assess:"Commencer l’évaluation de triage",assessHint:"L’évaluation s’ouvre avec ce patient déjà sélectionné.",another:"Enregistrer une autre arrivée",toBeds:"Attribuer un lit",toChart:"Dossier patient",
  concern:"Motif d’arrivée (facultatif)",concernHint:"Pourquoi le patient est venu. Touchez un motif rapide ou saisissez jusqu'à 500 caractères.",concernQuick:"Motifs fréquents aux urgences",concernSave:"Enregistrer le motif d’arrivée",concernSaved:"Motif d’arrivée enregistré sur ce dossier.",concernFail:"Le motif d’arrivée n’a pas été enregistré. Réessayez ou saisissez-le dans l’évaluation de triage.",
  errDob:"Saisissez une date réelle au format AAAA-MM-JJ, non future.",errAge:"Saisissez un nombre entier d’années entre 0 et 130.",errName:"200 caractères au maximum.",
  retry:"Renvoyer la demande initiale",next:"Enregistrer un autre patient",reconcile:"Vérifiez l’arrivée précédente auprès de l’équipe d’accueil avant de réinscrire cette personne.",
  e401:"Votre session a expiré. Reconnectez-vous.",e404:"Vous n’avez pas accès à l’admission en urgence.",e503:"L’enregistrement reste à confirmer. Renvoyez la demande initiale pour terminer l’enregistrement de cette arrivée.",
  dKnown:"Déjà enregistré ? Choisir le dossier",dKnownWhy:"Non relié : choisir un dossier existant à l’arrivée demande que le service d’admission accepte un dossier.",dArrival:"Mode d’arrivée",
  sDenied:"Votre rôle ne permet pas de rechercher les patients connus.",sSignin:"Les patients connus n’ont pas pu être recherchés : votre session a expiré. Reconnectez-vous.",sLimited:"Trop de recherches en peu de temps. Patientez un instant, puis réessayez.",sFailed:"Les patients connus n’ont pas pu être recherchés.",sUnnamed:"Des patients connus ont été trouvés mais n’ont pas pu être affichés.",
  sAfter:"Ce patient a peut-être déjà un dossier. En urgence, enregistrez l’arrivée maintenant et faites vérifier le dossier ensuite.",
  dName:"Nom (vide si inconnu)",dSex:"Sexe (vide avant l’examen)",male:"Masculin",female:"Féminin",dSexWhy:"Non relié : le service d’admission ne prend pas encore le sexe ; il est saisi au tri.",
  dAge:"Âge estimé",dConcern:"Motif",dKin:"Accompagnant",dKinWhy:"Non relié : le service d’admission n’enregistre pas encore d’accompagnant.",dSubmit:"Enregistrer l’arrivée"}
} as const;
const ERRORS=new Set<Notice>(["invalid","e401","e404","e503","reconcile","deceased"]);
/**
 * Emergency arrival: opens a case with whatever is known, even without a name. Case and command id stay the same while the input is the same, so a
 * repeat does not open a second case.
 */
export function EmergencyIntakeWorkbench({embedded=false}:{embedded?:boolean}={}){
 const [lang,setLang]=useShellLanguage();const t=dict[lang],staff=useCurrentStaff();
 useFacilityProfile();
 const {ask,dialog}=useConfirmDialog(lang);
 // E28/E29: the emergency settings (V711, changed on Emergency settings) choose which arrival modes the drawn form offers and
 // which common concerns it suggests, the ways the hospital added itself included. When the settings cannot be read the drawn order
 // is kept, so registration is never blocked.
 const edSet=useEdSettings();
 const setting=edSet.value&&typeof edSet.value==="object"?edSet.value:null;
 const modeOptions:readonly string[]=setting?.arrivalModes.length?setting.arrivalModes:DRAWN_ORDER;
 const wayName=(way:string)=>(t.arrivalNames as Record<string,string>)[way]??way;
 const concernOptions:readonly string[]=setting&&setting.commonConcerns.length?setting.commonConcerns:CONCERN_PRESETS[lang];
 const [f,setF]=useState(emptyArrival);
 const [pending,setPending]=useState<{body:string;csrf:string}|null>(null);
 const sending=useRef(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<Notice|null>(null),[done,setDone]=useState<Done|null>(null);
 // Keep the chosen mode valid when the settings arrive without the default one.
 useEffect(()=>{if(!modeOptions.includes(f.arrival)&&!done)setF(x=>({...x,arrival:modeOptions[0]}));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[modeOptions.join("|")]);
 const [touched,setTouched]=useState(false);
 // Drawn "Known patient": the name typed is searched in the registry (the doctor screens' search); choosing a hit records the arrival of that
 // patient through the existing routine intake (patient-scoped access evidence), not a new provisional record.
 const [hits,setHits]=useState<{id:string;label:string}[]>([]);
 // A search that was refused or failed is said (HAZ-21): silence reads as "no such patient" and a second record is made. It never blocks registering.
 const [gap,setGap]=useState<SearchGap|null>(null),[searchAgain,setSearchAgain]=useState(0);
 const knownIds=useRef<{key:string;caseId:string;commandId:string}|null>(null);
 useEffect(()=>{
  const q=f.name.trim();
  // A chosen record that is no longer in the list is let go, so an arrival is never recorded for a patient the form does not show.
  const list=(next:{id:string;label:string}[],why:SearchGap|null)=>{setHits(next);setGap(why);setF(x=>x.known&&!next.some(h=>h.id===x.known)?{...x,known:""}:x);};
  if(!embedded||q.length<2){list([],null);return;}
  const c=new AbortController();
  const timer=setTimeout(()=>{void (async()=>{
   try{
    const found=await findPatients(q,{signal:c.signal});
    if(c.signal.aborted)return;
    if(found.state==="ready"){const next=knownHits({items:found.patients.map(p=>({patientId:p.id,legalName:p.name,dateOfBirth:p.dob}))});list(next,next.length<found.patients.length?"sUnnamed":null);}
    else list([],found.state==="denied"?"sDenied":found.state==="signin"?"sSignin":found.state==="limited"?"sLimited":found.state==="failed"?"sFailed":null);
   }catch{if(!c.signal.aborted)list([],"sFailed");}
  })();},300);
  return()=>{clearTimeout(timer);c.abort();};
 },[f.name,embedded,searchAgain]);
 const [concern,setConcern]=useState(""),[concernState,setConcernState]=useState<""|"busy"|"ok"|"fail"|"lost">("");
 const concernId=useRef<{key:string;id:string}|null>(null);
 const resultRef=useRef<HTMLElement>(null),errorRef=useRef<HTMLParagraphElement>(null);
 useEffect(()=>{if(done)resultRef.current?.focus();else if(notice&&ERRORS.has(notice))errorRef.current?.focus();},[done,notice]);
 // Drawn form: the presenting concern typed before "Register arrival" is saved on the new case straight after (the ARRIVAL_REASON follow-up).
 const autoConcern=useRef<string|null>(null);
 useEffect(()=>{if(embedded&&done&&concern.trim()&&autoConcern.current!==done.caseId&&concernState===""){autoConcern.current=done.caseId;void saveConcern(done);}
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[done]);
 const locked=busy||pending!==null||done!==null;
 const set=<K extends keyof typeof f>(k:K)=>(v:(typeof f)[K])=>{if(!locked)setF(s=>({...s,[k]:v}));};
 const body=()=>{
  const name=f.name.trim();const out:Record<string,unknown>={commandId:uuidV4(),arrivalMode:f.arrival,birthInformation:f.birth};
  // The drawn (embedded) form has no patient-language field: send none, so Reception records the real one later. The staff screen language is never patient data.
  if(!embedded)out.language=f.lang;
  if(name)out.legalName=name;
  if(f.birth==="KNOWN")out.dateOfBirth=f.dob.trim();
  if(f.birth==="ESTIMATED_AGE")out.estimatedAgeYears=Number(f.age);
  // V740: sex is male or female; empty is not sent (not recorded). The accompanying person is stored with the intake.
  if(f.sex)out.sex=f.sex;
  if(f.kin.trim())out.companionName=f.kin.trim();
  return out;
 };
 const fieldError=():FieldError|null=>{
  if(f.name.length>200)return "name";
  if(f.birth==="KNOWN"){const d=f.dob.trim(),ms=Date.parse(d+"T00:00:00Z");
   if(!/^\d{4}-\d\d-\d\d$/.test(d)||!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==d||d>facilityToday())return "dob";}
  if(f.birth==="ESTIMATED_AGE"&&!(/^\d{1,3}$/.test(f.age.trim())&&Number(f.age)<=130))return "age";
  return null;
 };
 const valid=()=>fieldError()===null;
 const err=touched?fieldError():null;
 const errText={dob:t.errDob,age:t.errAge,name:t.errName} as const;
 const submitKnown=async()=>{
  const patientId=f.known,key=patientId+"|"+f.arrival+"|"+f.kin.trim();
  if(knownIds.current?.key!==key)knownIds.current={key,caseId:uuidV4(),commandId:uuidV4()};
  const ids=knownIds.current;
  sending.current=true;setBusy(true);setNotice(null);
  try{
   // One command: the case is created with the emergency marker (EMERGENCY_KNOWN), the arrival channel and the accompanying person.
   const res=await fetch("/api/clinical/triage/emergency-intake",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",
    body:JSON.stringify(knownEmergencyBody(patientId,ids,f.arrival,f.kin))});
   let value:Record<string,unknown>|null=null;
   try{value=await res.json();}catch{value=null;}
   if(res.status===200&&value&&value.caseId===ids.caseId&&typeof value.revision==="number"&&Number.isSafeInteger(value.revision)&&typeof value.replay==="boolean"){
    setDone({patientId,caseId:ids.caseId,revision:value.revision,replay:value.replay,name:hits.find(h=>h.id===patientId)?.label??"",arrival:f.arrival,at:new Date().toISOString(),onFile:true});
    setNotice(value.replay?"replay":"ok");knownIds.current=null;
   }else setNotice(res.status===401?"e401":res.status===403||res.status===404?"e404":value?.code==="patient_deceased"?"deceased":res.status===400||res.status===409||res.status===422?"invalid":"e503");
  }catch{setNotice("e503");}
  finally{sending.current=false;setBusy(false);}
 };
 useForgetOnNewPerson(()=>{setPending(null);setF(emptyArrival());setConcern("");setDone(null);setNotice(null);});
 const submit=async()=>{
  if(sending.current||done)return;
  if(embedded&&f.known&&!pending){await submitKnown();return;}
  if(!pending&&!valid()){setTouched(true);setNotice("invalid");return;}
  const headers=csrfHeader();
  const csrf=headers["x-synq-ops-csrf"];
  const previous=pending;
  // The same person after signing in again repeats the same request; for anybody else it is forgotten.
  if(previous&&previous.csrf!==csrf){const hands=await handsSince(previous.csrf,csrf,staff);if(sending.current)return;if(hands==="wait"){setNotice("e401");return;}if(hands==="same")previous.csrf=csrf;}
  if(previous&&previous.csrf!==csrf){setPending(null);setF(emptyArrival());setNotice("reconcile");return;}
  const request=previous??{body:JSON.stringify(body()),csrf};
  setPending(request);sending.current=true;setBusy(true);setNotice(null);
  try{
   const res=await fetch("/api/clinical/triage/emergency-intake",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...headers},cache:"no-store",credentials:"same-origin",redirect:"error",body:request.body});
   let value:Record<string,unknown>|null=null;
   try{value=await res.json();}catch{value=null;}
   if(csrfHeader()["x-synq-ops-csrf"]!==csrf){setPending(null);setF(emptyArrival());setNotice("reconcile");return;}
   if(res.status===200&&value&&typeof value.patientId==="string"&&uuid.test(value.patientId)&&typeof value.caseId==="string"&&uuid.test(value.caseId)&&typeof value.revision==="number"&&Number.isSafeInteger(value.revision)&&value.revision>0&&value.identityStatus==="PROVISIONAL"&&value.stage==="ARRIVED"&&typeof value.replay==="boolean"){
    setDone({patientId:value.patientId,caseId:value.caseId,revision:value.revision,replay:value.replay,name:f.name.trim(),arrival:f.arrival,at:new Date().toISOString()});
    setNotice(value.replay?"replay":"ok");setPending(null);
   }else if(res.status===401){
    // Not recorded; without an earlier unanswered try the form opens again, else the original request stays.
    if(!previous)setPending(null);setNotice("e401");
   }else if(res.status===403||res.status===404){
    setPending(null);setF(emptyArrival());setNotice(previous?"reconcile":"e404");
   }else if((res.status===400||res.status===422)&&!previous){
    setPending(null);setNotice("invalid");
   }else setNotice("e503");
  }catch{setNotice("e503");}
  finally{sending.current=false;setBusy(false);}
 };
 /** Follow-up ARRIVAL_REASON command on the registered case; the registration itself is never repeated. */
 const saveConcern=async(on:Done|null=done)=>{
  const done=on;
  const text=concern.trim();
  if(!done||!text||concernState==="busy")return;
  const key=done.caseId+"|"+text;
  if(concernId.current?.key!==key)concernId.current={key,id:uuidV4()};
  setConcernState("busy");
  try{
   const res=await fetch("/api/clinical/triage/commands/"+done.patientId+"/"+done.caseId,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},cache:"no-store",credentials:"same-origin",redirect:"error",
    body:JSON.stringify({screen:"M03-S02",commandId:concernId.current.id,expectedRevision:done.revision,action:"ARRIVAL_REASON",text})});
   setConcernState(res.status===200?"ok":res.status>=500?"lost":"fail");
   // No answer: it may be saved. The same words keep their command id.
  }catch{setConcernState("lost");}
 };
 const appendConcern=(preset:string)=>{
  if(concernState==="busy"||concernState==="ok")return;
  setConcern(prev=>{
   const clean=prev.trim();
   if(!clean)return preset;
   if(clean.toLowerCase().includes(preset.toLowerCase()))return prev;
   const next=`${clean}; ${preset}`;
   return next.length<=500?next:prev;
  });
  setConcernState("");
 };
 const nextPatient=async()=>{
  if(sending.current)return;
  if(pending){
   const ok=await ask({title:t.next,message:t.reconcile,confirmLabel:t.next,tone:"danger"});
   if(!ok)return;
  }
  setPending(null);setDone(null);setNotice(null);setTouched(false);setF(emptyArrival());setConcern("");setConcernState("");concernId.current=null;
 };
 /** Hand-offs preserve both URL query params and in-memory patient handoff context. */
 const caseParams=(d:Done)=>new URLSearchParams({patient:d.patientId,case:d.caseId}).toString();
 const assessHref=(d:Done)=>screenPath("M03-S03")+"?"+caseParams(d);
 const bedHref=(d:Done)=>screenPath("M04-S04")+"?"+new URLSearchParams({patientId:d.patientId}).toString();
 const chartHref=(d:Done)=>screenPath("M05-S01")+"?"+new URLSearchParams({patientId:d.patientId}).toString();
 const handoff=(patientId:string)=>(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))setPatientHandoff(patientId);};
 const isError=notice!==null&&ERRORS.has(notice);
 return <section className={styles.root} lang={lang} data-screen-id="M03-S02" aria-label={embedded?t.title:undefined}>
  {!embedded&&<div className={styles.head}><h1>{t.title}</h1>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>}
  {!done&&embedded&&<form className="cx-form" id="arr" onSubmit={e=>{e.preventDefault();void submit();}} noValidate aria-busy={busy} data-drawn-arrival="">
   <fieldset disabled={locked} className={styles.fieldsetReset}>
    <label><span>{t.dKnown}</span><select name="known" value={f.known} onChange={e=>set("known")(e.target.value)}><option value="">—</option>{hits.map(h=><option key={h.id} value={h.id}>{h.label}</option>)}</select></label>
    <label><span>{t.dArrival} *</span><select name="arrival" required value={f.arrival} onChange={e=>set("arrival")(e.target.value)}>
     {modeOptions.map(x=><option key={x} value={x}>{wayName(x)}</option>)}</select></label>
    <label htmlFor="ei-name"><span>{t.dName}</span><input id="ei-name" name="name" value={f.name} maxLength={200} spellCheck={false} autoComplete="off" aria-invalid={err==="name"} aria-describedby={err==="name"?"ei-name-err":undefined} onChange={e=>set("name")(e.target.value)}/>{err==="name"&&<span id="ei-name-err" className={styles.fieldError}>{errText.name}</span>}</label>
    <label><span>{t.dSex}</span><select name="sex" value={f.sex} onChange={e=>set("sex")(e.target.value as ""|"male"|"female")}><option value="">—</option><option value="male">{t.male}</option><option value="female">{t.female}</option></select></label>
    <label htmlFor="ei-age"><span>{t.dAge}</span><input id="ei-age" name="age" type="number" min={0} max={130} step={1} inputMode="numeric" value={f.age} autoComplete="off" aria-invalid={err==="age"} aria-describedby={err==="age"?"ei-age-err":undefined}
     onChange={e=>{const v=e.target.value;if(!locked)setF(s=>({...s,age:v,birth:v.trim()?"ESTIMATED_AGE":"UNKNOWN"}));}}/>{err==="age"&&<span id="ei-age-err" className={styles.fieldError}>{errText.age}</span>}</label>
    <label htmlFor="ei-concern-in"><span>{t.dConcern}</span><input id="ei-concern-in" name="concern" list="ei-cl" maxLength={500} value={concern} autoComplete="off" onChange={e=>{setConcern(e.target.value);setConcernState("");}}/>
     <datalist id="ei-cl">{concernOptions.map(x=><option key={x} value={x}/>)}</datalist></label>
    <label><span>{t.dKin}</span><input name="kin" type="text" maxLength={200} autoComplete="off" value={f.kin} onChange={e=>set("kin")(e.target.value)}/></label>
   </fieldset>
   {gap&&!locked&&<StateMessage kind={gap==="sDenied"?"denied":gap==="sSignin"?"login":"unavailable"} message={t[gap]+" "+t.sAfter} onRetry={gap==="sDenied"||gap==="sSignin"?undefined:()=>setSearchAgain(n=>n+1)} lang={lang}/>}
   <button className="button-primary b" type="submit" disabled={busy}><Check aria-hidden="true"/><span>{busy?t.sending:pending?t.retry:t.dSubmit}</span></button>
   {!busy&&pending&&<button className={act.secondary} type="button" onClick={()=>void nextPatient()}><UserPlus aria-hidden="true"/>{t.next}</button>}
  </form>}
  {!done&&!embedded&&<form className={styles.panel} onSubmit={e=>{e.preventDefault();void submit();}} noValidate aria-busy={busy}>
   <fieldset disabled={locked} className={styles.fieldsetReset}>
    <fieldset className={styles.group}><legend>{t.arrival}</legend><div className={styles.choices}>
     {(setting?.arrivalModes.length?setting.arrivalModes:ARRIVAL_ORDER).map(x=><label key={x} className={styles.choice}><input type="radio" name="ei-arrival" value={x} checked={f.arrival===x} onChange={()=>set("arrival")(x)}/><span>{(()=>{const I=(ARRIVAL_ICON as Record<string,LucideIcon>)[x]??MoreHorizontal;return <I aria-hidden="true"/>;})()}{wayName(x)}</span></label>)}
    </div></fieldset>
    <div className={styles.grid}>
     <label className={styles.field} htmlFor="ei-name">{t.name} <span className={styles.hint}>{t.nameHint}</span><input id="ei-name" value={f.name} maxLength={200} spellCheck={false} autoComplete="off" aria-invalid={err==="name"} aria-describedby={err==="name"?"ei-name-err":undefined} onChange={e=>set("name")(e.target.value)}/>{err==="name"&&<span id="ei-name-err" className={styles.fieldError}>{errText.name}</span>}</label>
     <label className={styles.field} htmlFor="ei-lang">{t.lang2}<select id="ei-lang" value={f.lang} onChange={e=>set("lang")(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label>
    </div>
    <fieldset className={`${styles.group} ${styles.groupSpaced}`}><legend>{t.birth}</legend><div className={styles.choices}>
     {BIRTH.map(x=><label key={x} className={styles.choice}><input type="radio" name="ei-birth" value={x} checked={f.birth===x} onChange={()=>set("birth")(x)}/><span>{(()=>{const I=BIRTH_ICON[x];return <I aria-hidden="true"/>;})()}{t.birthNames[x]}</span></label>)}
    </div></fieldset>
    {f.birth==="KNOWN"&&<div className={styles.grid}><label className={styles.field} htmlFor="ei-dob">{t.dob} <span className={styles.hint}>{t.dobHint}</span><DateInput id="ei-dob" type="date" max={facilityToday()} value={f.dob} autoComplete="off" aria-invalid={err==="dob"} aria-describedby={err==="dob"?"ei-dob-err":undefined} onChange={e=>set("dob")(e.target.value)}/>{err==="dob"&&<span id="ei-dob-err" className={styles.fieldError}>{errText.dob}</span>}</label></div>}
    {f.birth==="ESTIMATED_AGE"&&<div className={styles.grid}><label className={styles.field} htmlFor="ei-age">{t.age}<input id="ei-age" value={f.age} maxLength={3} inputMode="numeric" autoComplete="off" aria-invalid={err==="age"} aria-describedby={err==="age"?"ei-age-err":undefined} onChange={e=>set("age")(e.target.value)}/>{err==="age"&&<span id="ei-age-err" className={styles.fieldError}>{errText.age}</span>}</label></div>}
   </fieldset>
   <div className={styles.actions}>
    <button className={styles.primary} type="submit" disabled={busy}><Siren aria-hidden="true"/>{busy?t.sending:pending?t.retry:t.submit}</button>
    {!busy&&pending&&<button className={act.secondary} type="button" onClick={()=>void nextPatient()}><UserPlus aria-hidden="true"/>{t.next}</button>}
   </div>
  </form>}
  <div aria-live="polite">{notice&&!done&&<p ref={errorRef} tabIndex={-1} className={`${styles.notice} ${isError?styles.error:""}`} role={isError?"alert":"status"}>{notice==="deceased"?serverMessage("patient_deceased",lang):t[notice]}</p>}</div>
  {done&&<section ref={resultRef} tabIndex={-1} className={`${styles.panel} ${styles.result}`} aria-labelledby="ei-result">
   <h2 id="ei-result">{t.resultTitle}{!done.onFile&&<span className={styles.badge}>{t.provisional}</span>}</h2>
   <p role="status">{t[notice===null||notice==="deceased"?"ok":notice]}</p>
   <dl className={styles.summary}>
    <div><dt>{t.sumName}</dt><dd>{done.name||t.unknownName}</dd></div>
    <div><dt>{t.sumArrival}</dt><dd>{wayName(done.arrival)}</dd></div>
    <div><dt>{t.sumAt}</dt><dd>{showTime(done.at)}</dd></div>
   </dl>
   <div className={styles.presets} role="group" aria-label={t.concernQuick}>
    {concernOptions.map(preset=><button key={preset} type="button" className={styles.presetChip} disabled={concernState==="busy"||concernState==="ok"} onClick={()=>appendConcern(preset)}><Plus aria-hidden="true"/>{preset}</button>)}
   </div>
   <label className={styles.field} htmlFor="ei-concern">{t.concern} <span className={styles.hint}>{t.concernHint}</span>
    <textarea id="ei-concern" rows={2} maxLength={500} value={concern} disabled={concernState==="busy"||concernState==="ok"} onChange={e=>{setConcern(e.target.value);setConcernState("");}}/></label>
   {concernState!=="ok"&&<div className={styles.actions}><button className={act.secondary} type="button" disabled={concernState==="busy"||!concern.trim()} onClick={()=>void saveConcern(done)}><Save aria-hidden="true"/>{t.concernSave}</button></div>}
   <div aria-live="polite">{concernState==="ok"&&<p className={styles.notice}>{t.concernSaved}</p>}{concernState==="fail"&&<p className={`${styles.notice} ${styles.error}`} role="alert">{t.concernFail}</p>}{concernState==="lost"&&<p className={`${styles.notice} ${styles.error}`} role="alert">{answerLostText(lang)}</p>}</div>
   <p className={styles.hint}>{t.assessHint}</p>
   <div className={styles.actions}>
    <Link className={styles.linkPrimary} href={assessHref(done)} onClick={handoff(done.patientId)}><ClipboardCheck aria-hidden="true"/>{t.assess}</Link>
    <IfOpen screen="M04-S04"><Link className={styles.linkSecondary} href={bedHref(done)} onClick={handoff(done.patientId)}><BedDouble aria-hidden="true"/>{t.toBeds}</Link></IfOpen>
    <IfOpen screen="M05-S01"><Link className={styles.linkSecondary} href={chartHref(done)} onClick={handoff(done.patientId)}><FileText aria-hidden="true"/>{t.toChart}</Link></IfOpen>
    <button className={act.secondary} type="button" onClick={()=>void nextPatient()}><UserPlus aria-hidden="true"/>{t.another}</button>
   </div>
  </section>}
  {dialog}
 </section>;
}
