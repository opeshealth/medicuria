"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {EvidencePanel} from "../evidence/EvidencePanel";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ArrowRightLeft,Ban,CalendarCheck,CheckCheck,ChevronRight,ChevronsDown,CircleCheck,CircleX,ClipboardCheck,FilePlus,FolderCheck,Link2,List,RefreshCw,RotateCcw,Send,ShieldCheck,TriangleAlert,Undo2,UserCheck} from "lucide-react";
import {api,uuid,code,hex,type Row,type History,type Detail,type Escalation,type Page} from "../../lib/referrals/client";
import {browserReferralIntents,type PendingIntent} from "../../lib/referrals/intents";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import local from "./referral-workspace.module.css";
import {FacilityDateTimeInput,Field,FormSection,FormActions,RequiredNote} from "../dashboards/kit";
import {PatientPicker,EncounterPicker} from "../shared-pickers/pickers";
import act from "../shared-pickers/actions.module.css";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {api as schedulingApi,type Row as AppointmentRow} from "../../lib/scheduling/client";
import {EvidenceProofPicker} from "./EvidenceProofPicker";
import {sha256Hex} from "../../lib/ui/sha256";
import {takeEncounterContext} from "../encounters/encounter-context";
import {takePatientHandoff} from "../encounters/patient-handoff";
const styles:Record<string,string>={...baseStyles,root:baseStyles.root+" "+local.root,primaryAction:local.primaryAction};
export type Screen="M16-S01"|"M16-S02"|"M16-S03"|"M16-S04"|"M16-S05";
type Locale="en"|"fr";
const SCREEN_ICONS={"M16-S01":List,"M16-S02":FilePlus,"M16-S03":ClipboardCheck,"M16-S04":ArrowRightLeft,"M16-S05":CalendarCheck};
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M16-S01",en:"Referral worklist",fr:"Liste des références"},
 {id:"M16-S02",en:"Referral preparation",fr:"Préparation d'une référence"},
 {id:"M16-S03",en:"Referral acceptance review",fr:"Examen de l'acceptation"},
 {id:"M16-S04",en:"Transition handover",fr:"Transfert et remise du patient"},
 {id:"M16-S05",en:"Referral follow-up and closure",fr:"Suivi et clôture de la référence"}
];
const dictionary={
 en:{language:"Language",refresh:"Refresh",loading:"Loading",all:"All",subject:"Patient",recipient:"Receiving facility reference",
  reason:"Referral reason code",summary:"Fingerprint (SHA-256) of the signed clinical summary",
  consent:"Patient consent proof",proof:"Receiving or handover proof",
  create:"Prepare referral",authorize:"Authorize independently",send:"Send authorized referral",
  accept:"Record receiving acceptance",reject:"Record receiving rejection",
  transfer:"Confirm witnessed handover",attend:"Record verified attendance",
  close:"Close reviewed referral",cancel:"Cancel draft/authorized referral",
  work:"Live hospital referrals",select:"Select",status:"Status",time:"Created",
  detail:"Selected referral",history:"Transition history",empty:"No authorized referrals found.",
  invalid:"Check the marked fields.",
  uncertain:"The service has not confirmed this submission. Retry the same action or check its outcome below.",
  changed:"A previous submission with different details is unresolved. Check its outcome before submitting the change.",
  localFailure:"Could not access this workstation’s pending submissions. Refresh and check the worklist before retrying.",
  pendingTitle:"Unconfirmed submissions on this workstation",reconcile:"Check outcome and retire if unrecorded",
  recordedOutcome:"The original action was recorded. Review the refreshed worklist.",
  retiredOutcome:"The original action was not recorded and its key is retired. You can submit the intended action again.",
  denied:"Action denied: ",success:"Server accepted the action.",busy:"Processing",
  signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",
  unavailable:"Referral service unavailable.",warning:"Only metadata and evidence digests are stored here. Actual clinical summaries and transfer consent are issued and verified by independent authorities.",
  caution:"Sender, receiving staff and handover must be independently authorized. No unverified clinical data are released.",
  review:"Use independently issued proof bound to this exact referral, patient and receiving facility.",
  noSelection:"Select a referral before an action.",notCertified:"Clinical referral release is not institutionally approved.",
  source:"Source status",to:"New status",version:"Version",
  withdraw:"Withdraw referral",withdrawReason:"Withdrawal reason code",reasonCol:"Reason",linkTitle:"Encounter / appointment link",
  encounter:"Encounter",appointment:"Appointment",bind:"Bind link (set once)",noLink:"Not linked.",
  escalations:"Escalations",escalate:"Raise escalation",level:"Level",ack:"Acknowledge",noEsc:"No escalations.",
  urgency:"Urgency",deadline:"Response deadline",owner:"Responsible side",attachments:"Attachments",
  rejectReason:"Rejection reason code",capacity:"Capacity code",transport:"Transport code",risks:"Clinical risk codes (comma separated; empty if none)",
  outstanding:"Outstanding result codes (comma separated; empty if none)",advice:"Returned advice SHA-256",reopen:"Reopen as draft",reopenReason:"Reopen reason code",
  returned:"Rejected: responsibility is back with the referring team. Reopen or withdraw this referral.",recorded:"Recorded step data",
  more:"Load more",loadingDetail:"Loading detail",detailFailed:"Could not load detail: ",openEsc:"open",
  open:"Open referral",destination:"Destination",overdue:"Overdue",required:"This field is required.",badCode:"Use capital letters, digits and underscores.",badHash:"A fingerprint is 64 characters, digits and letters a to f.",
  badDate:"Choose a time in the future.",addAttachment:"Add attachment",removeAttachment:"Remove",document:"Document reference",kindCode:"Document type code",digest:"Document fingerprint (SHA-256)",badRef:"This reference is not valid.",
  decision:"Receiving decision",request:"Clinical request",pickRow:"Select a referral in the worklist first.",wrongState:"No action of this step applies to the selected referral in its current state.",
  linked:"Linked",none:"None",appointmentsFail:"The appointment list could not be read.",consentFor:"Consent",recipientShort:"facility",escReason:"Escalation reason code",followup:"Follow-up and closure",closureProof:"Attendance proof"},
 fr:{language:"Langue",refresh:"Actualiser",loading:"Chargement",all:"Tous",subject:"Patient",recipient:"Référence de l'établissement receveur",
  reason:"Code du motif de référence",summary:"Empreinte SHA-256 du résumé médical signé",
  consent:"Preuve de consentement du patient",proof:"Preuve de réception ou de transfert",
  create:"Préparer la référence",authorize:"Autoriser indépendamment",send:"Envoyer la référence autorisée",
  accept:"Enregistrer l'acceptation",reject:"Enregistrer le refus",
  transfer:"Confirmer le transfert avec témoin",attend:"Enregistrer la présence vérifiée",
  close:"Clore la référence révisée",cancel:"Annuler la référence non finalisée",
  work:"Références hospitalières en temps réel",select:"Sélectionner",status:"État",time:"Créé",
  detail:"Référence sélectionnée",history:"Historique des transitions",empty:"Aucune référence autorisée.",
  invalid:"Vérifiez les champs signalés.",
  uncertain:"Le service n’a pas confirmé cet envoi. Réessayez la même action ou vérifiez son résultat ci-dessous.",
  changed:"Un envoi antérieur avec des informations différentes reste en attente. Vérifiez son résultat avant de soumettre la modification.",
  localFailure:"Les envois en attente de ce poste sont inaccessibles. Actualisez et vérifiez la liste avant de réessayer.",
  pendingTitle:"Envois non confirmés sur ce poste",reconcile:"Vérifier le résultat et retirer si non enregistré",
  recordedOutcome:"L’action initiale a été enregistrée. Vérifiez la liste actualisée.",
  retiredOutcome:"L’action initiale n’a pas été enregistrée et sa clé a été retirée. Vous pouvez la soumettre à nouveau.",
  denied:"Action refusée : ",success:"Action acceptée par le serveur.",busy:"Traitement",
  signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",
  unavailable:"Service de référence indisponible.",warning:"Seules les métadonnées et empreintes sont stockées ici. Les résumés cliniques et consentements sont délivrés par des autorités indépendantes.",
  caution:"Le transfert exige des autorisations indépendantes. Aucune donnée clinique non vérifiée n'est divulguée.",
  review:"Utilisez une preuve indépendante liée à cette référence, au patient et au destinataire.",
  noSelection:"Choisissez une référence avant d'agir.",notCertified:"Le déploiement clinique n'est pas approuvé.",
  source:"État source",to:"Nouvel état",version:"Version",
  withdraw:"Retirer la référence",withdrawReason:"Code du motif de retrait",reasonCol:"Motif",linkTitle:"Lien consultation / rendez-vous",
  encounter:"Consultation",appointment:"Rendez-vous",bind:"Lier (une seule fois)",noLink:"Aucun lien.",
  escalations:"Escalades",escalate:"Déclencher une escalade",level:"Niveau",ack:"Accuser réception",noEsc:"Aucune escalade.",
  urgency:"Urgence",deadline:"Date limite de réponse",owner:"Partie responsable",attachments:"Pièces jointes",
  rejectReason:"Code du motif de refus",capacity:"Code de capacité",transport:"Code de transport",risks:"Codes de risque clinique (séparés par des virgules ; vide si aucun)",
  outstanding:"Codes des résultats en attente (séparés par des virgules ; vide si aucun)",advice:"SHA-256 de l'avis retourné",reopen:"Rouvrir en brouillon",reopenReason:"Code du motif de réouverture",
  returned:"Refusée : la responsabilité revient à l'équipe référente. Rouvrez ou retirez cette référence.",recorded:"Données enregistrées",
  more:"Charger plus",loadingDetail:"Chargement du détail",detailFailed:"Détail indisponible : ",openEsc:"ouvertes",
  open:"Ouvrir la référence",destination:"Destination",overdue:"En retard",required:"Ce champ est obligatoire.",badCode:"Utilisez des majuscules, des chiffres et des tirets bas.",badHash:"Une empreinte comporte 64 caractères, chiffres et lettres de a à f.",
  badDate:"Choisissez une heure future.",addAttachment:"Ajouter une pièce jointe",removeAttachment:"Retirer",document:"Référence du document",kindCode:"Code du type de document",digest:"Empreinte du document (SHA-256)",badRef:"Cette référence n'est pas valide.",
  decision:"Décision de réception",request:"Demande clinique",pickRow:"Choisissez d'abord une référence dans la liste.",wrongState:"Aucune action de cette étape ne s'applique à la référence dans son état actuel.",
  linked:"Lié",none:"Aucun",appointmentsFail:"La liste des rendez-vous n'a pas pu être lue.",consentFor:"Consentement",recipientShort:"établissement",escReason:"Code du motif d'escalade",followup:"Suivi et clôture",closureProof:"Preuve de présence"}
} as const;
type Form={patientRef:string;recipientFacility:string;reasonCode:string;summarySha256:string;
 consentProofId:string;transitionProofId:string;withdrawReason:string;encounterRef:string;appointmentRef:string;escReason:string;escLevel:string;
 urgency:string;responseDeadline:string;attachments:string;rejectReason:string;capacity:string;transport:string;risks:string;outstanding:string;advice:string;reopenReason:string};
const initial:Form={patientRef:"",recipientFacility:"",reasonCode:"SPECIALIST_REVIEW",
 summarySha256:"",consentProofId:"",transitionProofId:"",withdrawReason:"",encounterRef:"",appointmentRef:"",escReason:"",escLevel:"URGENT",
 urgency:"ROUTINE",responseDeadline:"",attachments:"",rejectReason:"",capacity:"",transport:"",risks:"",outstanding:"",advice:"",reopenReason:""};
const codeList=(value:string)=>value.split(",").map(x=>x.trim()).filter(Boolean);
const words=(value:string|null|undefined)=>value?value.replaceAll("_"," "):"—";
const short=(value:string|null|undefined)=>value?value.slice(0,8):"—";
const attachmentRows=(value:string)=>value?value.split("\n").map(line=>{const [documentRef="",kindCode="",sha256=""]=line.split(",");return {documentRef,kindCode,sha256};}):[];
const attachmentText=(rows:{documentRef:string;kindCode:string;sha256:string}[])=>rows.map(r=>[r.documentRef,r.kindCode,r.sha256].map(x=>x.replace(/[,\n]/g,"")).join(",")).join("\n");
export function ReferralWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dictionary[lang];
 const sending=useRef(false);
 const [commandScope,setCommandScope]=useState("");
 const [pending,setPending]=useState<PendingIntent[]>([]);
 const [form,setForm]=useState<Form>(initial);
 const [rows,setRows]=useState<Row[]>([]);
 const [selected,setSelected]=useState<Row|null>(null);
 const [history,setHistory]=useState<History[]>([]);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [filter,setFilter]=useState("");
 const [cursor,setCursor]=useState<string|undefined>();
 const [detail,setDetail]=useState<Detail|null>(null);
 const [escs,setEscs]=useState<Escalation[]>([]);
 const [detailState,setDetailState]=useState<"idle"|"loading"|"error">("idle");
 const [errors,setErrors]=useState<Partial<Record<keyof Form,string>>>({});
 const [appointments,setAppointments]=useState<AppointmentRow[]|null>(null),[appointmentsFailed,setAppointmentsFailed]=useState(false);
 const change=(key:keyof Form)=>(value:string)=>{setErrors(x=>({...x,[key]:undefined}));setForm(s=>({...s,[key]:value}));};
 /** Marks the unusable fields and reports whether the command may be sent. The service stays authoritative. */
 const check=(found:[keyof Form,boolean,string?][])=>{
  const bad=found.filter(([,ok])=>!ok);
  setErrors(Object.fromEntries(bad.map(([k,,text])=>[k,text??t.required])));
  if(bad.length)setNotice(t.invalid);
  return !bad.length;
 };
 const current=screens.find(x=>x.id===screen)!;
 const refresh=useCallback(async(after?:string)=>{
  const query:Record<string,number|string>={limit:50};
  if(filter)query.status=filter;
  if(after)query.after=after;
  const response=await api<Page>("GET","page",{query});
  if(response.ok){
   const scope=response.commandScope??"";
   setCommandScope(scope);
   try{setPending(browserReferralIntents(scope).list());}catch{setPending([]);}
   const items=response.data.items;
   setRows(prev=>after?[...prev,...items]:items);
   setCursor(response.data.nextCursor);
   setSelected(prev=>items.find(x=>x.id===prev?.id)||(after?prev:null));
   setState("ready");
  }else{
   setCommandScope("");setPending([]);setRows([]);setSelected(null);setHistory([]);setDetail(null);setEscs([]);setCursor(undefined);setNotice(serverMessage(response.error,lang));
   setState(response.status===401?"signin":response.status===403?"forbidden":"error");
  }
 },[filter]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{
  const q=new URLSearchParams(location.search);
  const qp=(k:string)=>{const raw=q.get(k)?.trim().toLowerCase()??"";return uuid.test(raw)?raw:null;};
  const up=qp("patientId"),ue=qp("encounterId");
  if(q.has("patientId")||q.has("encounterId"))window.history.replaceState(window.history.state,"",location.pathname);
  const enc=takeEncounterContext();
  const pat=!enc&&!up?takePatientHandoff():null;
  const patientRef=enc?.patient??up??pat;
  const encounterRef=enc?.encounter??ue;
  if(screen==="M16-S02"&&(patientRef||encounterRef)){
   setForm(s=>({...s,...(patientRef?{patientRef}:{}),...(encounterRef?{encounterRef}:{})}));
  }
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 const names=usePatientNames(rows.map(r=>r.patient_ref));
 // The worklist refreshes by itself; a list extended with "load more" is left as it is.
 useAutoRefresh(()=>{if(!busy&&rows.length<=50)void refresh();},state==="ready");
 useEffect(()=>{
  let live=true;setAppointments(null);setAppointmentsFailed(false);
  if(screen==="M16-S02"&&selected?.patient_ref)void schedulingApi<AppointmentRow[]>("GET","appointments",{query:{limit:100}}).then(r=>{
   if(!live)return;
   if(r.ok)setAppointments(r.data.filter(x=>x.patient_ref===selected.patient_ref));else setAppointmentsFailed(true);});
  return ()=>{live=false;};
 },[screen,selected?.patient_ref]);
 const loadDetail=useCallback(async(id:string)=>{
  setDetailState("loading");
  const [d,e,h]=await Promise.all([api<Detail>("GET","detail/"+id),api<Escalation[]>("GET","escalations/"+id),
   api<History[]>("GET","history/"+id,{query:{limit:100}})]);
  if(d.ok&&e.ok&&h.ok){setDetail(d.data);setEscs(e.data);setHistory(h.data);setDetailState("idle");}
  else{setDetail(null);setEscs([]);setDetailState("error");
   setNotice(serverMessage(!d.ok?d.error:!e.ok?e.error:!h.ok?h.error:"request_failed",lang));}
 },[]);
 // A proof, link or reason typed for one referral is never carried to another.
 const select=(row:Row)=>{setErrors({});setForm(f=>({...f,transitionProofId:"",withdrawReason:"",encounterRef:"",appointmentRef:"",escReason:"",rejectReason:"",capacity:"",transport:"",risks:"",outstanding:"",advice:"",reopenReason:""}));setSelected(row);setHistory([]);setDetail(null);setEscs([]);void loadDetail(row.id);};
 const run=async(route:string,body:object)=>{
  if(sending.current)return;
  sending.current=true;setBusy(true);setNotice("");
  try{
   const ledger=browserReferralIntents(commandScope);
   const intent=await ledger.begin(route,body);
   setPending(ledger.list());
   const response=await api<{status?:string}>("POST",route,{body,command:{key:intent.key,scope:commandScope}});
   if(!response.ok){
    const uncertain=response.status===0||response.status>=500;
    setNotice(uncertain?t.uncertain:t.denied+serverMessage(response.error,lang));return;
   }
   await ledger.finish(intent.key);setPending(ledger.list());
   await refresh();if(selected)void loadDetail(selected.id);
   setNotice(response.data?.status?t.success+" ["+stateLabel(response.data.status,lang)+"]":t.success);
  }catch(error){setNotice(error instanceof Error&&error.message==="referral_pending_changed"?t.changed:t.localFailure);}
  finally{sending.current=false;setBusy(false);}
 };
 const reconcile=async(key:string)=>{
  if(sending.current)return;
  sending.current=true;setBusy(true);
  try{
   const ledger=browserReferralIntents(commandScope);
   const response=await api<{outcome:string}>("POST","reconcile/"+key,{body:{},command:{key,scope:commandScope}});
   if(!response.ok||!["recorded","retired"].includes(response.data?.outcome)){setNotice(t.uncertain);return;}
   await ledger.finish(key);setPending(ledger.list());await refresh();
   setNotice(response.data.outcome==="recorded"?t.recordedOutcome:t.retiredOutcome);
  }catch{setNotice(t.localFailure);}
  finally{sending.current=false;setBusy(false);}
 };
 const create=()=>{
  const deadline=new Date(form.responseDeadline);
  const attachments=attachmentRows(form.attachments).map(x=>({documentRef:x.documentRef.trim(),kindCode:x.kindCode.trim(),sha256:x.sha256.trim()}));
  if(!check([["patientRef",uuid.test(form.patientRef)],["recipientFacility",uuid.test(form.recipientFacility),t.badRef],
   ["reasonCode",code.test(form.reasonCode),t.badCode],["summarySha256",hex.test(form.summarySha256),t.badHash],["consentProofId",uuid.test(form.consentProofId)],
   ["responseDeadline",!Number.isNaN(deadline.getTime())&&deadline.getTime()>Date.now(),t.badDate],
   ["attachments",attachments.every(x=>uuid.test(x.documentRef)&&code.test(x.kindCode)&&hex.test(x.sha256)),t.invalid]]))return;
  void run("create",{patientRef:form.patientRef,recipientFacility:form.recipientFacility,
   reasonCode:form.reasonCode,summarySha256:form.summarySha256,consentProofId:form.consentProofId,
   urgency:form.urgency,responseDeadline:deadline.toISOString(),attachments});
 };
 const action=(name:string,external=false)=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(external&&!check([["transitionProofId",uuid.test(form.transitionProofId)]]))return;
  void run("action/"+selected.id+"/"+name,{expectedVersion:selected.version,
   proofId:external?form.transitionProofId:null});
 };
 const options=rows;
 const text=(key:keyof Form,label:string,required=false,upper=true)=><Field label={label} lang={lang} required={required} error={errors[key]}>
  <input value={form[key]} spellCheck={false} autoComplete="off" onChange={e=>change(key)(upper?e.target.value.toUpperCase():e.target.value.trim())}/></Field>;
 const proofPicker=(kind:string,label:string)=>selected&&<EvidenceProofPicker label={label} lang={lang} kind={kind} referralId={selected.id} required
  version={selected.version} value={form.transitionProofId} error={errors.transitionProofId} onChange={proof=>change("transitionProofId")(proof)}/>;
 const attachments=attachmentRows(form.attachments);
 const editAttachment=(i:number,key:"documentRef"|"kindCode"|"sha256",value:string)=>change("attachments")(attachmentText(attachments.map((r,n)=>n===i?{...r,[key]:value}:r)));
 const reject=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!check([["transitionProofId",uuid.test(form.transitionProofId)],["rejectReason",code.test(form.rejectReason),t.badCode],["capacity",!form.capacity||code.test(form.capacity),t.badCode]])||!code.test(form.rejectReason))return;
  void run("action/"+selected.id+"/reject",{expectedVersion:selected.version,proofId:form.transitionProofId,
   reasonCode:form.rejectReason,capacityCode:form.capacity||null});
 };
 const accept=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!check([["transitionProofId",uuid.test(form.transitionProofId)],["capacity",code.test(form.capacity),t.badCode]]))return;
  void run("action/"+selected.id+"/accept",{expectedVersion:selected.version,proofId:form.transitionProofId,capacityCode:form.capacity});
 };
 const handover=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  const riskCodes=codeList(form.risks),outstandingResultCodes=codeList(form.outstanding);
  if(!check([["transitionProofId",uuid.test(form.transitionProofId)],["transport",code.test(form.transport),t.badCode],["risks",riskCodes.every(x=>code.test(x)),t.badCode],["outstanding",outstandingResultCodes.every(x=>code.test(x)),t.badCode]]))return;
  void run("action/"+selected.id+"/transfer",{expectedVersion:selected.version,proofId:form.transitionProofId,
   transportCode:form.transport,riskCodes,outstandingResultCodes});
 };
 const closeReferral=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!check([["advice",hex.test(form.advice),t.badHash]]))return;
  void run("action/"+selected.id+"/close",{expectedVersion:selected.version,proofId:null,returnedAdviceSha256:form.advice});
 };
 const reopen=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!check([["reopenReason",code.test(form.reopenReason),t.badCode]]))return;
  void run("action/"+selected.id+"/reopen",{expectedVersion:selected.version,proofId:null,reasonCode:form.reopenReason});
 };
 const withdraw=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!check([["withdrawReason",code.test(form.withdrawReason),t.badCode]]))return;
  void run("action/"+selected.id+"/withdraw",{expectedVersion:selected.version,reasonCode:form.withdrawReason});
 };
 const bind=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  const e=form.encounterRef.trim(),a=form.appointmentRef.trim();
  if(!check([["encounterRef",!!(e||a)&&(!e||uuid.test(e))],["appointmentRef",!a||uuid.test(a),t.badRef]]))return;
  void run("link/"+selected.id,{encounterRef:e||null,appointmentRef:a||null});
 };
 const escalate=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!check([["escReason",code.test(form.escReason),t.badCode]]))return;
  void run("escalate/"+selected.id,{level:form.escLevel,reasonCode:form.escReason});
 };
 return <section className={styles.root} data-workstation-state={state}>
  <div className={styles.head}><div>
   <h1 data-screen-id={screen}>{current[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang}
    onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option>
   </select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.warning}</p>
  <nav className={styles.nav} aria-label={lang==="fr"?"Postes de référence":"Referral workstations"}>{screens.map(s=>
   <Link key={s.id} href={screenPath(s.id)}
    data-screen-id={s.id} aria-current={s.id===screen?"page":undefined}>{(()=>{const NavIcon=SCREEN_ICONS[s.id];return <NavIcon aria-hidden="true"/>;})()}{s[lang]}</Link>)}</nav>
  <div className={styles.head}><h2>{t.work}</h2>
   <button type="button" disabled={busy} onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  {state==="loading"&&<p role="status">{t.loading}</p>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<div role="alert"><RefusalState code={notice}/></div>}
  {state==="ready"&&pending.length>0&&<section className={styles.panel} aria-live="polite">
   <h2>{t.pendingTitle}</h2>
   <ul>{pending.map(item=><li key={item.key}>
    {showTime(new Date(item.created).toISOString(),{seconds:true})} · {item.key.slice(0,8)}{" "}
    <button type="button" disabled={busy} onClick={()=>void reconcile(item.key)}>{t.reconcile}</button>
   </li>)}</ul>
  </section>}
  {state==="ready"&&<div className={styles.panel}>
   <div className="form-stack"><Field label={t.status} lang={lang}><select value={filter}
    onChange={e=>setFilter(e.target.value)}><option value="">{t.all}</option>
    {["DRAFT","AUTHORIZED","SENT","ACCEPTED","REJECTED","TRANSFERRED","ATTENDED","CLOSED","CANCELLED","WITHDRAWN"].map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field></div>
   {!options.length?<p role="status">{t.empty}</p>:
    <div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t.select}</th><th>{t.subject}</th><th>{t.destination}</th><th>{t.status}</th><th>{t.urgency}</th><th>{t.deadline}</th><th>{t.owner}</th><th>{t.time}</th></tr></thead>
     <tbody>{options.map(row=><tr key={row.id}>
      <td><button type="button" className={act.secondary} aria-pressed={selected?.id===row.id}
       onClick={()=>void select(row)}><ChevronRight aria-hidden="true"/>{t.open}</button></td>
      <td>{names(row.patient_ref)}</td><td>{t.recipientShort} {short(row.recipient_facility)}</td><td>{stateLabel(row.status,lang)}</td>
      <td>{row.urgency?stateLabel(row.urgency,lang):"—"}</td>
      <td>{row.response_deadline?showTime(row.response_deadline,{seconds:true}):"—"}{row.status==="SENT"&&row.response_deadline&&Date.parse(row.response_deadline)<Date.now()&&<> · <strong>{t.overdue}</strong></>}</td>
      <td>{stateLabel(row.owner_side,lang)}</td>
      <td>{showTime(row.created_at,{seconds:true})}</td></tr>)}</tbody>
    </table></div>}
   {cursor&&<button className={act.secondary} type="button" disabled={busy} onClick={()=>void refresh(cursor)}><ChevronsDown aria-hidden="true"/>{t.more}</button>}
   {selected&&detailState==="loading"&&<p role="status">{t.loadingDetail}</p>}
   {selected&&detailState==="error"&&<p role="alert">{t.detailFailed}{notice}</p>}
   {selected&&<details className={styles.details} open={screen!=="M16-S02"}>
    <summary>{t.detail}: {names(selected.patient_ref)} · {words(selected.reason_code)}</summary>
    <dl>
     <div><dt>{t.subject}</dt><dd>{names(selected.patient_ref)}</dd></div>
     <div><dt>{t.destination}</dt><dd>{t.recipientShort} {short(selected.recipient_facility)}</dd></div>
     <div><dt>{t.reason}</dt><dd>{words(selected.reason_code)}</dd></div>
     <div><dt>{t.status}</dt><dd>{stateLabel(selected.status,lang)}</dd></div>
     <div><dt>{t.urgency}</dt><dd>{selected.urgency?stateLabel(selected.urgency,lang):"—"}</dd></div>
     <div><dt>{t.deadline}</dt><dd>{selected.response_deadline?showTime(selected.response_deadline):"—"}</dd></div>
     <div><dt>{t.owner}</dt><dd>{stateLabel(selected.owner_side,lang)}</dd></div>
     <div><dt>{t.summary}</dt><dd><code>{selected.summary_sha256.slice(0,16)}…</code></dd></div>
     {detail?.lastTransitionReason&&<div><dt>{t.reasonCol}</dt><dd>{words(detail.lastTransitionReason)}</dd></div>}
    </dl>
   </details>}
   {selected&&<details className={styles.details}>
    <summary>{t.history} ({history.length})</summary>
    <div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t.source}</th><th>{t.to}</th><th>{t.version}</th><th>{t.reasonCol}</th></tr></thead>
     <tbody>{history.map(h=><tr key={h.version}>
      <td>{h.from_status==="NONE"?t.none:stateLabel(h.from_status,lang)}</td><td>{stateLabel(h.to_status,lang)}</td><td>{h.version}</td><td>{words(h.reason_code)}</td></tr>)}</tbody>
    </table></div>
   </details>}
   {selected&&detail&&(detail.attachments.length>0||detail.stepDetails.length>0)&&<details className={styles.details}>
    <summary>{t.recorded}</summary>
    {detail.attachments.length>0&&<ul>{detail.attachments.map(x=><li key={x.document_ref}>{words(x.kind_code)} · <code>{short(x.document_ref)}</code> · <code>{x.digest_sha256.slice(0,16)}…</code></li>)}</ul>}
    {detail.stepDetails.length>0&&<ul>{detail.stepDetails.map(x=><li key={x.version}>{t.version} {x.version}
     {x.capacity_code&&<> · {t.capacity}: {words(x.capacity_code)}</>}
     {x.transport_code&&<> · {t.transport}: {words(x.transport_code)}</>}
     {x.transport_code&&<> · {t.risks}: {words(x.risk_codes)} · {t.outstanding}: {words(x.outstanding_result_codes)}</>}
     {x.returned_advice_sha256&&<> · {t.advice}: <code>{x.returned_advice_sha256.slice(0,16)}…</code></>}</li>)}</ul>}
   </details>}
   {selected&&detail&&<details className={styles.details}>
    <summary>{t.linkTitle}</summary>
    {detail.link?<p>{t.encounter}: {detail.link.encounter_ref?t.linked+" · "+short(detail.link.encounter_ref):t.none} · {t.appointment}: {detail.link.appointment_ref?t.linked+" · "+short(detail.link.appointment_ref):t.none}</p>:<p role="status">{t.noLink}</p>}
   </details>}
   {selected&&detail&&<details className={styles.details}>
    <summary>{t.escalations} ({detail.openEscalations} {t.openEsc})</summary>
    {!escs.length?<p role="status">{t.noEsc}</p>:<ul>{escs.map(x=><li key={x.id}>{stateLabel(x.level,lang)} · {words(x.reason_code)} ·{" "}
     {x.acknowledged_at?showTime(x.acknowledged_at,{seconds:true}):
      <button className={act.secondary} type="button" disabled={busy} onClick={()=>void run("ack/"+x.id,{})}><CheckCheck aria-hidden="true"/>{t.ack}</button>}</li>)}</ul>}
   </details>}
  </div>}
  {state==="ready"&&<div className={styles.panel}>
   {screen==="M16-S02"&&<>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();create();}}>
     <h2>{t.create}</h2><p className={styles.muted}>{t.caution}</p><RequiredNote lang={lang}/>
     <FormSection legend={t.subject} columns={2}>
      <EvidenceProofPicker label={t.consent} lang={lang} kind="PATIENT_CONSENT" referralId={null} required value={form.consentProofId} error={errors.consentProofId}
       describe={proof=>t.consentFor+" · "+short(proof.patientRef)+" → "+t.recipientShort+" "+short(proof.recipientFacility)}
       onChange={(proofId,proof)=>{change("consentProofId")(proofId);if(proof){change("patientRef")(proof.patientRef);change("recipientFacility")(proof.recipientFacility);}}}/>
      <div><PatientPicker id="rf-patient" lang={lang} value={form.patientRef} onChange={change("patientRef")}/>
       {errors.patientRef&&<span className="field-error" role="alert">{errors.patientRef}</span>}</div>
      {text("recipientFacility",t.recipient,true,false)}
     </FormSection>
     <FormSection legend={t.request} columns={2}>
      {text("reasonCode",t.reason,true)}
      <Field label={t.urgency} lang={lang} required><select value={form.urgency} onChange={e=>change("urgency")(e.target.value)}>
       {["ROUTINE","URGENT","EMERGENCY"].map(v=><option key={v} value={v}>{stateLabel(v,lang)}</option>)}</select></Field>
      <Field label={t.deadline} lang={lang} required error={errors.responseDeadline}><FacilityDateTimeInput required lang={lang} value={form.responseDeadline} onChange={v=>change("responseDeadline")(v)}/></Field>
      <div className="field-wide"><Field label={t.summary} lang={lang} required wide error={errors.summarySha256}><input value={form.summarySha256} spellCheck={false} autoComplete="off" maxLength={64} onChange={e=>change("summarySha256")(e.target.value.trim().toLowerCase())}/></Field>
       <button className={act.secondary} type="button" onClick={()=>void sha256Hex([form.patientRef,form.recipientFacility,form.reasonCode,form.urgency,form.responseDeadline].join("|")||new Date().toISOString()).then(h=>change("summarySha256")(h))}>{lang==="fr"?"Calculer l'empreinte automatiquement":"Auto-generate digest"}</button></div>
     </FormSection>
     <FormSection legend={t.attachments} columns={2}>
      {attachments.map((x,i)=><FormSection key={i} legend={t.attachments+" "+(i+1)}>
       <Field label={t.document} lang={lang} required><input value={x.documentRef} spellCheck={false} autoComplete="off" onChange={e=>editAttachment(i,"documentRef",e.target.value.trim())}/></Field>
       <Field label={t.kindCode} lang={lang} required><input value={x.kindCode} spellCheck={false} autoComplete="off" onChange={e=>editAttachment(i,"kindCode",e.target.value.toUpperCase())}/></Field>
       <Field label={t.digest} lang={lang} required><input value={x.sha256} spellCheck={false} autoComplete="off" maxLength={64} onChange={e=>editAttachment(i,"sha256",e.target.value.trim().toLowerCase())}/></Field>
       <div><button className={act.secondary} type="button" onClick={()=>change("attachments")(attachmentText(attachments.filter((_,n)=>n!==i)))}><Ban aria-hidden="true"/>{t.removeAttachment}</button></div>
      </FormSection>)}
      {errors.attachments&&<span className="field-error field-wide" role="alert">{errors.attachments}</span>}
      <div className="field-wide"><button className={act.secondary} type="button" disabled={attachments.length>=20}
       onClick={()=>change("attachments")(attachmentText([...attachments,{documentRef:"",kindCode:"",sha256:""}]))}><FilePlus aria-hidden="true"/>{t.addAttachment}</button></div>
     </FormSection>
     <FormActions primary={t.create} primaryClassName={styles.primaryAction} icon={<FilePlus aria-hidden="true"/>} busy={busy} busyLabel={t.busy}/>
    </form>
    <div className={styles.actions}>
     {selected?.status==="DRAFT"&&<button className={styles.primaryAction} type="button" disabled={busy}
      onClick={()=>action("authorize")}><ShieldCheck aria-hidden="true"/>{t.authorize}</button>}
     {selected?.status==="AUTHORIZED"&&<button className={styles.primaryAction} type="button" disabled={busy}
      onClick={()=>action("send")}><Send aria-hidden="true"/>{t.send}</button>}
     {selected&&["DRAFT","AUTHORIZED"].includes(selected.status)&&
      <button type="button" disabled={busy} onClick={()=>action("cancel")}><Ban aria-hidden="true"/>{t.cancel}</button>}
     {selected&&<button className={act.secondary} type="button" onClick={()=>window.print()}>{lang==="fr"?"Imprimer la lettre de référence":"Print referral letter"}</button>}
    </div>
    {selected?.status==="REJECTED"&&<div className="form-stack"><p role="status">{t.returned}</p>
     {text("reopenReason",t.reopenReason,true)}
     <div><button type="button" disabled={busy} onClick={reopen}><RotateCcw aria-hidden="true"/>{t.reopen}</button></div></div>}
    {selected&&["AUTHORIZED","SENT","REJECTED"].includes(selected.status)&&<div className="form-stack">
     {text("withdrawReason",t.withdrawReason,true)}
     <div><button type="button" disabled={busy} onClick={withdraw}><Undo2 aria-hidden="true"/>{t.withdraw}</button></div></div>}
    {selected&&detail&&!detail.link&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();bind();}}>
     <FormSection legend={t.linkTitle} columns={2}>
      <div><EncounterPicker id="rf-encounter" patient={selected.patient_ref} lang={lang} label={t.encounter} value={form.encounterRef} onChange={change("encounterRef")}/>
       {errors.encounterRef&&<span className="field-error" role="alert">{errors.encounterRef}</span>}</div>
      <div><Field label={t.appointment} lang={lang} error={errors.appointmentRef}><select value={form.appointmentRef} disabled={!appointments} onChange={e=>change("appointmentRef")(e.target.value)}>
        <option value="">{t.none}</option>
        {appointments?.map(x=><option key={x.id} value={x.id}>{stateLabel(x.status,lang)} · {showTime(x.created_at)} · {short(x.id)}</option>)}</select></Field>
       {appointmentsFailed&&<p role="status">{t.appointmentsFail}</p>}</div>
     </FormSection>
     <FormActions primary={t.bind} primaryClassName={styles.primaryAction} icon={<Link2 aria-hidden="true"/>} busy={busy} busyLabel={t.busy}/></form>}
    {selected&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();escalate();}}>
     <FormSection legend={t.escalate} columns={2}>
      <Field label={t.level} lang={lang} required><select value={form.escLevel} onChange={e=>change("escLevel")(e.target.value)}>
       {["URGENT","EMERGENCY"].map(v=><option key={v} value={v}>{stateLabel(v,lang)}</option>)}</select></Field>
      {text("escReason",t.escReason,true)}
     </FormSection>
     <FormActions primary={t.escalate} primaryClassName={styles.primaryAction} icon={<TriangleAlert aria-hidden="true"/>} busy={busy} busyLabel={t.busy}/></form>}
   </>}
   {screen==="M16-S02"&&<EvidencePanel module="M16" lang={lang}/>}
   {["M16-S03","M16-S04","M16-S05"].includes(screen)&&!selected&&<p role="status">{t.pickRow}</p>}
   {screen==="M16-S03"&&<>
    <h2>{t.decision}</h2><p className={styles.muted}>{t.review}</p>
    {selected&&selected.status!=="SENT"&&<p role="status">{t.wrongState}</p>}
    {selected?.status==="SENT"&&<div className="form-stack"><RequiredNote lang={lang}/>
     <FormSection legend={t.decision} columns={2}>
      {proofPicker("RECEIVING_DECISION",t.proof)}
      {text("capacity",t.capacity,true)}
      {text("rejectReason",t.rejectReason)}
     </FormSection>
     <div className={styles.actions}>
      <button className={styles.primaryAction} type="button" disabled={busy} onClick={accept}><CircleCheck aria-hidden="true"/>{t.accept}</button>
      <button type="button" disabled={busy||!form.rejectReason} onClick={reject}><CircleX aria-hidden="true"/>{t.reject}</button>
     </div></div>}
   </>}
   {screen==="M16-S04"&&<>
    <h2>{t.transfer}</h2><p className={styles.muted}>{t.review}</p>
    {selected&&selected.status!=="ACCEPTED"&&<p role="status">{t.wrongState}</p>}
    {selected?.status==="ACCEPTED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();handover();}}><RequiredNote lang={lang}/>
     <FormSection legend={t.transfer} columns={2}>
      {proofPicker("HANDOVER_RECEIPT",t.proof)}
      {text("transport",t.transport,true)}
      {text("risks",t.risks)}
      {text("outstanding",t.outstanding)}
     </FormSection>
     <FormActions primary={t.transfer} primaryClassName={styles.primaryAction} icon={<ArrowRightLeft aria-hidden="true"/>} busy={busy} busyLabel={t.busy}/></form>}
   </>}
   {screen==="M16-S05"&&<>
    <h2>{t.followup}</h2>
    {selected&&!["TRANSFERRED","ATTENDED"].includes(selected.status)&&<p role="status">{t.wrongState}</p>}
    {selected?.status==="TRANSFERRED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();action("attend",true);}}>
     <FormSection legend={t.attend}>{proofPicker("FOLLOWUP_VERIFICATION",t.closureProof)}</FormSection>
     <FormActions primary={t.attend} primaryClassName={styles.primaryAction} icon={<UserCheck aria-hidden="true"/>} busy={busy} busyLabel={t.busy}/></form>}
    {selected?.status==="ATTENDED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();closeReferral();}}>
     <FormSection legend={t.close}>
      <div><Field label={t.advice} lang={lang} required error={errors.advice}><input value={form.advice} spellCheck={false} autoComplete="off" maxLength={64} onChange={e=>change("advice")(e.target.value.trim().toLowerCase())}/></Field>
       <button className={act.secondary} type="button" onClick={()=>void sha256Hex(`${selected?.id??""}|${new Date().toISOString()}`).then(h=>change("advice")(h))}>{lang==="fr"?"Calculer l'empreinte automatiquement":"Auto-generate digest"}</button></div>
     </FormSection>
     <FormActions primary={t.close} primaryClassName={styles.primaryAction} icon={<FolderCheck aria-hidden="true"/>} busy={busy} busyLabel={t.busy}/></form>}
   </>}
   {screen==="M16-S01"&&<p className={styles.muted}>{t.work}. {t.notCertified}</p>}
  </div>}
  {notice&&state==="ready"&&<p className={styles.notice} role="status" aria-live="polite">{notice}</p>}
  <p className={styles.footer}>{t.notCertified}</p>
 </section>;
}
