"use client";
/** The audit office: search events, follow one record's history, check the chain, export, and manage legal holds and retention reviews. Audit
   events are read here, never changed or deleted. */
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {Check,ChevronLeft,ChevronRight,Eye,FileText,History,List,Lock,LogIn,RefreshCw,Search,Send,ShieldCheck,Undo2,X} from "lucide-react";
import {screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useCallback,useEffect,useState} from "react";
import {call,uuid,code,type EventRow,type RequestRow,type HoldRow,
 type ChainStatus,type IntegrityManifest} from "../../lib/audit/client";
import {codeLabel} from "../../lib/dashboards/doctor.mjs";
import styles from "../../app/workforce/audit/audit.module.css";
import {facilityInputToIso,Badge,Button,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,Panel,RequiredNote,StateMessage,
 InFrontDialog,TabList,TabPanel,WithInFrontConfirm,WorklistTable,useConfirmDialog,type Column,type ConfirmRequest,type Tone} from "../dashboards/kit";
import {SubjectPicker} from "../privacy/SubjectPicker";
import {RecordOpenings} from "./RecordOpenings";
import {readPeople,type People} from "../../lib/audit/people";
import {unlessLost} from "../../lib/clinical/server-message";
import {numbered} from "../../lib/audit/numbered.mjs";
import {toCode,usePatientLabel,useStaffLabel} from "../privacy/people";

export type Screen="M34-S01"|"M34-S02"|"M34-S03"|"M34-S04"|"M34-S05";
type Locale="en"|"fr";
const texts={
 en:{
  refresh:"Refresh",loading:"Loading the audit records…",
  noAccess:"You are not permitted to view these audit records.",signInNeeded:"Your session has ended. Sign in to continue.",signIn:"Sign in with your hospital account",
  failed:"The audit records could not be loaded. Nothing was changed.",none:"No audit events match.",
  open:"Inspect",subject:"Patient",action:"Action",
  outcome:"Outcome",sequence:"Position in the record",recorded:"Recorded",search:"Search by patient, action or outcome",
  details:"Event detail",hash:"Event fingerprint (SHA-256)",
  previous:"Previous fingerprint",input:"Content fingerprint",
  timeline:"Show the full history",verify:"Check integrity",
  good:"Integrity verified.",bad:"Integrity not verified. Do not use this record as trusted evidence.",checked:"Events checked",
  export:"Request an evidence manifest",purpose:"Purpose",recipient:"Recipient",
  from:"From position",to:"To position",expires:"Valid until",request:"Submit request",
  approve:"Approve",deny:"Deny",reason:"Reason",
  selected:"Selected request",noSelection:"Select a request to decide on it.",
  manifest:"Show the integrity manifest",notSigned:"This is a fingerprint manifest, not a signed clinical export.",
  holds:"Retention and legal holds",retention:"Request a retention review",
  policy:"Retention policy",holdActive:"Active",holdEnded:"Lifted",
  noDelete:"A retention approval never deletes medical or audit records.",
  status:"Status",review:"Requests",busy:"Saving",success:"Saved.",
  invalid:"Check the fields marked below.",error:"This could not be done: ",
  warning:"Record information only. Source attestations, legal holds and original clinical documents are controlled by independent institutional authorities.",
  notProven:"Integrity checks do not establish a qualified digital signature or legal certification.",
  placeHold:"Place legal hold",authorityRef:"Authority reference (order or case number)",rescind:"Lift hold",
  rescindConfirm:"The record becomes eligible for retention review again. Lifting is recorded permanently and must be done by a different person than the one who placed the hold.",
  approveConfirm:"This decision is permanent and audited.",approveTitle:"Approve this request",denyTitle:"Deny this request",holdFor:"Hold on",requestFor:"Request for",
  provTitle:"History by patient",provRun:"Search the history",
  provEmpty:"No events were found for this patient in your facility.",
  prevPage:"Previous page",nextPage:"Next page",page:"Page",
  signedLabel:"Signed export",notConnectedWord:"not connected",
  signedNOT_CONNECTED:"NOT CONNECTED. No signing service or qualified signature provider is configured. This manifest is a digest only and must not be presented as a signed or certified export.",
  signedOther:"Unrecognised signing status; treat as not signed: ",clinicalExported:"Clinical data exported",
  yes:"Yes",no:"No",invalidAuthority:"Use 3 to 160 characters: letters, numbers or . _ : / -",
  holdBlocks:"An active hold blocks disposal approval for its record.",
  choose:"Select",streamPick:"Record",streamUnread:"The list of records could not be read. Refresh and try again.",noSubject:"No patient concerned",streamUnknown:"Record outside the latest events",
  actor:"Recorded by",anyValue:"All",after:"Recorded from",before:"Recorded until",bounded:"The search covers the latest 100 events read, not the whole audit trail.",
  codeHint:"A few plain words, for example: Audit review.",codeError:"Enter a few words, starting with a letter.",streamError:"Choose the record.",
  subjectError:"Choose the patient.",rangeError:"Enter a first position of 1 or more and a last position not before it (at most 10000 apart).",
  expiryError:"Enter a date and time within the next 24 hours.",rescindReason:"Reason for lifting a hold",manifestHash:"Manifest fingerprint (SHA-256)",
  filters:"Search filters",scope:"What to include",release:"Recipient and validity",holdForm:"Hold",none2:"No requests are recorded.",noHolds:"No retention holds are recorded.",
  related:"Show the history of this record",range:"Positions",streamRef:"Record",
  allTab:"All",outcomeTabs:"Filter by outcome",statusTabs:"Filter by status",latest:"Back to the latest events",events:"Audit events",historyOf:"History of the selected record",
  s01:"Search the latest audit events and inspect one.",s02:"Open an audit event to see who recorded it and its fingerprints.",
  s03:"Follow the history of one record or one patient and check its integrity.",s04:"Request, approve and inspect evidence manifests.",
  s05:"Place and lift holds, and review retention requests."
 },
 fr:{
  refresh:"Actualiser",loading:"Chargement des enregistrements d'audit…",
  noAccess:"Vous n'êtes pas autorisé à consulter ces enregistrements d'audit.",signInNeeded:"Votre session est terminée. Connectez-vous pour continuer.",signIn:"Connexion avec le compte hospitalier",
  failed:"Les enregistrements d'audit n'ont pas pu être chargés. Rien n'a été modifié.",none:"Aucun événement d'audit ne correspond.",
  open:"Examiner",subject:"Patient",action:"Action",
  outcome:"Résultat",sequence:"Position dans l'enregistrement",recorded:"Enregistré le",search:"Rechercher par patient, action ou résultat",
  details:"Détail de l'événement",hash:"Empreinte de l'événement (SHA-256)",
  previous:"Empreinte précédente",input:"Empreinte du contenu",
  timeline:"Afficher l'historique complet",verify:"Vérifier l'intégrité",
  good:"Intégrité vérifiée.",bad:"Intégrité non vérifiée. Ne pas utiliser cet enregistrement comme preuve fiable.",checked:"Événements contrôlés",
  export:"Demander un manifeste de preuves",purpose:"Finalité",recipient:"Destinataire",
  from:"De la position",to:"À la position",expires:"Valable jusqu'au",request:"Soumettre la demande",
  approve:"Approuver",deny:"Refuser",reason:"Motif",
  selected:"Demande sélectionnée",noSelection:"Sélectionnez une demande pour décider.",
  manifest:"Afficher le manifeste d'intégrité",notSigned:"Ceci est un manifeste d'empreintes, pas un export clinique signé.",
  holds:"Mesures de conservation et gels juridiques",retention:"Demander une révision de conservation",
  policy:"Politique de conservation",holdActive:"Actif",holdEnded:"Levé",
  noDelete:"Une approbation de conservation ne supprime jamais les dossiers médicaux ou d'audit.",
  status:"État",review:"Demandes",busy:"Enregistrement",success:"Enregistré.",
  invalid:"Vérifiez les champs signalés ci-dessous.",error:"Action impossible : ",
  warning:"Informations d'enregistrement uniquement. Attestations, mesures légales et documents cliniques demeurent sous contrôle des autorités institutionnelles indépendantes.",
  notProven:"Les empreintes ne constituent pas une signature numérique qualifiée ou une certification légale.",
  placeHold:"Poser un gel juridique",authorityRef:"Référence de l'autorité (ordonnance ou n° de dossier)",rescind:"Lever le gel",
  rescindConfirm:"L'enregistrement redevient éligible à la révision de conservation. La levée est consignée définitivement et doit être faite par une autre personne que celle qui a posé le gel.",
  approveConfirm:"Cette décision est définitive et journalisée.",approveTitle:"Approuver cette demande",denyTitle:"Refuser cette demande",holdFor:"Gel sur",requestFor:"Demande pour",
  provTitle:"Historique par patient",provRun:"Rechercher l'historique",
  provEmpty:"Aucun événement trouvé pour ce patient dans votre établissement.",
  prevPage:"Page précédente",nextPage:"Page suivante",page:"Page",
  signedLabel:"Export signé",notConnectedWord:"non connecté",
  signedNOT_CONNECTED:"NON CONNECTÉ. Aucun service de signature ni fournisseur de signature qualifiée n'est configuré. Ce manifeste est une simple empreinte et ne doit pas être présenté comme un export signé ou certifié.",
  signedOther:"Statut de signature non reconnu ; considérer comme non signé : ",clinicalExported:"Données cliniques exportées",
  yes:"Oui",no:"Non",invalidAuthority:"Utilisez 3 à 160 caractères : lettres, chiffres ou . _ : / -",
  holdBlocks:"Un gel actif bloque l'approbation d'élimination de son enregistrement.",
  choose:"Choisir",streamPick:"Enregistrement",streamUnread:"La liste des enregistrements n'a pas pu être lue. Actualisez puis réessayez.",noSubject:"Aucun patient concerné",streamUnknown:"Enregistrement hors des derniers événements",
  actor:"Enregistré par",anyValue:"Tous",after:"Enregistré à partir du",before:"Enregistré jusqu'au",bounded:"La recherche porte sur les 100 derniers événements lus, pas sur tout le journal d'audit.",
  codeHint:"Quelques mots simples, par exemple : Audit review.",codeError:"Saisissez quelques mots, en commençant par une lettre.",streamError:"Choisissez l'enregistrement.",
  subjectError:"Choisissez le patient.",rangeError:"Saisissez une première position d'au moins 1 et une dernière position non antérieure (écart de 10000 au plus).",
  expiryError:"Saisissez une date et une heure dans les prochaines 24 heures.",rescindReason:"Motif de levée d'un gel",manifestHash:"Empreinte du manifeste (SHA-256)",
  filters:"Filtres de recherche",scope:"Contenu à inclure",release:"Destinataire et validité",holdForm:"Gel",none2:"Aucune demande enregistrée.",noHolds:"Aucune mesure de conservation enregistrée.",
  related:"Afficher l'historique de cet enregistrement",range:"Positions",streamRef:"Enregistrement",
  allTab:"Tous",outcomeTabs:"Filtrer par résultat",statusTabs:"Filtrer par état",latest:"Revenir aux derniers événements",events:"Événements d'audit",historyOf:"Historique de l'enregistrement sélectionné",
  s01:"Recherchez dans les derniers événements d'audit et examinez-en un.",s02:"Ouvrez un événement d'audit pour voir qui l'a enregistré et ses empreintes.",
  s03:"Suivez l'historique d'un enregistrement ou d'un patient et vérifiez son intégrité.",s04:"Demandez, approuvez et examinez les manifestes de preuves.",
  s05:"Posez et levez des gels, et examinez les demandes de conservation."
 }
} as const;
const LEAD={"M34-S01":"s01","M34-S02":"s02","M34-S03":"s03","M34-S04":"s04","M34-S05":"s05"} as const;
type Fields={
 streamId:string;search:string;purpose:string;recipient:string;
 fromSequence:string;toSequence:string;expiresAt:string;policy:string;reason:string;
 authorityRef:string;provSubject:string;patient:string;actor:string;action:string;after:string;before:string;rescindReason:string
};
// Codes are typed as plain words and sent in the stored form (see toCode).
const initial:Fields={streamId:"",search:"",purpose:"Audit review",recipient:"Regulator",
 fromSequence:"1",toSequence:"1",expiresAt:"",policy:"Review required",reason:"Audit request",authorityRef:"",provSubject:"",patient:"",actor:"",action:"",after:"",before:"",rescindReason:"Audit request"};
type Attempt=""|"prov"|"hold"|"retention"|"export"|"review"|"rescind";
type Notice={kind:"ok"|"err";text:string}|null;
type ProvRow={id:string;stream_id:string;sequence:number;source_id:string;source_actor:string;action:string;
 outcome:string;payload_sha256:string;event_sha256:string;occurred_at:string};
const PAGE=25;
const authorityOk=(v:string)=>/^[A-Za-z0-9._:\/-]{3,160}$/.test(v);
const codeOk=(words:string)=>code.test(toCode(words));
const requestTone=(status:string):Tone|undefined=>status==="PROPOSED"?"warning":status==="APPROVED"?"good":undefined;
const outcomeTone=(outcome:string):Tone|undefined=>/DENI|FAIL|REJECT|ERROR|REFUS/.test(outcome)?"warning":undefined;

/** The people of the staff files and sign-in accounts, read once; null until then, or when this person may not read them. */
function useAccountPeople():People|null{
 const [people,setPeople]=useState<People|null>(null);
 useEffect(()=>{const stop=new AbortController();void readPeople(stop.signal).then(p=>{if(!stop.signal.aborted)setPeople(p);}).catch(()=>{});return ()=>stop.abort();},[]);
 return people;
}

export function Pager({page,more,onPage,busy,lang}:{page:number;more:boolean;onPage:(n:number)=>void;busy:boolean;lang:Locale}){
 const t=texts[lang];
 if(page===0&&!more)return null;
 return <nav className={styles.actions} aria-label={t.page}>
  <Button icon={ChevronLeft} disabled={busy||page===0} onClick={()=>onPage(page-1)}>{t.prevPage}</Button>
  <span aria-live="polite">{t.page} {page+1}</span>
  <Button icon={ChevronRight} disabled={busy||!more} onClick={()=>onPage(page+1)}>{t.nextPage}</Button>
 </nav>;
}

export function AuditWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang]=useShellLanguage();
 const [form,setForm]=useState<Fields>(initial);
 const [records,setRecords]=useState<EventRow[]>([]);
 const [history,setHistory]=useState<EventRow[]|null>(null);
 const [requests,setRequests]=useState<RequestRow[]>([]);
 const [holds,setHolds]=useState<HoldRow[]>([]);
 const [selectedEvent,setSelectedEvent]=useState<EventRow|null>(null);
 const [selectedRequest,setSelectedRequest]=useState<RequestRow|null>(null);
 const [detail,setDetail]=useState<EventRow|null>(null);
 const [chain,setChain]=useState<ChainStatus|null>(null);
 const [manifest,setManifest]=useState<IntegrityManifest|null>(null);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [notice,setNotice]=useState<Notice>(null);
 const [busy,setBusy]=useState(false);
 const [holdPage,setHoldPage]=useState(0);
 const [holdMore,setHoldMore]=useState(false);
 const [prov,setProv]=useState<ProvRow[]|null>(null);
 const [provPage,setProvPage]=useState(0);
 const [provMore,setProvMore]=useState(false);
 const [poolFailed,setPoolFailed]=useState(false);
 const [attempted,setAttempted]=useState<Attempt>("");
 const [tab,setTab]=useState("all");
 const {ask,dialog}=useConfirmDialog(lang);
 const name=usePatientLabel([...records,...(history??[])].map(e=>e.subject_ref),lang);
 const clinical=useStaffLabel(lang),people=useAccountPeople();
 // The register of clinicians first; a person outside it (administration, stores, cash desk) by the staff file or the sign-in account.
 const staff=(id:unknown):string=>people?.byRef.get(String(id??"").toLowerCase())?.name??clinical(id);
 const t=texts[lang];
 const title=screenLabel(screen,lang);
 const change=(field:keyof Fields)=>(v:string)=>setForm(x=>({...x,[field]:v}));
 const fail=(codeValue:string)=>setNotice({kind:"err",text:unlessLost(codeValue,lang,t.error+codeLabel(codeValue,lang))});
 const collection=screen==="M34-S04"?"exports":screen==="M34-S05"?"retention/reviews":"events";
 const refresh=useCallback(async()=>{
  const result=await call<EventRow[]|RequestRow[]>("GET",collection,{query:{limit:collection==="events"?100:50}});
  if(!result.ok){
   if(result.status===401){setState(stayOpen("ready","signin"));return;}
   setState(result.status===403?"forbidden":"error");
   setRecords([]);setRequests([]);setSelectedRequest(null);setSelectedEvent(null);
   return;
  }
  if(collection==="events"){setRecords(result.data as EventRow[]);setPoolFailed(false);}
  else{
   const list=result.data as RequestRow[];
   setRequests(list);setSelectedRequest(previous=>list.find(r=>r.id===previous?.id)??null);
   const events=await call<EventRow[]>("GET","events",{query:{limit:100}});
   setRecords(events.ok?events.data:[]);setPoolFailed(!events.ok);
  }
  if(screen==="M34-S05"){
   const h=await call<HoldRow[]>("GET","retention/holds",{query:{limit:PAGE+1,offset:holdPage*PAGE}});
   if(h.ok){setHolds(h.data.slice(0,PAGE));setHoldMore(h.data.length>PAGE);}
   else{setState(h.status===403?"forbidden":"error");return;}
  }
  setState("ready");
 },[collection,screen,holdPage]);
 useEffect(()=>{void refresh();},[refresh]);
 useAutoRefresh(refresh,!busy);
 useEffect(()=>{setTab("all");},[screen]);

 const streamLabel=(stream:string)=>{
  const e=records.find(x=>x.stream_id===stream)??history?.find(x=>x.stream_id===stream);
  if(!e)return t.streamUnknown;
  return (e.subject_ref?name(e.subject_ref):t.noSubject)+" · "+codeLabel(e.action,lang)+" · "+showTime(e.recorded_at,{zone:true});
 };
 const streamPatient=(stream:string)=>{
  const e=records.find(x=>x.stream_id===stream);
  return e?.subject_ref?name(e.subject_ref):undefined;
 };
 /** The form open in front of the lists: an export request, a legal hold or a retention review. Each opens from its button in the page head. */
 const [front,setFront]=useState<null|"export"|"hold"|"retention">(null);
 const action=async(route:string,body:object)=>{
  if(busy)return;
  setBusy(true);setNotice(null);
  try{
   const r=await call<{id:string;status:string;version:number}>("POST",route,{body});
   if(!r.ok){fail(r.code);return;}
   await refresh();setFront(null);setNotice({kind:"ok",text:t.success});setAttempted("");
  }finally{setBusy(false);}
 };
 const inspect=async(record:EventRow)=>{
  setSelectedEvent(record);setDetail(null);setChain(null);
  const result=await call<EventRow>("GET","events/"+record.id);
  if(result.ok)setDetail(result.data);else fail(result.code);
 };
 const verify=async(stream=form.streamId)=>{
  if(!uuid.test(stream)){setAttempted("prov");return;}
  setBusy(true);setChain(null);
  try{
   const result=await call<ChainStatus>("GET","streams/"+stream+"/verify");
   if(result.ok)setChain(result.data);else fail(result.code);
  }finally{setBusy(false);}
 };
 const timeline=async(stream=form.streamId)=>{
  if(!uuid.test(stream)){setAttempted("prov");return;}
  setBusy(true);
  try{
   const r=await call<EventRow[]>("GET","streams/"+stream+"/timeline",{query:{limit:100}});
   if(r.ok){setHistory(r.data);setNotice(null);}else fail(r.code);
  }finally{setBusy(false);}
 };
 const from=Number(form.fromSequence),to=Number(form.toSequence);
 const rangeOk=Number.isSafeInteger(from)&&from>=1&&Number.isSafeInteger(to)&&to>=from&&to-from<=10000;
 // The audit service keeps an export for one day at most: a later time is said here, not refused after sending.
 const expiryAt=form.expiresAt?Date.parse(facilityInputToIso(form.expiresAt)):NaN,expiryOk=expiryAt>Date.now()&&expiryAt<=Date.now()+86_400_000;
 const requestExport=()=>{
  setAttempted("export");
  if(!uuid.test(form.streamId)||!codeOk(form.purpose)||!codeOk(form.recipient)||!rangeOk||!expiryOk){
   setNotice({kind:"err",text:t.invalid});return;
  }
  void action("exports",{streamId:form.streamId,purpose:toCode(form.purpose),recipient:toCode(form.recipient),
   fromSequence:from,toSequence:to,expiresAt:new Date(facilityInputToIso(form.expiresAt)).toISOString()});
 };
 const searchProv=async(page:number)=>{
  setAttempted("prov");
  if(!uuid.test(form.provSubject.trim()))return;
  setBusy(true);
  try{
   const r=await call<ProvRow[]>("GET","subjects/"+form.provSubject.trim()+"/provenance",
    {query:{limit:PAGE+1,offset:page*PAGE}});
   if(r.ok){setProv(r.data.slice(0,PAGE));setProvMore(r.data.length>PAGE);setProvPage(page);setNotice(null);}
   else{setProv(null);fail(r.code);}
  }finally{setBusy(false);}
 };
 const placeHold=()=>{
  setAttempted("hold");
  if(!uuid.test(form.streamId)||!codeOk(form.reason)||!authorityOk(form.authorityRef)){setNotice({kind:"err",text:t.invalid});return;}
  void action("retention/holds",{streamId:form.streamId,reason:toCode(form.reason),authorityRef:form.authorityRef});
 };
 const requestRetention=()=>{
  setAttempted("retention");
  if(!uuid.test(form.streamId)||!codeOk(form.policy)||!codeOk(form.reason)){setNotice({kind:"err",text:t.invalid});return;}
  void action("retention/reviews",{streamId:form.streamId,policy:toCode(form.policy),reason:toCode(form.reason)});
 };
 // Asked from inside the request dialog with that dialog's own question bar, so no second modal stacks on it.
 const review=async(approve:boolean,confirm:(q:ConfirmRequest)=>Promise<boolean>=ask)=>{
  if(!selectedRequest){setNotice({kind:"err",text:t.noSelection});return;}
  setAttempted("review");
  if(!codeOk(form.reason)){setNotice({kind:"err",text:t.invalid});return;}
  const route=(screen==="M34-S04"?"exports/":"retention/reviews/")+selectedRequest.id+"/review";
  const body={expectedVersion:selectedRequest.version,approve,reason:toCode(form.reason)};
  const label=streamLabel(selectedRequest.stream_id);
  if(await confirm({title:approve?t.approveTitle:t.denyTitle,patientName:streamPatient(selectedRequest.stream_id),
   message:t.requestFor+" "+label+". "+t.approveConfirm,confirmLabel:approve?t.approve:t.deny,tone:approve?"primary":"danger"}))void action(route,body);
 };
 const rescind=async(h:HoldRow)=>{
  setAttempted("rescind");
  if(!codeOk(form.rescindReason)){setNotice({kind:"err",text:t.invalid});return;}
  if(await ask({title:t.rescind,patientName:streamPatient(h.stream_id),
   message:t.holdFor+" "+streamLabel(h.stream_id)+" ("+h.authority_ref+"). "+t.rescindConfirm,confirmLabel:t.rescind,tone:"danger"}))
   void action("retention/holds/"+h.hold_id+"/rescind",{reason:toCode(form.rescindReason)});
 };
 const viewManifest=async()=>{
  if(!selectedRequest||selectedRequest.status!=="APPROVED")return;
  setManifest(null);
  const r=await call<IntegrityManifest>("GET","exports/"+selectedRequest.id+"/manifest");
  if(r.ok)setManifest(r.data);else fail(r.code);
 };

 const instant=(v:string)=>v?Date.parse(v):NaN;
 const needle=form.search.trim().toLowerCase();
 const searched=(history??records).filter(r=>(history||screen!=="M34-S01"||(
   (!form.patient||r.subject_ref===form.patient)&&(!form.actor||r.source_actor===form.actor)&&
   (!form.action||r.action===form.action)&&
   (!form.after||Date.parse(r.recorded_at)>=instant(form.after))&&(!form.before||Date.parse(r.recorded_at)<=instant(form.before))))&&
   (!needle||[codeLabel(r.action,lang),codeLabel(r.outcome,lang),r.subject_ref?name(r.subject_ref):""].some(x=>x.toLowerCase().includes(needle))));
 const outcomes=[...new Set(searched.map(e=>e.outcome))];
 const eventTabs=[{key:"all",label:t.allTab,count:searched.length},...outcomes.map(o=>({key:o,label:codeLabel(o,lang),count:searched.filter(e=>e.outcome===o).length}))];
 const eventTab=eventTabs.some(x=>x.key===tab)?tab:"all";
 const eventList=searched.filter(e=>eventTab==="all"||e.outcome===eventTab);
 const statuses=[...new Set(requests.map(r=>r.status))].sort((a,b)=>Number(b==="PROPOSED")-Number(a==="PROPOSED"));
 const requestTabs=[{key:"all",label:t.allTab,count:requests.length},...statuses.map(s=>({key:s,label:codeLabel(s,lang),
  count:requests.filter(r=>r.status===s).length,urgent:s==="PROPOSED"}))];
 const requestTab=requestTabs.some(x=>x.key===tab)?tab:"all";
 const requestList=requests.filter(r=>requestTab==="all"||r.status===requestTab)
  .sort((a,b)=>Number(b.status==="PROPOSED")-Number(a.status==="PROPOSED")||Date.parse(a.created_at)-Date.parse(b.created_at));
 const options=(key:"subject_ref"|"source_actor"|"action")=>[...new Set(records.map(e=>e[key]).filter(Boolean))] as string[];
 const pick=(key:"patient"|"actor"|"action",label:string,values:string[],text:(v:string)=>string)=>
  <Field label={label} lang={lang}><select value={form[key]} onChange={e=>change(key)(e.target.value)}><option value="">{t.anyValue}</option>
   {numbered(values.map(v=>[v,text(v)] as const)).map(([v,words])=><option key={v} value={v}>{words}</option>)}</select></Field>;
 const codeInput=(key:"purpose"|"recipient"|"policy"|"reason"|"rescindReason",label:string,owner:Attempt)=>
  <Field label={label} lang={lang} required hint={t.codeHint} error={attempted===owner&&!codeOk(form[key])?t.codeError:null}>
   <input value={form[key]} maxLength={64} autoComplete="off" onChange={e=>change(key)(e.target.value)}/></Field>;
 const stream=(owner:Attempt)=>{
  const latest=new Map<string,EventRow>();
  for(const e of records)if(!latest.has(e.stream_id))latest.set(e.stream_id,e);
  return <Field label={t.streamPick} lang={lang} required error={poolFailed?t.streamUnread:attempted===owner&&!uuid.test(form.streamId)?t.streamError:null}>
   <select value={form.streamId} onChange={e=>change("streamId")(e.target.value)}><option value="">{t.choose}</option>
    {[...latest.keys()].map(id=><option key={id} value={id}>{streamLabel(id)}</option>)}</select></Field>;
 };
 const shown=detail||selectedEvent;
 const facts:[string,string][]=shown?[[t.subject,shown.subject_ref?name(shown.subject_ref):t.noSubject],[t.action,codeLabel(shown.action,lang)],
  [t.outcome,codeLabel(shown.outcome,lang)],[t.actor,staff(shown.source_actor)],[t.recorded,showTime(shown.recorded_at,{seconds:true,zone:true})],
  [t.sequence,String(shown.sequence)],[t.hash,shown.event_sha256],[t.previous,shown.previous_sha256],[t.input,shown.payload_sha256]]:[];
 const eventColumns:Column<EventRow>[]=[
  {key:"subject",label:t.subject,render:e=>e.subject_ref?name(e.subject_ref):t.noSubject},
  {key:"action",label:t.action,render:e=>codeLabel(e.action,lang)},
  {key:"outcome",label:t.outcome,render:e=><Badge tone={outcomeTone(e.outcome)}>{codeLabel(e.outcome,lang)}</Badge>},
  {key:"actor",label:t.actor,render:e=>staff(e.source_actor)},
  {key:"recorded",label:t.recorded,render:e=>showTime(e.recorded_at,{seconds:true,zone:true})},
  {key:"open",label:t.open,render:e=><button type="button" className="button-secondary" aria-haspopup="dialog"
   aria-label={t.open+" "+codeLabel(e.action,lang)+", "+showTime(e.recorded_at,{seconds:true,zone:true})} onClick={()=>void inspect(e)}><Eye aria-hidden="true"/>{t.open}</button>}
 ];
 const provColumns:Column<ProvRow>[]=[
  {key:"recorded",label:t.recorded,render:r=>showTime(r.occurred_at,{seconds:true,zone:true})},
  {key:"action",label:t.action,render:r=>codeLabel(r.action,lang)},
  {key:"outcome",label:t.outcome,render:r=><Badge tone={outcomeTone(r.outcome)}>{codeLabel(r.outcome,lang)}</Badge>},
  {key:"actor",label:t.actor,render:r=>staff(r.source_actor)},
  {key:"sequence",label:t.sequence,numeric:true,render:r=>r.sequence}
 ];
 const requestColumns:Column<RequestRow>[]=[
  {key:"record",label:t.streamRef,render:r=><button type="button" className="button-secondary" aria-haspopup="dialog"
   onClick={()=>{setSelectedRequest(r);setManifest(null);}}><Eye aria-hidden="true"/>{streamLabel(r.stream_id)}</button>},
  ...(screen==="M34-S04"?[
   {key:"purpose",label:t.purpose,render:(r:RequestRow)=>codeLabel(r.purpose,lang)},
   {key:"recipient",label:t.recipient,render:(r:RequestRow)=>codeLabel(r.recipient,lang)},
   {key:"range",label:t.range,render:(r:RequestRow)=>r.from_sequence+"–"+r.to_sequence}
  ]:[
   {key:"policy",label:t.policy,render:(r:RequestRow)=>codeLabel(r.policy,lang)},
   {key:"reason",label:t.reason,render:(r:RequestRow)=>codeLabel(r.reason,lang)}
  ]),
  {key:"status",label:t.status,render:r=><Badge tone={requestTone(r.status)}>{codeLabel(r.status,lang)}</Badge>}
 ];
 const holdColumns:Column<HoldRow>[]=[
  {key:"record",label:t.streamRef,render:h=>streamLabel(h.stream_id)},
  {key:"reason",label:t.reason,render:h=>codeLabel(h.reason,lang)},
  {key:"authority",label:t.authorityRef,render:h=>h.authority_ref},
  {key:"status",label:t.status,render:h=><Badge tone={h.rescinded_at?undefined:"warning"}>{h.rescinded_at?t.holdEnded:t.holdActive}</Badge>},
  {key:"lift",label:t.rescind,render:h=>h.rescinded_at?null:<button type="button" className="button-secondary" disabled={busy}
   aria-label={t.rescind+" "+h.authority_ref} onClick={()=>void rescind(h)}><Undo2 aria-hidden="true"/>{t.rescind}</button>}
 ];
 const requestsPanel=<Panel title={t.review} headingLevel={2}>
  <div className={styles.stack}>
   <TabList tabs={requestTabs} active={requestTab} onChange={setTab} label={t.statusTabs} idPrefix="m34-req"/>
   <TabPanel idPrefix="m34-req" tabKey={requestTab} active>
    <WorklistTable caption={t.review} columns={requestColumns} rows={requestList} rowKey={r=>r.id}
     state={requestList.length?undefined:{kind:"empty",message:t.none2}}/>
   </TabPanel>
   {!selectedRequest&&requests.some(r=>r.status==="PROPOSED")&&<p className={styles.muted}>{t.noSelection}</p>}
   {/* The chosen request opens in front of the list, naming the record and its patient. */}
   <InFrontDialog open={selectedRequest!==null} onClose={()=>{setSelectedRequest(null);setManifest(null);}} lang={lang} busy={busy} icon={FileText}
    title={selectedRequest?t.selected+": "+streamLabel(selectedRequest.stream_id):t.review}
    patient={selectedRequest&&streamPatient(selectedRequest.stream_id)?{name:streamPatient(selectedRequest.stream_id)!}:undefined}>
   {selectedRequest&&<WithInFrontConfirm>{inFront=><div className={styles.stack}>
    {notice&&(notice.kind==="ok"?<p className={styles.result} data-tone="good" role="status">{notice.text}</p>:<FormError message={notice.text}/>)}
    <p><strong>{t.selected}:</strong> {streamLabel(selectedRequest.stream_id)} <Badge tone={requestTone(selectedRequest.status)}>{codeLabel(selectedRequest.status,lang)}</Badge>
     {selectedRequest.expires_at?" · "+t.expires+" "+showTime(selectedRequest.expires_at,{zone:true}):""}</p>
    {selectedRequest.status==="PROPOSED"&&<>
     {codeInput("reason",t.reason,"review")}
     <div className={styles.actions}>
      <Button icon={Check} disabled={busy} onClick={()=>void review(true,inFront??ask)}>{t.approve}</Button>
      <Button icon={X} disabled={busy} onClick={()=>void review(false,inFront??ask)}>{t.deny}</Button>
     </div></>}
    {screen==="M34-S04"&&selectedRequest.status==="APPROVED"&&<div className={styles.actions}>
     <Button icon={FileText} onClick={()=>void viewManifest()}>{t.manifest}</Button></div>}
    {manifest&&<>
     <p className={styles.result} role="alert">
      <strong>{t.signedLabel}: {manifest.signedObjectStatus==="NOT_CONNECTED"?t.notConnectedWord:codeLabel(manifest.signedObjectStatus,lang)}.</strong>{" "}
      {manifest.signedObjectStatus==="NOT_CONNECTED"?t.signedNOT_CONNECTED:t.signedOther+codeLabel(manifest.signedObjectStatus,lang)}</p>
     <dl className={styles.facts}>
      <div><dt>{t.manifestHash}</dt><dd>{manifest.manifestSha256}</dd></div>
      <div><dt>{t.streamRef}</dt><dd>{streamLabel(manifest.streamId)}</dd></div>
      <div><dt>{t.clinicalExported}</dt><dd>{manifest.clinicalDataExported?t.yes:t.no}</dd></div>
      <div><dt>{t.expires}</dt><dd>{showTime(manifest.validUntil,{seconds:true,zone:true})}</dd></div>
     </dl></>}
   </div>}</WithInFrontConfirm>}
   </InFrontDialog>
  </div>
 </Panel>;

 return <section className={styles.page} aria-labelledby="m34-heading" lang={lang} data-module-id="M34" data-screen-id={screen}>
  <div className={styles.head}>
   <div><h1 id="m34-heading">{title}</h1><p className={styles.lead}>{t[LEAD[screen]]}</p></div>
   {/* Page actions: in the page head, right of the title. The main one is filled, the others outlined; each form opens in front. */}
   {state==="ready"&&<div className="button-row" data-head-actions="">
    {screen==="M34-S04"&&<button type="button" className="button-primary" aria-haspopup="dialog" data-open-create="" onClick={()=>{setNotice(null);setFront("export");}}><Send aria-hidden="true"/>{t.export}</button>}
    {screen==="M34-S05"&&<button type="button" className="button-primary" aria-haspopup="dialog" data-open-create="" onClick={()=>{setNotice(null);setFront("hold");}}><Lock aria-hidden="true"/>{t.placeHold}</button>}
    {screen==="M34-S05"&&<button type="button" className="button-secondary" aria-haspopup="dialog" onClick={()=>{setNotice(null);setFront("retention");}}><FileText aria-hidden="true"/>{t.retention}</button>}
    <Button icon={RefreshCw} disabled={busy} onClick={()=>void refresh()}>{t.refresh}</Button>
   </div>}
  </div>
  <p className={styles.note} role="note">{t.warning} {t.notProven}</p>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<StateMessage kind="login" message={t.signInNeeded} action={<a href="/login?workspace=operations"><LogIn aria-hidden="true" className="icon-md"/> {t.signIn}</a>}/>}
  {state==="forbidden"&&<StateMessage kind="denied" message={t.noAccess}/>}
  {state==="error"&&<StateMessage kind="error" message={t.failed} onRetry={()=>void refresh()} lang={lang}/>}
  {notice&&state==="ready"&&!(front&&notice.kind==="err")&&(notice.kind==="ok"
   ?<p className={styles.result} data-tone="good" role="status" aria-live="polite">{notice.text}</p>
   :<FormError message={notice.text}/>)}
  {state==="ready"&&<>
   {screen==="M34-S03"&&<Panel title={t.historyOf}>
    <div className="form-stack">
     {stream("prov")}
     <div className={styles.actions}>
      <Button variant="primary" icon={History} disabled={busy||!form.streamId} onClick={()=>void timeline()}>{t.timeline}</Button>
      <Button icon={ShieldCheck} disabled={busy||!form.streamId} onClick={()=>void verify()}>{t.verify}</Button>
     </div>
    </div>
   </Panel>}
   {screen==="M34-S03"&&<RecordOpenings lang={lang}/>}
   {screen==="M34-S03"&&<Panel title={t.provTitle}>
    <div className={styles.stack}>
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void searchProv(0);}}>
      <SubjectPicker id="m34-prov-subject" lang={lang} value={form.provSubject} onChange={change("provSubject")}
       error={attempted==="prov"&&!uuid.test(form.provSubject.trim())?t.subjectError:null}/>
      <FormActions primary={t.provRun} primaryClassName="button-secondary" busy={busy} icon={<Search aria-hidden="true"/>}/>
     </form>
     {prov&&<WorklistTable caption={t.provTitle} columns={provColumns} rows={prov} rowKey={r=>r.id}
      state={prov.length?undefined:{kind:"empty",message:t.provEmpty}}/>}
     {prov&&<Pager page={provPage} more={provMore} onPage={n=>void searchProv(n)} busy={busy} lang={lang}/>}
    </div>
   </Panel>}
   {collection==="events"&&<Panel title={history?t.historyOf:t.events} description={screen==="M34-S01"&&!history?t.bounded:undefined}
    action={history?<Button icon={List} onClick={()=>{setHistory(null);setChain(null);}}>{t.latest}</Button>:undefined}>
    <div className={styles.stack}>
     {screen==="M34-S01"&&!history&&<div className={styles.filters} role="group" aria-label={t.filters}>
      {pick("patient",t.subject,options("subject_ref"),v=>name(v))}
      {pick("actor",t.actor,options("source_actor"),v=>staff(v))}
      {pick("action",t.action,options("action"),v=>codeLabel(v,lang))}
      <Field label={t.after} lang={lang}><FacilityDateTimeInput lang={lang} value={form.after} onChange={change("after")}/></Field>
      <Field label={t.before} lang={lang}><FacilityDateTimeInput lang={lang} value={form.before} onChange={change("before")}/></Field>
     </div>}
     <Field label={t.search} lang={lang}><input type="search" value={form.search} maxLength={80} autoComplete="off" onChange={e=>change("search")(e.target.value)}/></Field>
     {chain&&<p className={styles.result} data-tone={chain.verified?"good":undefined} role="status">{chain.verified?t.good:t.bad} ({t.checked} {chain.count})</p>}
     <TabList tabs={eventTabs} active={eventTab} onChange={setTab} label={t.outcomeTabs} idPrefix="m34-ev"/>
     <TabPanel idPrefix="m34-ev" tabKey={eventTab} active>
      <WorklistTable caption={history?t.historyOf:t.events} columns={eventColumns} rows={eventList} rowKey={e=>e.id}
       state={eventList.length?undefined:{kind:"empty",message:t.none}}/>
     </TabPanel>
    </div>
   </Panel>}
   {/* An event's detail opens in front of the list; its two actions close it and show their result in the list. */}
   <InFrontDialog open={collection==="events"&&shown!==null} onClose={()=>{setSelectedEvent(null);setDetail(null);}} lang={lang} busy={busy} icon={Eye}
    title={t.details} patient={shown?.subject_ref?{name:name(shown.subject_ref)}:undefined} initialFocus="close"
    footer={shown?<>
     <Button icon={History} disabled={busy} onClick={()=>{const id=shown.stream_id;setSelectedEvent(null);setDetail(null);void timeline(id);}}>{t.related}</Button>
     <Button icon={ShieldCheck} disabled={busy} onClick={()=>{const id=shown.stream_id;setSelectedEvent(null);setDetail(null);void verify(id);}}>{t.verify}</Button>
    </>:undefined}>
    {shown&&<dl className={styles.facts}>{facts.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
   </InFrontDialog>
   {screen==="M34-S04"&&<InFrontDialog open={front==="export"} onClose={()=>setFront(null)} title={t.export} description={t.notSigned} icon={Send} lang={lang} busy={busy}>
    {front==="export"&&notice?.kind==="err"&&<FormError message={notice.text}/>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();requestExport();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.scope} columns={2}>
      {stream("export")}{codeInput("purpose",t.purpose,"export")}
      <Field label={t.from} lang={lang} required error={attempted==="export"&&!rangeOk?t.rangeError:null}>
       <input type="number" min={1} value={form.fromSequence} onChange={e=>change("fromSequence")(e.target.value)}/></Field>
      <Field label={t.to} lang={lang} required error={attempted==="export"&&!rangeOk?t.rangeError:null}>
       <input type="number" min={1} value={form.toSequence} onChange={e=>change("toSequence")(e.target.value)}/></Field>
     </FormSection>
     <FormSection legend={t.release} columns={2}>
      {codeInput("recipient",t.recipient,"export")}
      <Field label={t.expires} lang={lang} required error={attempted==="export"&&!expiryOk?t.expiryError:null}>
       <FacilityDateTimeInput lang={lang} required value={form.expiresAt} onChange={change("expiresAt")}/></Field>
      <FormActions primary={t.request} busyLabel={t.busy} busy={busy} icon={<Send aria-hidden="true"/>}/>
     </FormSection>
    </form>
   </InFrontDialog>}
   {screen==="M34-S04"&&requestsPanel}
   {screen==="M34-S05"&&<Panel title={t.holds} description={t.holdBlocks}>
    <div className={styles.stack}>
     <WorklistTable caption={t.holds} columns={holdColumns} rows={holds} rowKey={h=>h.hold_id}
      state={holds.length?undefined:{kind:"empty",message:t.noHolds}}/>
     <Pager page={holdPage} more={holdMore} onPage={setHoldPage} busy={busy} lang={lang}/>
     {holds.some(h=>!h.rescinded_at)&&<div className="form-stack">{codeInput("rescindReason",t.rescindReason,"rescind")}</div>}
    </div>
   </Panel>}
   {screen==="M34-S05"&&<InFrontDialog open={front==="hold"} onClose={()=>setFront(null)} title={t.placeHold} icon={Lock} lang={lang} busy={busy}>
    {front==="hold"&&notice?.kind==="err"&&<FormError message={notice.text}/>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();placeHold();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.holdForm} columns={2}>
      {stream("hold")}{codeInput("reason",t.reason,"hold")}
      <Field label={t.authorityRef} lang={lang} required error={attempted==="hold"&&!authorityOk(form.authorityRef)?t.invalidAuthority:null}>
       <input value={form.authorityRef} maxLength={160} onChange={e=>change("authorityRef")(e.target.value)} autoComplete="off" spellCheck={false}/></Field>
      <FormActions primary={t.placeHold} busyLabel={t.busy} busy={busy} icon={<Lock aria-hidden="true"/>}/>
     </FormSection>
    </form>
   </InFrontDialog>}
   {screen==="M34-S05"&&<InFrontDialog open={front==="retention"} onClose={()=>setFront(null)} title={t.retention} description={t.noDelete} icon={FileText} lang={lang} busy={busy}>
    {front==="retention"&&notice?.kind==="err"&&<FormError message={notice.text}/>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();requestRetention();}}>
     <FormSection legend={t.retention} columns={2}>
      {stream("retention")}{codeInput("policy",t.policy,"retention")}{codeInput("reason",t.reason,"retention")}
      <FormActions primary={t.request} primaryClassName="button-secondary" busyLabel={t.busy} busy={busy} icon={<Send aria-hidden="true"/>}/>
     </FormSection>
    </form>
   </InFrontDialog>}
   {screen==="M34-S05"&&requestsPanel}
  </>}
  {dialog}
 </section>;
}
