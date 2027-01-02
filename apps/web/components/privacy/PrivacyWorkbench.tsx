"use client";
/** The privacy office: patient consents, disclosures and privacy cases. It shows no clinical content, and an expired session asks for sign-in
   again. */
import {SIGN_IN_AGAIN,stayOpen} from "../../lib/ui/forget-on-new-person";
import {screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {EvidencePanel} from "../evidence/EvidencePanel";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useCallback,useEffect,useRef,useState} from "react";
import {useSearchParams} from "next/navigation";
import {Ban,Check,CircleCheck,Eye,FolderCheck,FolderPlus,LogIn,Plus,Power,RefreshCw,Send,TimerOff,X} from "lucide-react";
import {code,uuid,type RecordRow} from "../../lib/privacy/client";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {PrivacySessionExpired,usePrivacyRequest} from "./session-access";
import {gov,failureText} from "../../lib/privacy/strings";
import {codeLabel} from "../../lib/dashboards/doctor.mjs";
import {RetentionPolicies,LegalHolds,ErasureRequests,DisclosureAccounting,statusTone} from "./GovernancePanels";
import styles from "../../app/workforce/privacy/privacy.module.css";
import {facilityInputToIso,Badge,Button,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,InFrontDialog,Panel,RequiredNote,StateMessage,
 TabList,TabPanel,WorklistTable,useConfirmDialog,type Column} from "../dashboards/kit";
import {listEvidence,type EvidenceRow} from "../../lib/evidence/client";
import {SubjectPicker} from "./SubjectPicker";
import {PrintRowsButton,searchedFor} from "../drawn-support/PrintRowsButton";
import {BreachRecord} from "./BreachRecord";
import {RestrictedRecords,restrictedTab} from "../restricted-records/RestrictedRecords";
import {toCode,usePatientLabel} from "./people";

export type Screen="M32-S01"|"M32-S02"|"M32-S03"|"M32-S04"|"M32-S05";
type GovView="cases"|"erasure"|"policies"|"holds"|"marked";
const dict={
 en:{
  refresh:"Refresh",newRecord:"New consent directive",from:"Effective from",until:"Expires at",
  submit:"Submit",verify:"Verify with the issued proof",
  activate:"Activate",revoke:"Revoke consent",disclosure:"Request a limited disclosure",
  review:"Approve",deny:"Deny",approveTitle:"Approve this disclosure request",denyTitle:"Deny this disclosure request",
  evidenceRef:"Evidence reference",interpreterRef:"Interpreter reference (when used)",withdrawalRef:"Withdrawal information reference",expireDue:"Mark expired directives",
  givenByName:"Consent given by",category:"Request category",
  status:"Status",statusTabs:"Filter by status",allTab:"All",search:"Search by patient or details",empty:"Nothing is recorded here.",noMatch:"No record matches.",
  loading:"Loading the records…",notConfigured:"The records could not be loaded. Nothing was changed.",
  forbidden:"You are not permitted to view or update these records.",
  signInNeeded:"Your session has ended. Sign in to continue.",signIn:"Sign in using your hospital account",success:"Saved.",
  warning:"Consent must be verified by an independent authority. This module does not release clinical records. Institutional legal acceptance remains outstanding.",
  noSelection:"Select a record in the list to decide on it.",
  data:"Records of this hospital",date:"Created",authorization:"These screens record consent and authorization only",
  noClinical:"An approved disclosure request does not itself export patient records.",
  busy:"Saving",invalid:"Check the fields marked below.",
  patient:"Patient",open:"Open a privacy case",
  closed:"Close the reviewed case",details:"Record details",
  recipientName:"Recipient",operationName:"Operation",purposeName:"Purpose",categoryName:"Category",reasonName:"Reason",recordClassName:"Record class",
  scope:"Scope of the directive",validity:"Validity",evidence:"Evidence and communication",codeHint:"A few plain words, for example: Care.",
  codeError:"Enter a few words, starting with a letter.",refError:"Use 3 to 160 characters, or leave it empty.",
  subjectError:"Choose the patient.",windowError:"Enter a start and a later end.",proofError:"Choose the issued proof.",
  proof:"Issued authority proof",proofNone:"No issued proof matches this patient, purpose, recipient and operation. Record it under Authority evidence below.",
  proofUnread:"Issued proofs could not be read, so this directive cannot be verified now. Refresh and try again.",
  directivePick:"Active consent directive",directiveNone:"There is no active consent directive for this patient, so a disclosure cannot be requested.",
  directiveUnread:"Consent directives could not be read. This does not mean there are none.",directiveError:"Choose an active directive.",
  conflicts:"Another active directive covers the same records. Activating this one replaces it.",activateConfirm:"The directive becomes active for its validity period.",
  revokeEffect:"Revoking takes effect at once. Authorized disclosures under this directive go back to review.",
  expiry:"Expires",decide:"Decision",expireHelp:"Marks every directive whose end date has passed as expired.",choose:"Select",
  ACCESS:"Access request",CORRECTION:"Correction request",COMPLAINT:"Complaint",INCIDENT:"Data breach or incident",OBJECTION:"Objection to a use",RESTRICTION:"Limit a use",PORTABILITY:"Copy to take elsewhere",dueName:"Answer by",overdue:"Late",
  s01:"Consent directives recorded for patients of this hospital.",s02:"Record a new consent directive for a patient.",
  s03:"Verify, activate or revoke a consent directive.",s04:"Request and decide limited disclosures, and report them to the patient.",
  s05:"Privacy cases, erasure requests, retention policies and legal holds."
 },
 fr:{
  refresh:"Actualiser",newRecord:"Nouvelle directive de consentement",from:"Début de validité",until:"Expiration",
  submit:"Soumettre",verify:"Vérifier avec la preuve émise",
  activate:"Activer",revoke:"Révoquer le consentement",disclosure:"Demander une divulgation ciblée",
  review:"Approuver",deny:"Refuser",approveTitle:"Approuver cette demande de divulgation",denyTitle:"Refuser cette demande de divulgation",
  evidenceRef:"Référence de la preuve",interpreterRef:"Référence de l’interprète (le cas échéant)",withdrawalRef:"Référence de l’information sur le retrait",expireDue:"Marquer les directives expirées",
  givenByName:"Consentement donné par",category:"Catégorie de la demande",
  status:"État",statusTabs:"Filtrer par état",allTab:"Tous",search:"Rechercher par patient ou détails",empty:"Rien n'est enregistré ici.",noMatch:"Aucun enregistrement ne correspond.",
  loading:"Chargement des enregistrements…",notConfigured:"Les enregistrements n'ont pas pu être chargés. Rien n'a été modifié.",
  forbidden:"Vous n'êtes pas autorisé à consulter ou modifier ces dossiers.",
  signInNeeded:"Votre session est terminée. Connectez-vous pour continuer.",signIn:"Connexion avec le compte hospitalier",success:"Enregistré.",
  warning:"Tout consentement doit être vérifié par une autorité indépendante. Ce module ne divulgue pas de données cliniques. La validation juridique institutionnelle reste en attente.",
  noSelection:"Sélectionnez un enregistrement dans la liste pour décider.",
  data:"Enregistrements de cet hôpital",date:"Créé le",authorization:"Ces écrans consignent uniquement le consentement et l'autorisation",
  noClinical:"Une divulgation approuvée ne transfère aucune donnée patient.",
  busy:"Enregistrement",invalid:"Vérifiez les champs signalés ci-dessous.",
  patient:"Patient",open:"Ouvrir un dossier de confidentialité",
  closed:"Clore le dossier examiné",details:"Détails de l'enregistrement",
  recipientName:"Destinataire",operationName:"Opération",purposeName:"Finalité",categoryName:"Catégorie",reasonName:"Motif",recordClassName:"Catégorie des dossiers",
  scope:"Portée de la directive",validity:"Validité",evidence:"Preuve et communication",codeHint:"Quelques mots simples, par exemple : Care.",
  codeError:"Saisissez quelques mots, en commençant par une lettre.",refError:"Entre 3 et 160 caractères, ou laissez vide.",
  subjectError:"Choisissez le patient.",windowError:"Saisissez un début puis une fin postérieure.",proofError:"Choisissez la preuve émise.",
  proof:"Preuve d’autorité émise",proofNone:"Aucune preuve émise ne correspond à ce patient, cette finalité, ce destinataire et cette opération. Enregistrez-la sous Preuves d’autorité ci-dessous.",
  proofUnread:"Les preuves émises n’ont pas pu être lues ; cette directive ne peut pas être vérifiée pour le moment. Actualisez puis réessayez.",
  directivePick:"Directive de consentement active",directiveNone:"Il n'y a aucune directive active pour ce patient ; aucune divulgation ne peut être demandée.",
  directiveUnread:"Les directives n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a aucune.",directiveError:"Choisissez une directive active.",
  conflicts:"Une autre directive active a la même portée. L’activation de celle-ci la remplace.",activateConfirm:"La directive devient active pour sa période de validité.",
  revokeEffect:"La révocation est immédiate. Les divulgations autorisées sous cette directive retournent à l’examen.",
  expiry:"Expiration",decide:"Décision",expireHelp:"Marque comme expirée chaque directive dont la date de fin est dépassée.",choose:"Choisir",
  ACCESS:"Demande d’accès",CORRECTION:"Demande de correction",COMPLAINT:"Réclamation",INCIDENT:"Violation de données ou incident",OBJECTION:"Opposition à un usage",RESTRICTION:"Limitation d’un usage",PORTABILITY:"Copie à emporter",dueName:"Réponse avant le",overdue:"En retard",
  s01:"Directives de consentement enregistrées pour les patients de cet hôpital.",s02:"Enregistrez une nouvelle directive de consentement pour un patient.",
  s03:"Vérifiez, activez ou révoquez une directive de consentement.",s04:"Demandez et décidez des divulgations ciblées, et rendez-en compte au patient.",
  s05:"Dossiers de confidentialité, demandes d'effacement, politiques de conservation et gels juridiques."
 }
} as const;
const LEAD={"M32-S01":"s01","M32-S02":"s02","M32-S03":"s03","M32-S04":"s04","M32-S05":"s05"} as const;

// Purpose, recipient, operation, record class and reason are typed as plain words and sent in the stored form (see toCode).
const blank={subjectRef:"",purpose:"Care",recipient:"Hospital",operation:"Read",
 effectiveAt:"",expiresAt:"",evidenceId:"",directiveId:"",recordClass:"Clinical summary",
 evidenceRef:"",interpreterRef:"",withdrawalRef:"",
 category:"ACCESS",reason:"Privacy review"};
type Form=typeof blank;
type Notice={kind:"ok"|"err";text:string}|null;
const CATEGORIES=["ACCESS","CORRECTION","COMPLAINT","OBJECTION","RESTRICTION","PORTABILITY","INCIDENT"] as const;
const uuidValid=(v:string)=>uuid.test(v.trim());
const wordsOk=(v:string)=>code.test(toCode(v));
const OPEN_STATES=["DRAFT","VERIFIED","PENDING","REVIEW_REQUIRED","OPEN"];
const when=(v:string|null|undefined)=>v?showTime(v):"—";

/** The privacy screens. When the session ends while a page is open, the page stays with a request to sign in, so no work is lost. */
export function PrivacyWorkbench({screen}:{screen:Screen}){
 const [expired,setExpired]=useState(false),opened=useRef(false);
 useFacilityProfile();
 const [lang]=useShellLanguage();
 const expire=useCallback((ended=true)=>{if(!ended)opened.current=true;else if(opened.current)stayOpen("ready","signin");else setExpired(true);},[]);
 if(expired){
  const t=dict[lang];
  return <section className={styles.page} lang={lang} aria-labelledby="m32-heading" data-module-id="M32" data-screen-id={screen}>
   <div className={styles.head}><div><h1 id="m32-heading">{screenLabel(screen,lang)}</h1></div></div>
   <StateMessage kind="login" message={t.signInNeeded}
    action={<a href={"/login?workspace=operations&lang="+lang}><LogIn className="icon-md" aria-hidden="true"/> {t.signIn}</a>}/>
  </section>;
 }
 return <PrivacySessionExpired.Provider value={expire}><PrivacyContent screen={screen}/></PrivacySessionExpired.Provider>;
}
/**
 * Consents, directives and privacy cases: list, create, verify, activate, revoke or close. The privacy service checks every step and the version it
 * was based on.
 */
function PrivacyContent({screen}:{screen:Screen}){
 const call=usePrivacyRequest();
 const [lang]=useShellLanguage();
 const t=dict[lang];
 const [form,setForm]=useState<Form>(blank);
 const [rows,setRows]=useState<RecordRow[]>([]);
 const [selected,setSelected]=useState<RecordRow|null>(null);
 const [status,setStatus]=useState<"loading"|"ready"|"error"|"signin"|"forbidden">("loading");
 const [notice,setNotice]=useState<Notice>(null);
 const [busy,setBusy]=useState(false);
 const [tab,setTab]=useState("all");
 const [search,setSearch]=useState("");
 // The menu entry "Data erasure requests" is this screen with ?view=erasure: it opens on the erasure forms, not on the privacy cases.
 const asked:GovView=useSearchParams()?.get("view")==="erasure"?"erasure":"cases";
 const [view,setView]=useState<GovView>(asked);
 useEffect(()=>setView(asked),[asked]);
 const {ask,dialog}=useConfirmDialog(lang);
 const [tried,setTried]=useState(false);
 const [proofs,setProofs]=useState<EvidenceRow[]|null>(null);
 const [proofFailed,setProofFailed]=useState(false);
 const [active,setActive]=useState<RecordRow[]|null>(null);
 const [activeFailed,setActiveFailed]=useState(false);
 const [decisionTried,setDecisionTried]=useState(false);
 const name=usePatientLabel(rows.map(r=>r.subject_ref),lang);
 const collection=screen==="M32-S04"?"disclosures":screen==="M32-S05"?"cases":"directives";
 const change=(key:keyof Form)=>(value:string)=>setForm(f=>({...f,[key]:value}));
 // Who writes a consent down but does not keep the list of the whole hospital still gets the form: only the list is refused.
 const mayWrite=useMayRead("consentCreate"),formOnly=screen==="M32-S02"&&status==="forbidden"&&mayWrite;
 const latest=useRef(0);
 const shown=useRef(false);
 const refresh=useCallback(async()=>{
  const request=++latest.current;
  if(!shown.current)setStatus("loading");
  const result=await call<RecordRow[]>("GET",collection,{query:{limit:50}});
  if(request!==latest.current)return;
  if(result.ok){
   shown.current=true;
   setRows(result.data);setSelected(previous=>result.data.find(r=>r.id===previous?.id)||null);
   setStatus("ready");
  }else{
   if(result.status===401&&shown.current){setNotice({kind:"err",text:SIGN_IN_AGAIN[lang==="fr"?"fr":"en"]});return;}
   shown.current=false;
   setRows([]);setSelected(null);
   setStatus(result.status===401?"signin":result.status===403?"forbidden":"error");
  }
 },[call,collection]);
 useEffect(()=>{void refresh();return ()=>{latest.current++;};},[refresh]);
 useAutoRefresh(refresh,!busy);
 const setError=(text:string)=>setNotice({kind:"err",text});
 useEffect(()=>{
  if(screen!=="M32-S03"||selected?.status!=="DRAFT")return;
  let live=true;
  void listEvidence("M32","ISSUED").then(r=>{if(!live)return;setProofFailed(!r.ok);setProofs(r.ok?r.value:null);});
  return()=>{live=false;};
 },[screen,selected?.id,selected?.status]);
 // Only the directives of the patient in question are read: every registration records a consent, so a list of the whole hospital, cut at 100,
 // would soon miss the patient of today's request.
 const activeOf=screen==="M32-S04"?(uuidValid(form.subjectRef)?form.subjectRef:""):screen==="M32-S03"&&selected?.status==="VERIFIED"?selected.subject_ref:"";
 useEffect(()=>{setActive(null);setActiveFailed(false);},[activeOf]);
 useEffect(()=>{
  if(!activeOf)return;
  let live=true;
  void call<RecordRow[]>("GET","directives",{query:{limit:100,status:"ACTIVE",subjectRef:activeOf}}).then(r=>{
   if(!live)return;
   const list=r.ok&&Array.isArray(r.data)?r.data:null;
   setActiveFailed(!list);setActive(list);});
  return()=>{live=false;};
 },[call,activeOf,selected?.id,rows]);
 /** The form open in front of the list: a new directive, a disclosure request or a new case. Each opens from its button in the page head. */
 const [front,setFront]=useState<null|"directive"|"disclosure"|"case">(null);
 const run=async(route:string,body:object)=>{
  if(busy)return;
  setBusy(true);setNotice(null);
  try{
   const result=await call<{id:string;status:string;version:number}>("POST",route,{body});
   if(!result.ok){
    if(result.status===403)await refresh();
    setError(result.status===401?SIGN_IN_AGAIN[lang==="fr"?"fr":"en"]:failureText(lang,result.code));return;
   }
   await refresh();
   if(route==="directives"||route==="disclosures"||route==="cases"){setForm(blank);setTried(false);setFront(null);}
   setDecisionTried(false);
   setNotice({kind:"ok",text:t.success+(result.data.status?" "+t.status+": "+codeLabel(result.data.status,lang)+".":"")});
  }finally{setBusy(false);}
 };
 const refOk=(v:string)=>!v.trim()||(v.trim().length>=3&&v.length<=160);
 const windowOk=!!form.effectiveAt&&!!form.expiresAt&&Date.parse(form.expiresAt)>Date.parse(form.effectiveAt);
 const directives=()=>{
  setTried(true);
  if(!uuidValid(form.subjectRef)||!wordsOk(form.purpose)||!wordsOk(form.recipient)||!wordsOk(form.operation)||!windowOk||
   !refOk(form.evidenceRef)||!refOk(form.interpreterRef)||!refOk(form.withdrawalRef)){setError(t.invalid);return;}
  void run("directives",{subjectRef:form.subjectRef.trim(),purpose:toCode(form.purpose),
   recipient:toCode(form.recipient),operation:toCode(form.operation),
   effectiveAt:new Date(facilityInputToIso(form.effectiveAt)).toISOString(),
   expiresAt:new Date(facilityInputToIso(form.expiresAt)).toISOString(),
   evidenceRef:form.evidenceRef.trim()||undefined,interpreterRef:form.interpreterRef.trim()||undefined,withdrawalRef:form.withdrawalRef.trim()||undefined});
 };
 const conflicting=!!selected&&!!active?.some(d=>d.id!==selected.id&&d.subject_ref===selected.subject_ref&&d.purpose===selected.purpose&&
  d.recipient===selected.recipient&&d.operation===selected.operation);
 const stateAction=async(action:"verify"|"activate"|"revoke"|"review"|"close",approve=true)=>{
  if(!selected){setError(t.noSelection);return;}
  setDecisionTried(true);
  if(action==="verify"&&!uuidValid(form.evidenceId)){setError(t.invalid);return;}
  const limits=action==="close"&&approve&&(selected.category==="RESTRICTION"||selected.category==="OBJECTION");
  const needsReason=action==="close"||(action==="review"&&!approve);
  if(needsReason&&!wordsOk(form.reason)){setError(t.invalid);return;}
  const body=action==="verify"
   ?{expectedVersion:selected.version,evidenceId:form.evidenceId.trim()}
   :action==="review"||action==="close"
    ?{expectedVersion:selected.version,approve,reason:needsReason?toCode(form.reason):"AUTHORIZED"}
    :{expectedVersion:selected.version};
  const patientName=name(selected.subject_ref);
  const confirmed=action==="verify"||await ask(
   action==="revoke"?{title:gov[lang].revokeTitle,patientName,message:gov[lang].revokeConfirm,confirmLabel:t.revoke,tone:"danger"}
   :action==="close"?{title:gov[lang].closeCaseTitle,patientName,message:limits?gov[lang].limitConfirm:gov[lang].closeCaseConfirm,confirmLabel:approve?t.closed:gov[lang].refuseCase,tone:"danger"}
   :action==="activate"?{title:t.activate,patientName,message:conflicting?t.conflicts:t.activateConfirm,confirmLabel:t.activate,tone:"primary"}
   :approve?{title:t.approveTitle,patientName,message:t.noClinical,confirmLabel:t.review,tone:"primary"}
   :{title:t.denyTitle,patientName,message:t.reasonName+": "+form.reason.trim()+".",confirmLabel:t.deny,tone:"danger"});
  if(confirmed)void run(collection+"/"+selected.id+"/"+action,body);
 };
 const expireDue=async()=>{
  if(await ask({title:t.expireDue,message:t.expireHelp,confirmLabel:t.expireDue,tone:"primary"}))void run("directives/expire-due",{});
 };
 const directive=active?.find(d=>d.id===form.directiveId&&d.subject_ref===form.subjectRef);
 const disclosure=()=>{
  setTried(true);
  if(!uuidValid(form.subjectRef)||!directive?.purpose||!wordsOk(form.recordClass)){setError(t.invalid);return;}
  void run("disclosures",{subjectRef:form.subjectRef,directiveId:directive.id,
   purpose:directive.purpose,recipient:directive.recipient,
   operation:directive.operation,recordClass:toCode(form.recordClass)});
 };
 const openCase=()=>{
  setTried(true);
  if(!uuidValid(form.subjectRef)||!wordsOk(form.reason)||!(CATEGORIES as readonly string[]).includes(form.category)){
   setError(t.invalid);return;
  }
  void run("cases",{subjectRef:form.subjectRef,category:form.category,reason:toCode(form.reason)});
 };
 // Whoever recorded a case does not close it, unless the hospital lets one person answer a patient's request; a complaint or an incident always needs
 // another person, and nobody closes a case about themselves. Said before the reason is written; the service still decides.
 const [oneCloses,setOneCloses]=useState(false);
 useEffect(()=>{
  if(screen!=="M32-S05")return;
  let live=true;
  void call<{settings?:{key:string;value:number}[]}>("GET","facility-settings").then(r=>{if(live&&r.ok)setOneCloses(r.data.settings?.find(s=>s.key==="case_closing_needs_second_person")?.value===0);});
  return ()=>{live=false;};
 },[call,screen]);
 const me=useCurrentStaff(),ownCase=!!me&&(selected?.subject_ref===me||selected?.opened_by===me&&!(oneCloses&&selected.category!=="COMPLAINT"&&selected.category!=="INCIDENT"));
 const late=(r:RecordRow)=>r.status==="OPEN"&&!!r.due_at&&Date.parse(r.due_at)<Date.now();
 const categoryLabel=(c:string)=>(CATEGORIES as readonly string[]).includes(c)?t[c as "ACCESS"]:codeLabel(c,lang);
 const about=(r:RecordRow)=>(collection==="cases"?[r.category?categoryLabel(r.category):"",r.reason?codeLabel(r.reason,lang):""]
  :collection==="disclosures"?[codeLabel(r.purpose,lang),codeLabel(r.recipient,lang),codeLabel(r.record_class,lang)]
  :[codeLabel(r.purpose,lang),codeLabel(r.recipient,lang),codeLabel(r.operation,lang)]).filter(Boolean).join(" · ");
 const needle=search.trim().toLowerCase();
 const searched=rows.filter(r=>!needle||(name(r.subject_ref)+" "+about(r)).toLowerCase().includes(needle));
 // work that waits for a decision first, then the longest waiting
 const statuses=[...new Set(searched.map(r=>r.status))].sort((a,b)=>Number(OPEN_STATES.includes(b))-Number(OPEN_STATES.includes(a)));
 const tabs=[{key:"all",label:t.allTab,count:searched.length},...statuses.map(s=>({key:s,label:codeLabel(s,lang),count:searched.filter(r=>r.status===s).length}))];
 const activeTab=tabs.some(x=>x.key===tab)?tab:"all";
 const filtered=searched.filter(r=>activeTab==="all"||r.status===activeTab)
  .sort((a,b)=>Number(OPEN_STATES.includes(b.status))-Number(OPEN_STATES.includes(a.status))||Date.parse(a.created_at)-Date.parse(b.created_at));
 const subjectError=tried&&!uuidValid(form.subjectRef)?t.subjectError:null;
 // The chosen record is shown under the list: it is brought into view and read out, so the press is seen to do something.
 const details=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(selected?.id){details.current?.focus({preventScroll:true});details.current?.scrollIntoView({block:"nearest"});}},[selected?.id]);
 const choose=(row:RecordRow)=>{setSelected(row);setDecisionTried(false);setForm(f=>({...f,evidenceId:""}));};
 const matching=(proofs??[]).filter(p=>p.proof_id&&p.subject_ref===selected?.subject_ref&&p.claim?.purpose===selected?.purpose&&
  p.claim?.recipient===selected?.recipient&&p.claim?.operation===selected?.operation);
 const codeInput=(key:"purpose"|"recipient"|"operation"|"recordClass"|"reason",label:string)=>
  <Field label={label} lang={lang} required hint={t.codeHint} error={tried&&!wordsOk(form[key])?t.codeError:null}>
   <input value={form[key]} maxLength={64} autoComplete="off" onChange={e=>change(key)(e.target.value)}/></Field>;
 const refInput=(key:"evidenceRef"|"interpreterRef"|"withdrawalRef",label:string)=>
  <Field label={label} lang={lang} optional error={tried&&!refOk(form[key])?t.refError:null}>
   <input value={form[key]} maxLength={160} autoComplete="off" onChange={e=>change(key)(e.target.value)}/></Field>;
 const reasonInput=<Field label={t.reasonName} lang={lang} required hint={t.codeHint} error={decisionTried&&!wordsOk(form.reason)?t.codeError:null}>
  <input value={form.reason} maxLength={64} autoComplete="off" onChange={e=>change("reason")(e.target.value)}/></Field>;
 const columns:Column<RecordRow>[]=[
  {key:"patient",label:t.patient,render:r=><button className="button-secondary" type="button" aria-pressed={selected?.id===r.id}
   onClick={()=>choose(r)}><Eye aria-hidden="true"/>{name(r.subject_ref)}</button>},
  {key:"details",label:t.details,render:r=>about(r)},
  {key:"status",label:t.status,render:r=><Badge tone={statusTone(r.status)}>{codeLabel(r.status,lang)}</Badge>},
  ...(collection==="directives"?[{key:"expiry",label:t.expiry,render:(r:RecordRow)=>when(r.expires_at)}]:[]),
  ...(collection==="cases"?[{key:"due",label:t.dueName,render:(r:RecordRow)=>late(r)?<Badge tone="urgent">{t.overdue+" · "+when(r.due_at)}</Badge>:when(r.due_at)}]:[]),
  {key:"date",label:t.date,render:r=>when(r.created_at)}
 ];
 const extra=selected as (RecordRow&{evidence_ref?:string;interpreter_ref?:string;withdrawal_ref?:string;close_reason?:string;giver_name?:string;giver_relationship?:string})|null;
 const facts:[string,string|undefined|null|false][]=selected&&extra?[[t.patient,name(selected.subject_ref)],[t.status,codeLabel(selected.status,lang)],
  [t.categoryName,selected.category&&categoryLabel(selected.category)],[t.purposeName,selected.purpose&&codeLabel(selected.purpose,lang)],
  [t.recipientName,selected.recipient&&codeLabel(selected.recipient,lang)],[t.operationName,selected.operation&&codeLabel(selected.operation,lang)],
  [t.recordClassName,selected.record_class&&codeLabel(selected.record_class,lang)],[t.reasonName,selected.reason&&codeLabel(selected.reason,lang)],
  [t.reasonName,extra.close_reason&&codeLabel(extra.close_reason,lang)],
  [t.from,selected.effective_at&&when(selected.effective_at)],[t.until,selected.expires_at&&when(selected.expires_at)],
  [t.evidenceRef,extra.evidence_ref],[t.interpreterRef,extra.interpreter_ref],[t.withdrawalRef,extra.withdrawal_ref],
  [t.givenByName,[extra.giver_name,extra.giver_relationship].filter(Boolean).join(" · ")],
  [t.dueName,selected.due_at&&when(selected.due_at)],[t.date,when(selected.created_at)]]:[];

 const govern=screen==="M32-S05"&&view!=="cases";
 return <section className={styles.page} aria-labelledby="m32-heading" lang={lang} data-module-id="M32" data-screen-id={screen}>
  <div className={styles.head}>
   <div><h1 id="m32-heading">{screenLabel(screen,lang)}</h1><p className={styles.lead}>{t[LEAD[screen]]}</p></div>
   {/* Page actions: in the page head, right of the title; the form of each opens in front of the list. */}
   {!govern&&(status==="ready"||formOnly)&&<div className="button-row" data-head-actions="">
    {screen==="M32-S02"&&<button type="button" className="button-primary" aria-haspopup="dialog" data-open-create="" onClick={()=>{setNotice(null);setFront("directive");}}><Plus aria-hidden="true"/>{t.newRecord}</button>}
    {status==="ready"&&screen==="M32-S04"&&<button type="button" className="button-primary" aria-haspopup="dialog" data-open-create="" onClick={()=>{setNotice(null);setFront("disclosure");}}><Send aria-hidden="true"/>{t.disclosure}</button>}
    {status==="ready"&&screen==="M32-S05"&&<button type="button" className="button-primary" aria-haspopup="dialog" data-open-create="" onClick={()=>{setNotice(null);setFront("case");}}><FolderPlus aria-hidden="true"/>{t.open}</button>}
    {/* The patient stands in a button on this list, so the rows are given to the paper in words. */}
    {status==="ready"&&<PrintRowsButton lang={lang} disabled={!filtered.length} make={()=>({title:screenLabel(screen,lang),filters:[activeTab!=="all"&&codeLabel(activeTab,lang),searchedFor(search,lang)],
     cols:columns.map(c=>c.label),rows:filtered.map(r=>columns.map(c=>c.key==="patient"?{text:name(r.subject_ref),strong:true}:c.key==="details"?about(r):c.key==="status"?codeLabel(r.status,lang)
      :c.key==="expiry"?when(r.expires_at):c.key==="due"?(late(r)?{text:when(r.due_at),tone:"critical" as const,note:t.overdue}:when(r.due_at)):when(r.created_at)))})}/>}
    {status==="ready"&&<Button icon={RefreshCw} disabled={busy} onClick={()=>void refresh()}>{t.refresh}</Button>}
   </div>}
  </div>
  <p className={styles.note} role="note">{t.warning}</p>
  {screen==="M32-S05"&&<TabList idPrefix="gov" label={gov[lang].tabsLabel} active={view} onChange={setView}
   tabs={[{key:"cases",label:gov[lang].tabCases},{key:"erasure",label:gov[lang].tabErasure},{key:"policies",label:gov[lang].tabPolicies},{key:"holds",label:gov[lang].tabHolds},{key:"marked",label:restrictedTab(lang)}]}/>}
  {govern&&<TabPanel idPrefix="gov" tabKey={view} active>
   {view==="erasure"&&<ErasureRequests lang={lang}/>}
   {view==="policies"&&<RetentionPolicies lang={lang}/>}
   {view==="holds"&&<LegalHolds lang={lang}/>}
   {view==="marked"&&<RestrictedRecords lang={lang}/>}
  </TabPanel>}
  {!govern&&<>
   {status==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
   {status==="signin"&&<StateMessage kind="login" message={t.signInNeeded}
    action={<a href={"/login?workspace=operations&lang="+lang}><LogIn className="icon-md" aria-hidden="true"/> {t.signIn}</a>}/>}
   {status==="forbidden"&&<StateMessage kind="denied" message={formOnly?gov[lang].listRefused:t.forbidden}/>}
   {status==="error"&&<StateMessage kind="error" message={t.notConfigured} onRetry={()=>void refresh()} lang={lang}/>}
   {notice&&(status==="ready"||formOnly)&&!(front&&notice.kind==="err")&&(notice.kind==="ok"
    ?<p className={styles.result} role="status" aria-live="polite">{notice.text}</p>
    :<FormError message={notice.text}/>)}
   {status==="ready"&&<Panel title={t.data} description={screen==="M32-S01"?t.authorization+". "+t.noClinical:undefined}>
    <div className={styles.stack}>
     <Field label={t.search} lang={lang}><input type="search" value={search} maxLength={80} autoComplete="off" onChange={e=>setSearch(e.target.value)}/></Field>
     <TabList idPrefix="m32-list" label={t.statusTabs} tabs={tabs} active={activeTab} onChange={setTab}/>
     <TabPanel idPrefix="m32-list" tabKey={activeTab} active>
      <WorklistTable caption={t.data} columns={columns} rows={filtered} rowKey={r=>r.id}
       state={filtered.length?undefined:{kind:"empty",message:rows.length?t.noMatch:t.empty}}/>
     </TabPanel>
    </div>
   </Panel>}
   {selected&&status==="ready"&&<div ref={details} tabIndex={-1}><Panel title={t.details}>
    <dl className={styles.facts}>{facts.filter(([,v])=>v).map(([k,v],i)=><div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
   </Panel></div>}
   {(status==="ready"||formOnly)&&screen==="M32-S02"&&<InFrontDialog open={front==="directive"} onClose={()=>setFront(null)} title={t.newRecord} icon={Plus} lang={lang} busy={busy}>
    {front==="directive"&&notice?.kind==="err"&&<FormError message={notice.text}/>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();directives();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.patient}><SubjectPicker id="m32-directive-subject" lang={lang} value={form.subjectRef} onChange={change("subjectRef")} error={subjectError}/></FormSection>
     <FormSection legend={t.scope} columns={2}>{codeInput("purpose",t.purposeName)}{codeInput("recipient",t.recipientName)}{codeInput("operation",t.operationName)}</FormSection>
     <FormSection legend={t.validity} columns={2}>
      <Field label={t.from} lang={lang} required error={tried&&!windowOk?t.windowError:null}><FacilityDateTimeInput required lang={lang} value={form.effectiveAt} onChange={v=>change("effectiveAt")(v)}/></Field>
      <Field label={t.until} lang={lang} required error={tried&&!windowOk?t.windowError:null}><FacilityDateTimeInput required lang={lang} value={form.expiresAt} onChange={v=>change("expiresAt")(v)}/></Field>
     </FormSection>
     <FormSection legend={t.evidence} columns={2}>{refInput("evidenceRef",t.evidenceRef)}{refInput("interpreterRef",t.interpreterRef)}{refInput("withdrawalRef",t.withdrawalRef)}</FormSection>
     <FormActions primary={t.submit} busyLabel={t.busy} busy={busy} icon={<Send aria-hidden="true"/>}/>
    </form>
   </InFrontDialog>}
   {status==="ready"&&screen==="M32-S03"&&<Panel title={t.decide}>
    <div className="form-stack">
     {!selected&&<p className={styles.muted}>{t.noSelection}</p>}
     {selected?.status==="DRAFT"&&(proofFailed?<FormError message={t.proofUnread}/>
      :matching.length===0?<StateMessage kind={proofs===null?"loading":"empty"} message={proofs===null?t.loading:t.proofNone}/>
      :<Field label={t.proof} lang={lang} required error={decisionTried&&!uuidValid(form.evidenceId)?t.proofError:null}>
        <select value={form.evidenceId} onChange={e=>change("evidenceId")(e.target.value)}><option value="">{t.choose}</option>
         {matching.map(p=><option key={p.proof_id!} value={p.proof_id!}>{String(p.claim.source_ref??"")} · {t.until} {when(String(p.claim.valid_until??""))}</option>)}</select></Field>)}
     {selected?.status==="VERIFIED"&&conflicting&&<p className={styles.note}>{t.conflicts}</p>}
     {selected?.status==="ACTIVE"&&<p className={styles.note}>{t.revokeEffect}</p>}
     <div className={styles.actions}>
      {selected?.status==="DRAFT"&&<Button variant="primary" icon={CircleCheck} disabled={busy||proofFailed||matching.length===0}
       onClick={()=>void stateAction("verify")}>{t.verify}</Button>}
      {selected?.status==="VERIFIED"&&<Button variant="primary" icon={Power} disabled={busy}
       onClick={()=>void stateAction("activate")}>{t.activate}</Button>}
      {selected?.status==="ACTIVE"&&<Button variant="danger" icon={Ban} disabled={busy}
       onClick={()=>void stateAction("revoke")}>{t.revoke}</Button>}
      <Button icon={TimerOff} disabled={busy} onClick={()=>void expireDue()}>{t.expireDue}</Button>
     </div>
    </div>
   </Panel>}
   {status==="ready"&&screen==="M32-S03"&&<EvidencePanel module="M32" lang={lang}/>}
   {status==="ready"&&screen==="M32-S04"&&(selected?.status==="PENDING"||selected?.status==="REVIEW_REQUIRED")&&<Panel title={t.decide}>
    <div className="form-stack">
     {reasonInput}
     <div className={styles.actions}>
      <Button icon={Check} disabled={busy} onClick={()=>void stateAction("review",true)}>{t.review}</Button>
      <Button icon={X} disabled={busy} onClick={()=>void stateAction("review",false)}>{t.deny}</Button>
     </div>
    </div>
   </Panel>}
   {status==="ready"&&screen==="M32-S04"&&<InFrontDialog open={front==="disclosure"} onClose={()=>setFront(null)} title={t.disclosure} description={t.noClinical} icon={Send} lang={lang} busy={busy}>
    {front==="disclosure"&&notice?.kind==="err"&&<FormError message={notice.text}/>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();disclosure();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.patient}><SubjectPicker id="m32-disclosure-subject" lang={lang} value={form.subjectRef} onChange={v=>setForm(f=>({...f,subjectRef:v,directiveId:""}))} error={subjectError}/></FormSection>
     <FormSection legend={t.scope}>
      {activeFailed&&<FormError message={t.directiveUnread}/>}
      {active&&form.subjectRef&&!active.some(d=>d.subject_ref===form.subjectRef)&&<StateMessage kind="empty" message={t.directiveNone}/>}
      <Field label={t.directivePick} lang={lang} required error={tried&&!directive?t.directiveError:null}>
       <select value={directive?.id??""} onChange={e=>change("directiveId")(e.target.value)}><option value="">{t.choose}</option>
        {(active??[]).filter(d=>d.subject_ref===form.subjectRef).map(d=><option key={d.id} value={d.id}>{codeLabel(d.purpose,lang)} · {codeLabel(d.recipient,lang)} · {codeLabel(d.operation,lang)} · {t.until} {when(d.expires_at)}</option>)}</select></Field>
      {codeInput("recordClass",t.recordClassName)}
     </FormSection>
     <FormActions primary={t.submit} busyLabel={t.busy} busy={busy} icon={<Send aria-hidden="true"/>}/>
    </form>
   </InFrontDialog>}
   {status==="ready"&&screen==="M32-S05"&&selected?.category==="INCIDENT"&&<BreachRecord key={selected.id} caseId={selected.id} lang={lang} open={selected.status==="OPEN"} when={when}/>}
   {status==="ready"&&screen==="M32-S05"&&selected?.status==="OPEN"&&<Panel title={t.decide}>
    {ownCase?<p className={styles.note} role="note">{gov[lang].caseOwn}</p>:<div className="form-stack">
     <p className={styles.muted}>{oneCloses?gov[lang].caseCloserOne:gov[lang].caseCloser}</p>
     {reasonInput}
     <div className={styles.actions}><Button icon={FolderCheck} disabled={busy} onClick={()=>void stateAction("close",true)}>{t.closed}</Button>
      {selected.category!=="INCIDENT"&&<Button icon={X} disabled={busy} onClick={()=>void stateAction("close",false)}>{gov[lang].refuseCase}</Button>}</div>
    </div>}
   </Panel>}
   {status==="ready"&&screen==="M32-S05"&&<InFrontDialog open={front==="case"} onClose={()=>setFront(null)} title={t.open} description={oneCloses?gov[lang].caseCloserOne:gov[lang].caseCloser} icon={FolderPlus} lang={lang} busy={busy}>
    {front==="case"&&notice?.kind==="err"&&<FormError message={notice.text}/>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();openCase();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.patient}><SubjectPicker id="m32-case-subject" lang={lang} value={form.subjectRef} onChange={change("subjectRef")} error={subjectError}/></FormSection>
     <FormSection legend={t.details} columns={2}>
      <Field label={t.category} lang={lang} required><select value={form.category} onChange={e=>change("category")(e.target.value)}>
       {CATEGORIES.map(v=><option key={v} value={v}>{t[v]}</option>)}</select></Field>
      {codeInput("reason",t.reasonName)}
     </FormSection>
     <FormActions primary={t.submit} busyLabel={t.busy} busy={busy} icon={<Send aria-hidden="true"/>}/>
    </form>
   </InFrontDialog>}
   {screen==="M32-S04"&&status==="ready"&&<DisclosureAccounting lang={lang}/>}
  </>}
  {dialog}
 </section>;
}
