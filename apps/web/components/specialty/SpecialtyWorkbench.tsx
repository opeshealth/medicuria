"use client";
/** Specialty episodes: enrol, assess, treat, follow up and close. */
import {refusedWith} from "../../lib/clinical/server-message";
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {moduleOn,useModuleOn} from "../../lib/app-shell/viewer-access";
import {DateInput} from "../ui/DateInput";
import {Archive,Ban,CalendarPlus,Check,FolderOpen,Link2,Pause,Play,Plus,RefreshCw,RotateCw,Save,Send,UserPlus,X} from "lucide-react";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {api,uuid,code,type Row,type Detail,type History,type Config,type OwnerStatus} from "../../lib/specialty/client";
import {PACKAGES,STATUSES} from "../../lib/specialty/proxy-policy";
import {handOffEpisode,takeEpisode} from "../../lib/specialty/task-context";
import styles from "../../app/workforce/specialties/specialties.module.css";
export type Screen="M17-S01"|"M17-S02"|"M17-S03"|"M17-S04";
import {RequestFence} from "../../lib/specialty/request-fence";
import {refusalText,statusLabel} from "../../lib/specialty/labels";
import {SessionPaidFirst} from "./SessionPaidFirst";
import {useSpecialtyCommand} from "./useSpecialtyCommand";
import {Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {Badge,InFrontDialog,Panel,PanelAction,PatientBanner,StaffPicker,StateMessage,TabList,TabPanel,WorklistTable,WithInFrontConfirm,useConfirmDialog,type InFrontQuestion} from "../dashboards/kit";
import {HeadAction,PanelHead} from "../ui/PanelHead";
import {PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {SPECIALTY_PACKAGES,packageName} from "../../lib/specialty/package-screens";
import clinicalStyles from "./specialty-clinical.module.css";
import {OwnerRecordPicker,ReferralPicker,TransferFacilityPicker,pickable} from "./SpecialtyPickers";
import {recordNumber} from "../../lib/registry/patient-search";
import {colleague,useStaffNames} from "../notes/use-staff-names";
type Locale="en"|"fr";
/** The page heading is the sidebar label of the screen. */
const screens:{id:Screen;en:string;fr:string}[]=(["M17-S01","M17-S02","M17-S03","M17-S04"] as const).map(id=>({id,en:screenLabel(id,"en"),fr:screenLabel(id,"fr")}));
const secondary="button button-secondary";
/** What the clinician typed, as the stored code: "Baseline review" is kept as BASELINE_REVIEW and shown back as words. */
const toCode=(value:string)=>value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"");
const words=(value:string)=>{const text=value.replace(/_+/g," ").toLowerCase();return text.charAt(0).toUpperCase()+text.slice(1);};
const dictionary={
 en:{language:"Language",refresh:"Refresh",work:"Specialty episodes",select:"Open",status:"Status",pkg:"Package",
  patient:"Patient",pathway:"Approved pathway",clinician:"Responsible clinician",start:"Episode start date",
  referral:"Referral",team:"Team note (optional)",enrol:"Enrol patient",all:"All",dueOnly:"Follow-up due",
  empty:"No episodes in this list.",noConfig:"No specialty programme is active yet. An administrator must set one up before patients can be enrolled.",
  invalid:"Check the highlighted fields.",denied:"Not saved: ",success:"Saved.",
  signin:"Sign in to continue.",signinLink:"Sign in",forbidden:"You do not have access to these records. Ask your administrator.",unavailable:"The episodes could not be loaded. Nothing was changed.",
  loading:"Loading…",noSelection:"Choose an episode to continue.",kind:"Assessment type",content:"Assessment",
  record:"Record assessment",supersedes:"Corrects assessment",none:"None",startTreatment:"Start treatment and follow-up",
  followups:"Follow-ups",due:"Due date",nextDue:"Next follow-up",purpose:"Purpose",schedule:"Schedule follow-up",completed:"Mark completed",missed:"Mark missed",
  links:"Linked orders and results",linkKind:"Type",ownerModule:"Department",extRef:"Record",link:"Record link",
  assessments:"Assessments",history:"History",from:"From",to:"To",reason:"Reason",
  closeTitle:"Close episode",closureReason:"Closure reason",outcomeText:"Outcome summary",
  transfer:"Receiving facility",close:"Close episode",cancel:"Cancel enrolment (before assessment only)",
  confirmClose:"Close this episode? Closure is final and cannot be reopened.",confirmCancel:"Cancel this enrolment? This is final.",
  config:"Programme settings",proposePkg:"Propose package activation",protocol:"Approved protocol reference",
  approve:"Approve",switchOn:"Switch on",suspend:"Suspend",retire:"Retire",proposePath:"Propose pathway",pathCode:"Pathway code",pathVersion:"Pathway version",
  labelEn:"Label (English)",labelFr:"Label (French)",addReason:"Add closure reason",reasonCode:"Reason code",
  legacyLink:"Historical link · owner confirmation unavailable",ownerUnavailable:"The owning service has not confirmed this record for this patient and episode.",
  withdrawnLink:"Withdrawn or changed by the owning service · do not rely on this link",referralUsed:"This referral already belongs to another specialty episode.",
  unverified:"The patient's identity could not be checked. Nothing was saved.",episode:"Episode",directory:"Specialty programmes",
  directoryLine:"Assessment · Treatment · Follow-up",linked:"Linked",correction:"correction",nameMissing:"Name not available",
  noneYet:"Nothing recorded yet.",tryAgain:"Try again"},
 fr:{language:"Langue",refresh:"Actualiser",work:"Épisodes de spécialité",select:"Ouvrir",status:"État",pkg:"Programme",
  patient:"Patient",pathway:"Parcours approuvé",clinician:"Clinicien responsable",start:"Date de début",
  referral:"Orientation",team:"Note d'équipe (facultatif)",enrol:"Inscrire le patient",all:"Tous",dueOnly:"Suivi échu",
  empty:"Aucun épisode dans cette liste.",noConfig:"Aucun programme de spécialité n’est encore actif. Un administrateur doit en configurer un avant toute inscription.",
  invalid:"Vérifiez les champs signalés.",denied:"Non enregistré : ",success:"Enregistré.",
  signin:"Connectez-vous pour continuer.",signinLink:"Se connecter",forbidden:"Vous n’avez pas accès à ces dossiers. Adressez-vous à votre administrateur.",unavailable:"Les épisodes n’ont pas pu être chargés. Rien n’a été modifié.",
  loading:"Chargement…",noSelection:"Choisissez un épisode pour continuer.",kind:"Type d’évaluation",content:"Évaluation",
  record:"Enregistrer l'évaluation",supersedes:"Corrige l'évaluation",none:"Aucune",startTreatment:"Démarrer le traitement et le suivi",
  followups:"Suivis",due:"Date d’échéance",nextDue:"Prochain suivi",purpose:"Objet",schedule:"Planifier le suivi",completed:"Marquer réalisé",missed:"Marquer manqué",
  links:"Demandes et résultats liés",linkKind:"Type",ownerModule:"Service",extRef:"Dossier",link:"Enregistrer le lien",
  assessments:"Évaluations",history:"Historique",from:"De",to:"Vers",reason:"Motif",
  closeTitle:"Clôturer l'épisode",closureReason:"Motif de clôture",outcomeText:"Résumé du résultat",
  transfer:"Établissement d’accueil",close:"Clôturer l'épisode",cancel:"Annuler l'inscription (avant évaluation seulement)",
  confirmClose:"Clôturer cet épisode ? La clôture est définitive.",confirmCancel:"Annuler cette inscription ? C'est définitif.",
  config:"Réglages des programmes",proposePkg:"Proposer l'activation d'un programme",protocol:"Référence du protocole approuvé",
  approve:"Approuver",switchOn:"Activer",suspend:"Suspendre",retire:"Retirer",proposePath:"Proposer un parcours",pathCode:"Code du parcours",pathVersion:"Version du parcours",
  labelEn:"Libellé (anglais)",labelFr:"Libellé (français)",addReason:"Ajouter un motif de clôture",reasonCode:"Code du motif",
  legacyLink:"Lien historique · confirmation du service indisponible",ownerUnavailable:"Le service responsable n’a pas confirmé ce dossier pour ce patient et cet épisode.",
  withdrawnLink:"Retiré ou modifié par le service responsable · ne pas se fier à ce lien",referralUsed:"Cette référence appartient déjà à un autre épisode de spécialité.",
  unverified:"L’identité du patient n’a pas pu être vérifiée. Rien n’a été enregistré.",episode:"Épisode",directory:"Programmes de spécialité",
  directoryLine:"Évaluation · Traitement · Suivi",linked:"Liée",correction:"correction",nameMissing:"Nom non disponible",
  noneYet:"Rien d’enregistré.",tryAgain:"Réessayer"}
} as const;
function Text({label,value,onChange,type,lang,required,hint,error}:{label:string;value:string;onChange:(v:string)=>void;type?:string;lang:Locale;required?:boolean;hint?:string;error?:string|null}){
 return <Field label={label} lang={lang} required={required} hint={hint} error={error}><DateInput value={value} type={type??"text"} spellCheck={false}
  autoComplete="off" onChange={e=>onChange(e.target.value)}/></Field>;
}
/** Modules that can own a record linked to an episode. The owning service still has to confirm the record. */
const OWNERS:[string,string,string][]=[["M05","Diagnoses","Diagnostics"],["M08","Medication orders","Prescriptions"],["M09","Medication administration","Administration des médicaments"],
 ["M11","Laboratory","Laboratoire"],["M12","Imaging","Imagerie"],["M13","Pharmacy","Pharmacie"],["M14","Theatre","Bloc opératoire"],["M15","Blood transfusion","Transfusion sanguine"],["M16","Referrals","Références"]];
const LINK_KINDS:Record<string,[string,string]>={ORDER:["Order","Demande"],RESULT:["Result","Résultat"],REFERRAL:["Referral","Référence"]};
export function SpecialtyWorkbench({screen}:{screen:Screen}){return <SpecialtyWorkbenchContent key={screen} screen={screen}/>;}
/** Episodes of a specialty: enrol, treat, close or cancel, and the packages and pathways behind them. The specialty service decides every step. */
function SpecialtyWorkbenchContent({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dictionary[lang];
 const referrals=useModuleOn("M16"); // referrals switched off: an episode is started without one
 const {ask,dialog}=useConfirmDialog(lang);
 const [rows,setRows]=useState<Row[]>([]);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const command=useSpecialtyCommand(),{busy,pending}=command;const [notice,setNotice]=useState("");
 const lists=useRef(new RequestFence()),details=useRef(new RequestFence());
 useEffect(()=>()=>{lists.current.cancel();details.current.cancel();},[]);
 const [tab,setTab]=useState("all"),[pkgFilter,setPkgFilter]=useState("");
 const [selected,setSelected]=useState<string>("");
 const [detail,setDetail]=useState<Detail|null>(null),[hist,setHist]=useState<History[]>([]);
 const detailAllergy=usePatientAllergyStatus(detail?.patient_ref??null,lang);
 const [cfg,setCfg]=useState<Config|null>(null);
 const [f,setF]=useState<Record<string,string>>({packageCode:"",pathwayId:"",kind:"",content:"",supersedes:"",due:"",purpose:"",
  linkKind:"ORDER",owner:"",ext:"",reasonCode:"",outcome:"",transfer:"",patient:"",clinician:"",start:"",referral:"",team:"",
  protocol:"",pathCode:"",pathVersion:"1",labelEn:"",labelFr:"",cfgPackage:"",pathPackage:"",pathProtocol:"",newReason:"",reasonEn:"",reasonFr:""});
 const set=(k:string)=>(v:string)=>setF(s=>({...s,[k]:v}));
 const current=screens.find(x=>x.id===screen)!;
 const identities=usePatientIdentities([...rows.map(r=>r.patient_ref),...(detail?[detail.patient_ref]:[])]);
 const patientName=(ref:string)=>identities[ref]?.name?patientLabel(identities[ref],lang):t.nameMissing;
 const [s02Tab,setS02Tab]=useState<"enrol"|"config">("enrol"); 
 // A menu link to #programme-settings opens the settings tab directly (R-W4-01).
 useEffect(()=>{const check=()=>{if(window.location.hash==="#programme-settings")setS02Tab("config");};check();window.addEventListener("hashchange",check);return()=>window.removeEventListener("hashchange",check);},[]);
 const [tried,setTried]=useState(false);
 /** Programme settings: the form open in front of the lists (a programme, a pathway or a closure reason), from the buttons of the page head. */
 const [cfgForm,setCfgForm]=useState<null|"pkg"|"path"|"reason">(null);
 // An action whose answer was lost is retried from the page: the form in front gives way to it.
 useEffect(()=>{if(pending)setCfgForm(null);},[pending]);
 const openCfg=(next:"pkg"|"path"|"reason")=>{setNotice("");setCfgForm(next);};
 /** One episode (M17-S03, M17-S04): the form open in front of it, from the buttons in the head of the episode. A form whose answer was lost stays
  * open and shows the retry of the same request; given up, its words are dropped. */
 const [epForm,setEpForm]=useState<null|"assess"|"schedule"|"link"|"close">(null);
 const EP_FIELDS={assess:{kind:"",content:"",supersedes:""},schedule:{due:"",purpose:""},link:{ext:""},close:{reasonCode:"",outcome:"",transfer:""}} as const;
 const openEp=(next:"assess"|"schedule"|"link"|"close")=>{setNotice("");setEpForm(next);};
 const closeEp=()=>{if(epForm){const empty=EP_FIELDS[epForm];setF(v=>({...v,...empty}));}setEpForm(null);setNotice("");};
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 const staffList=useStaffNames();
 // R-W4-01: who proposed and who approved each entry. Whether the proposer may also switch it on is a hospital setting (V112); the service decides.
 const person=(id:string|null|undefined)=>id?colleague(staffList,id)?.displayName??say("Name not available","Nom non disponible"):"—";
 const direct=cfg?.onePerson?.maySwitchOn===true;
 const checkerNote=cfg?.onePerson?.value===true?say("One person may propose and switch on a programme or pathway.","Une seule personne peut proposer et activer un programme ou un parcours.")
  :say("A different person from the proposer must approve.","Une personne autre que l’auteur de la proposition doit approuver.");
 const codeHint=say("Capital letters, digits and underscores.","Majuscules, chiffres et tirets bas.");
 const missing=(bad:boolean)=>tried&&bad?say("Complete this field.","Renseignez ce champ."):null;
 const badId=(v:string,optional?:boolean)=>tried&&!(optional&&!v)&&!uuid.test(v)?say("Choose a value from the list.","Choisissez une valeur dans la liste."):null;
 const mod=(code:string)=>{const found=OWNERS.find(o=>o[0]===code);return found?found[lang==="fr"?2:1]:code;};
 const reasonText=(code:string)=>{const found=cfg?.closureReasons.find(r=>r.code===code);return found?(lang==="fr"?found.label_fr:found.label_en):code;};
 const fail=useCallback((status:number,error:string)=>{
  setNotice(error);setState(status===401?stayOpen("ready","signin"):status===403?"forbidden":"error");
 },[]);
 // The list is read whole and sorted here, so the tabs can show how many episodes wait in each state.
 const refresh=useCallback(async(quiet?:boolean)=>{
  const request=lists.current.begin();
  const [list,conf]=await Promise.all([api<Row[]>("GET","list",{query:{limit:100},signal:request.signal}),api<Config>("GET","config",{signal:request.signal})]);
  if(!request.current())return;
  if(list.ok&&conf.ok){setRows(list.data);setCfg(conf.data);setState("ready");return;}
  const refused=!list.ok?list:!conf.ok?conf:null;
  // A background refresh that fails for a passing reason keeps the list on screen; the next one tries again.
  if(!refused||(quiet===true&&refused.status!==401&&refused.status!==403))return;
  if(list.ok&&refused.status!==401)setCfg(null);
  fail(refused.status,refused.error);
 },[fail]);
 useEffect(()=>{void refresh();},[refresh]);
 useAutoRefresh(()=>{if(!busy&&!pending)void refresh(true);},state==="ready");
 useEffect(()=>{
  const id=takeEpisode();
  if(id)setSelected(id);
 },[]);
 const loadDetail=useCallback(async(id:string)=>{
  const request=details.current.begin();setDetail(now=>now?.id===id?now:null);setHist([]);
  const [d,h]=await Promise.all([api<Detail>("GET","detail/"+id,{signal:request.signal}),api<History[]>("GET","history/"+id,{query:{limit:100},signal:request.signal})]);
  if(!request.current())return;
  const denied=!d.ok?d:!h.ok?h:null;
  if(denied?.status===401){fail(401,denied.error);return;}
  if(denied&&(denied.status===403)){setDetail(null);setHist([]);setRows([]);setCfg(null);fail(denied.status,denied.error);return;}
  if(d.ok&&h.ok&&d.data.id===id){setDetail(d.data);setHist(h.data);}
  else{setDetail(null);setHist([]);setNotice(t.denied+refusalText(!d.ok?d.error:!h.ok?h.error:"record_context_mismatch",lang));}
 },[t.denied,lang,fail]);
 useEffect(()=>{if(selected)void loadDetail(selected);else{setDetail(null);setHist([]);}return()=>details.current.cancel();},[selected,loadDetail]);
 const run=async(route:string,body:object,after?:()=>void)=>{
  if(busy)return;
  setNotice("");
  {
   const r=await command.send<{id?:string;status?:string;version?:number}>(route,body);
   if(!r.ok){setNotice(r.error==="patient_identity_unverified"?t.unverified:r.error==="record_owner_unverified"?t.ownerUnavailable:r.error==="referral_already_used"?t.referralUsed:refusedWith(t.denied,r.error,refusalText(r.error,lang)));return r;}
   await refresh();if(selected)await loadDetail(selected);setEpForm(null);setNotice(t.success);after?.();return r;
  }
 };
 // Where one person may do both, the same press switches on what it proposed. If the second call fails, the line stays with its "Switch on" button.
 const propose=async(route:"cfg-package"|"cfg-pathway",body:object,after:()=>void)=>{
  const r=await run(route,body,after);
  if(direct&&r?.ok&&r.data.id)await run(route+"/"+r.data.id+"/approve",{expectedVersion:r.data.version??1});
 };
 const need=()=>{if(!detail){setNotice(t.noSelection);return false;}return true;};
 const enrol=()=>{
  setTried(true);
  if(!uuid.test(f.patient)||!uuid.test(f.pathwayId)||!uuid.test(f.clinician)||!f.start||!PACKAGES.includes(f.packageCode)||
    (f.referral&&!uuid.test(f.referral))){setNotice(t.invalid);return;}
  void run("enrol",{patientRef:f.patient,packageCode:f.packageCode,pathwayId:f.pathwayId,referralRef:f.referral||null,
   responsibleClinician:f.clinician,teamNote:f.team||null,episodeStart:f.start},()=>{setTried(false);setF(s=>({...s,patient:"",clinician:"",start:"",referral:"",team:"",pathwayId:""}));});
 };
 const assess=()=>{
  if(!need()||!detail)return;
  const kind=toCode(f.kind);
  if(!code.test(kind)||f.content.trim().length<1||(f.supersedes&&!uuid.test(f.supersedes))){setNotice(t.invalid);return;}
  // Emptied once saved: a second press would record, and bill, a second session.
  void run("assess/"+detail.id,{kindCode:kind,content:{text:f.content.trim()},supersedesId:f.supersedes||null},()=>setF(s=>({...s,kind:"",content:"",supersedes:""})));
 };
 const startTreatment=()=>{if(need()&&detail)void run("start/"+detail.id,{expectedVersion:detail.version});};
 const schedule=()=>{
  if(!need()||!detail)return;
  const purpose=toCode(f.purpose);
  if(!f.due||!code.test(purpose)){setNotice(t.invalid);return;}
  void run("followup/"+detail.id,{dueOn:f.due,purposeCode:purpose},()=>setF(s=>({...s,due:"",purpose:""})));
 };
 const link=()=>{
  if(!need()||!detail)return;
  if(!pickable(f.owner,f.linkKind)||!uuid.test(f.ext)||!/^M[0-9]{2}$/.test(f.owner)||f.owner==="M17"){setNotice(t.invalid);return;}
  void run("link/"+detail.id,{linkKind:f.linkKind,ownerModule:f.owner,externalRef:f.ext},()=>setF(s=>({...s,ext:""})));
 };
 // Closing and cancelling are final: the question names the patient and is asked inside the open form, never in a second dialog.
 type AskInFront=((q:InFrontQuestion)=>Promise<boolean>)|null;
 const close=async(inFront:AskInFront)=>{
  if(!need()||!detail)return;
  if(!code.test(f.reasonCode)||f.outcome.trim().length<1||(f.transfer&&!uuid.test(f.transfer))){setNotice(t.invalid);return;}
  const ok=await (inFront??ask)({title:t.close,message:packageName(detail.package_code,lang)+". "+t.confirmClose,patientName:patientName(detail.patient_ref),confirmLabel:t.close,tone:"danger"});
  if(!ok)return;
  void run("close/"+detail.id,{expectedVersion:detail.version,closureReasonCode:f.reasonCode,
   transferFacility:f.transfer||null,outcome:{text:f.outcome.trim()}});
 };
 const cancel=async(inFront:AskInFront)=>{
  if(!need()||!detail)return;
  if(!code.test(f.reasonCode)){setNotice(t.invalid);return;}
  const ok=await (inFront??ask)({title:t.cancel,message:packageName(detail.package_code,lang)+". "+t.confirmCancel,patientName:patientName(detail.patient_ref),confirmLabel:t.cancel,tone:"danger"});
  if(!ok)return;
  void run("cancel/"+detail.id,{expectedVersion:detail.version,reasonCode:f.reasonCode});
 };
 const approvedPaths=(cfg?.pathways??[]).filter(p=>p.status==="APPROVED"&&p.package_code===f.packageCode);
 const activePkgs=(cfg?.packages??[]).filter(p=>p.status==="ACTIVE");
 const parsedOutcome=(s:string|null)=>{try{const x=s?JSON.parse(s):null;return x&&typeof x.text==="string"?x.text:s??"—";}catch{return s??"—";}};
 const ownerNote=(status:OwnerStatus|null)=>status==="CONFIRMED"?null:<> · {status==="WITHDRAWN"?<strong>{t.withdrawnLink}</strong>:t.legacyLink}</>;
 const selector=<Field label={t.episode} lang={lang}>
  <select value={selected} onChange={e=>{details.current.cancel();setDetail(null);setHist([]);setNotice("");setF(v=>({...v,kind:"",content:"",supersedes:"",due:"",purpose:"",ext:"",outcome:"",transfer:"",reasonCode:""}));setSelected(e.target.value);}}>
   <option value="">—</option>
   {rows.map(r=><option key={r.id} value={r.id}>{patientName(r.patient_ref)} · {packageName(r.package_code,lang)} · {statusLabel(r.status,lang)}</option>)}
  </select></Field>;
 const shownRows=rows.filter(r=>!pkgFilter||r.package_code===pkgFilter);
 const listTabs=[{key:"all",label:t.all,count:shownRows.length},{key:"due",label:t.dueOnly,count:shownRows.filter(r=>r.followups_due>0).length,urgent:shownRows.some(r=>r.followups_due>0)},
  ...STATUSES.filter(x=>shownRows.some(r=>r.status===x)).map(x=>({key:x as string,label:statusLabel(x,lang),count:shownRows.filter(r=>r.status===x).length}))];
 const activeTab=listTabs.some(x=>x.key===tab)?tab:"all";
 // Episodes with a follow-up due come first, then the earliest next follow-up date.
 const listed=shownRows.filter(r=>activeTab==="all"||(activeTab==="due"?r.followups_due>0:r.status===activeTab))
  .sort((a,b)=>Number(b.followups_due>0)-Number(a.followups_due>0)||String(a.next_followup_due??"9").localeCompare(String(b.next_followup_due??"9")));
 // The form of the episode that is really open: none without a loaded episode.
 const epOpen=detail&&state==="ready"?epForm:null;
 const epPatient=detail?{name:patientName(detail.patient_ref),detail:packageName(detail.package_code,lang)+" · "+statusLabel(detail.status,lang)}:undefined;
 const epLocked=busy||!!pending;
 /** The actions of one episode, in its head. Each opens its form in front; "Start treatment" has no form and acts at once, as before. */
 const epActions=!detail?undefined:screen==="M17-S03"?<>
   {["REGISTERED","ASSESSED","TREATMENT_FOLLOWUP"].includes(detail.status)&&<HeadAction primary={detail.status!=="ASSESSED"} hook="m17-record-assessment" disabled={epLocked} label={t.record} icon={Save} onClick={()=>openEp("assess")}/>}
   {detail.status==="ASSESSED"&&<button type="button" className="button-primary" disabled={epLocked} onClick={startTreatment}><Play aria-hidden="true"/><span>{t.startTreatment}</span></button>}
   {detail.status==="TREATMENT_FOLLOWUP"&&<HeadAction hook="m17-schedule-followup" disabled={epLocked} label={t.schedule} icon={CalendarPlus} onClick={()=>openEp("schedule")}/>}
   {!["CLOSED","CANCELLED"].includes(detail.status)&&<HeadAction hook="m17-link-record" disabled={epLocked} label={t.link} icon={Link2} onClick={()=>openEp("link")}/>}
  </>:["TREATMENT_FOLLOWUP","REGISTERED"].includes(detail.status)?<HeadAction primary hook="m17-close-episode" disabled={epLocked} label={detail.status==="TREATMENT_FOLLOWUP"?t.close:t.cancel} icon={detail.status==="TREATMENT_FOLLOWUP"?Check:Ban} onClick={()=>openEp("close")}/>:undefined;
 const retryBanner=<div className={styles.notice} role="alert"><p>{lang==="fr"?"Nous ne savons pas si la dernière action a été enregistrée. Réessayez-la avant toute autre action.":"We could not tell whether your last action was saved. Retry it before doing anything else."}</p><button type="button" className={secondary} disabled={busy} onClick={()=>void command.retry().then(async r=>{if(r.ok){setEpForm(null);setF(v=>({...v,content:"",outcome:"",supersedes:"",due:"",purpose:""}));setNotice(t.success);await refresh();if(selected)await loadDetail(selected);}else setNotice(refusedWith(t.denied,r.error,refusalText(r.error,lang)));})}><RotateCw aria-hidden="true"/>{lang==="fr"?"Réessayer la même demande":"Retry the same request"}</button></div>;
 const epTop=<>{pending&&!busy&&retryBanner}{notice&&<p className={styles.notice} role="alert">{notice}</p>}</>;
 return <section className={styles.root} data-workstation-state={state}>
  <div className={styles.head}><div><h1 data-screen-id={screen}>{current[lang]}</h1></div>
   {/* Page actions: in the page head, right of the title. The forms open in front; none stands under a list. */}
   {state==="ready"&&screen==="M17-S02"&&s02Tab==="config"&&<div className="button-row" data-head-actions="">
    <HeadAction primary hook="m17-propose-package" disabled={busy||!!pending} label={direct?say("Switch on a specialty programme","Activer un programme de spécialité"):t.proposePkg} icon={Plus} onClick={()=>openCfg("pkg")}/>
    <HeadAction hook="m17-propose-pathway" disabled={busy||!!pending} label={direct?say("Switch on a care pathway","Activer un parcours de soins"):t.proposePath} icon={Plus} onClick={()=>openCfg("path")}/>
    <HeadAction hook="m17-add-reason" disabled={busy||!!pending} label={t.addReason} icon={Plus} onClick={()=>openCfg("reason")}/>
   </div>}
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<div role="alert"><StateMessage kind="login" message={t.signin} action={<a href="/login">{t.signinLink}</a>}/></div>}
  {state==="forbidden"&&<div role="alert"><StateMessage kind="denied" message={t.forbidden}/></div>}
  {state==="error"&&<div role="alert"><StateMessage kind="unavailable" message={t.unavailable} onRetry={()=>{setState("loading");void refresh();}} retryLabel={t.tryAgain}/></div>}
  <fieldset disabled={busy||!!pending} className={styles.commandScope}>{state==="ready"&&screen==="M17-S01"&&<>
   <Panel title={t.work} action={<PanelAction icon={RefreshCw} onClick={()=>void refresh()}>{t.refresh}</PanelAction>}>
    <div className={styles.grid}><Field label={t.pkg} lang={lang}><select value={pkgFilter} onChange={e=>setPkgFilter(e.target.value)}>
     <option value="">{t.all}</option>{PACKAGES.map(x=><option key={x} value={x}>{packageName(x,lang)}</option>)}</select></Field></div>
    <TabList tabs={listTabs} active={activeTab} onChange={setTab} label={t.work} idPrefix="m17-list"/>
    <TabPanel idPrefix="m17-list" tabKey={activeTab} active>
     <WorklistTable caption={t.work} clinical rows={listed} rowKey={r=>r.id} rowTone={r=>r.followups_due>0?"warning":undefined}
      state={listed.length===0?{kind:"empty",message:t.empty}:undefined} columns={[
       {key:"patient",label:t.patient,render:r=>patientName(r.patient_ref)},
       {key:"pkg",label:t.pkg,render:r=>packageName(r.package_code,lang)},
       {key:"status",label:t.status,render:r=><Badge tone={r.status==="TREATMENT_FOLLOWUP"?"info":undefined}>{statusLabel(r.status,lang)}</Badge>},
       {key:"due",label:t.nextDue,render:r=><>{r.next_followup_due??"—"}{r.followups_due>0&&<Badge tone="warning">{t.dueOnly}: {r.followups_due}</Badge>}</>},
       {key:"open",label:t.select,render:r=><Link className="button-open" href={screenPath("M17-S03")} onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey)handOffEpisode(r.id);}}><FolderOpen aria-hidden="true"/>{t.select}</Link>},
      ]}/>
    </TabPanel>
   </Panel>
   <Panel title={t.directory}>
    <div className={clinicalStyles.pkgDirectory}>
     {SPECIALTY_PACKAGES.map(pkg=><Link key={pkg.prefix} href={screenPath(`${pkg.prefix}-S01`)} className={clinicalStyles.pkgCard}><strong>{pkg[lang]}</strong><span>{t.directoryLine}</span></Link>)}
    </div>
   </Panel>
  </>}
  {state==="ready"&&screen==="M17-S02"&&<div className={styles.panel}>
   <TabList tabs={[{key:"enrol" as const,label:t.enrol},{key:"config" as const,label:t.config}]} active={s02Tab} onChange={setS02Tab} label={current[lang]} idPrefix="m17-s02"/>
   {s02Tab==="enrol"&&<TabPanel idPrefix="m17-s02" tabKey="enrol" active>
    {!activePkgs.length&&<StateMessage kind="unavailable" message={t.noConfig}/>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();enrol();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.patient}>
      <PatientPicker id="m17-patient" value={f.patient} onChange={set("patient")} lang={lang} label={t.patient+" *"}/>
      <FormError message={missing(!f.patient)}/>
     </FormSection>
     <FormSection legend={say("Episode","Épisode")} columns={2}>
      <Field label={t.pkg} lang={lang} required error={missing(!f.packageCode)}><select value={f.packageCode} onChange={e=>setF(s=>({...s,packageCode:e.target.value,pathwayId:""}))}>
       <option value="">—</option>{activePkgs.map(p=><option key={p.id} value={p.package_code}>{packageName(p.package_code,lang)}</option>)}</select></Field>
      <Field label={t.pathway} lang={lang} required error={missing(!f.pathwayId)} hint={f.packageCode&&!approvedPaths.length?say("No approved pathway for this package.","Aucun parcours approuvé pour ce programme."):undefined}><select value={f.pathwayId} onChange={e=>set("pathwayId")(e.target.value)}>
       <option value="">—</option>{approvedPaths.map(p=><option key={p.id} value={p.id}>{lang==="fr"?p.label_fr:p.label_en} v{p.pathway_version}</option>)}</select></Field>
      <StaffPicker id="m17-clinician" accountOnly label={t.clinician} value={f.clinician} onChange={set("clinician")} lang={lang} required error={badId(f.clinician)}/>
      <Text lang={lang} label={t.start} type="date" value={f.start} onChange={set("start")} required error={missing(!f.start)}/>
      {referrals&&<ReferralPicker id="m17-referral" patient={f.patient} value={f.referral} onChange={set("referral")} lang={lang} label={t.referral}/>}
      <Field label={t.team} lang={lang} wide><textarea rows={3} maxLength={240} value={f.team} onChange={e=>set("team")(e.target.value)}/></Field>
     </FormSection>
     <FormActions primary={t.enrol} icon={<UserPlus aria-hidden="true"/>} busy={busy}/>
    </form>
   </TabPanel>}
   {s02Tab==="config"&&<TabPanel idPrefix="m17-s02" tabKey="config" active>
    <p className={styles.muted} role="note">{checkerNote}</p>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t.pkg}</th><th>{t.protocol}</th><th>{t.status}</th><th>{say("Proposed by","Proposé par")}</th><th>{say("Approved by","Approuvé par")}</th><th>{say("Action","Action")}</th></tr></thead>
     <tbody>{(cfg?.packages??[]).map(p=><tr key={p.id}><td>{packageName(p.package_code,lang)}</td><td>{p.protocol_ref}</td><td>{statusLabel(p.status,lang)}</td><td>{person(p.proposed_by)}</td><td>{person(p.approved_by)}</td><td>
      {p.status!=="ACTIVE"&&<button type="button" className={secondary} disabled={busy} onClick={()=>void run("cfg-package/"+p.id+"/approve",{expectedVersion:p.version})}><Check aria-hidden="true"/>{direct?t.switchOn:t.approve}</button>}
      {p.status==="ACTIVE"&&<button type="button" className={secondary} disabled={busy} onClick={()=>{void ask({title:t.suspend,message:`${t.suspend} ${packageName(p.package_code,lang)}?`,confirmLabel:t.suspend,tone:"danger"}).then(ok=>{if(ok)void run("cfg-package/"+p.id+"/suspend",{expectedVersion:p.version});});}}><Pause aria-hidden="true"/>{t.suspend}</button>}
     </td></tr>)}</tbody></table></div>
    <InFrontDialog open={cfgForm==="pkg"} onClose={()=>setCfgForm(null)} title={direct?say("Switch on a specialty programme","Activer un programme de spécialité"):t.proposePkg} icon={Plus} lang={lang} busy={busy}>
    {cfgForm==="pkg"&&notice&&<p className={styles.notice} role="alert">{notice}</p>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if((!PACKAGES.includes(f.cfgPackage as (typeof PACKAGES)[number])&&!SPECIALTY_PACKAGES.some(sp=>sp.code===f.cfgPackage))||f.protocol.trim().length<3){setNotice(t.invalid);return;}void propose("cfg-package",{packageCode:f.cfgPackage,protocolRef:f.protocol.trim()},()=>{setCfgForm(null);setF(s=>({...s,cfgPackage:"",protocol:""}));});}}>
     <FormSection legend={direct?say("Switch on a specialty programme","Activer un programme de spécialité"):t.proposePkg} columns={2}>
      <Field label={t.pkg} lang={lang} required><select value={f.cfgPackage} onChange={e=>set("cfgPackage")(e.target.value)}>
       <option value="">—</option>{PACKAGES.map(x=><option key={x} value={x}>{packageName(x,lang)}</option>)}</select></Field>
      <Text lang={lang} label={t.protocol} value={f.protocol} onChange={set("protocol")} required/>
     </FormSection>
     <FormActions primary={direct?t.switchOn:t.proposePkg} icon={direct?<Check aria-hidden="true"/>:<Send aria-hidden="true"/>} busy={busy}/></form></InFrontDialog>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t.pathway}</th><th>{t.pkg}</th><th>{t.status}</th><th>{say("Proposed by","Proposé par")}</th><th>{say("Approved by","Approuvé par")}</th><th>{say("Action","Action")}</th></tr></thead>
     <tbody>{(cfg?.pathways??[]).map(p=><tr key={p.id}><td>{lang==="fr"?p.label_fr:p.label_en} v{p.pathway_version}</td><td>{packageName(p.package_code,lang)}</td><td>{statusLabel(p.status,lang)}</td><td>{person(p.proposed_by)}</td><td>{person(p.approved_by)}</td><td>
      {p.status==="PROPOSED"&&<button type="button" className={secondary} disabled={busy} onClick={()=>void run("cfg-pathway/"+p.id+"/approve",{expectedVersion:p.version})}><Check aria-hidden="true"/>{direct?t.switchOn:t.approve}</button>}
      {p.status==="APPROVED"&&<button type="button" className={secondary} disabled={busy} onClick={()=>{void ask({title:t.retire,message:`${t.retire} ${p.pathway_code} v${p.pathway_version}?`,confirmLabel:t.retire,tone:"danger"}).then(ok=>{if(ok)void run("cfg-pathway/"+p.id+"/retire",{expectedVersion:p.version});});}}><Archive aria-hidden="true"/>{t.retire}</button>}
     </td></tr>)}</tbody></table></div>
    <InFrontDialog open={cfgForm==="path"} onClose={()=>setCfgForm(null)} title={direct?say("Switch on a care pathway","Activer un parcours de soins"):t.proposePath} icon={Plus} lang={lang} busy={busy}>
    {cfgForm==="path"&&notice&&<p className={styles.notice} role="alert">{notice}</p>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if((!PACKAGES.includes(f.pathPackage as (typeof PACKAGES)[number])&&!SPECIALTY_PACKAGES.some(sp=>sp.code===f.pathPackage))||!code.test(f.pathCode)||f.labelEn.trim().length<3||f.labelFr.trim().length<3||f.pathProtocol.trim().length<3||!(Number(f.pathVersion)>=1)){setNotice(t.invalid);return;}
     void propose("cfg-pathway",{packageCode:f.pathPackage,pathwayCode:f.pathCode,pathwayVersion:Number(f.pathVersion),labelEn:f.labelEn.trim(),labelFr:f.labelFr.trim(),protocolRef:f.pathProtocol.trim()},()=>{setCfgForm(null);setF(s=>({...s,pathCode:"",pathVersion:"1",labelEn:"",labelFr:"",pathProtocol:""}));});}}>
     <FormSection legend={direct?say("Switch on a care pathway","Activer un parcours de soins"):t.proposePath} columns={2}>
      <Field label={t.pkg} lang={lang} required><select value={f.pathPackage} onChange={e=>set("pathPackage")(e.target.value)}>
       <option value="">—</option>{PACKAGES.map(x=><option key={x} value={x}>{packageName(x,lang)}</option>)}</select></Field>
      <Text lang={lang} label={t.protocol} value={f.pathProtocol} onChange={set("pathProtocol")} required/>
      <Text lang={lang} label={t.pathCode} value={f.pathCode} onChange={set("pathCode")} required hint={codeHint}/>
      <Text lang={lang} label={t.pathVersion} type="number" value={f.pathVersion} onChange={set("pathVersion")} required/>
      <Text lang={lang} label={t.labelEn} value={f.labelEn} onChange={set("labelEn")} required/><Text lang={lang} label={t.labelFr} value={f.labelFr} onChange={set("labelFr")} required/>
     </FormSection>
     <FormActions primary={direct?t.switchOn:t.proposePath} icon={direct?<Check aria-hidden="true"/>:<Send aria-hidden="true"/>} busy={busy}/></form></InFrontDialog>
    <InFrontDialog open={cfgForm==="reason"} onClose={()=>setCfgForm(null)} title={t.addReason} icon={Plus} lang={lang} busy={busy}>
    {cfgForm==="reason"&&notice&&<p className={styles.notice} role="alert">{notice}</p>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!code.test(f.newReason)||f.reasonEn.trim().length<3||f.reasonFr.trim().length<3){setNotice(t.invalid);return;}
     void run("cfg-reason",{code:f.newReason,labelEn:f.reasonEn.trim(),labelFr:f.reasonFr.trim()},()=>{setCfgForm(null);setF(s=>({...s,newReason:"",reasonEn:"",reasonFr:""}));});}}>
     <FormSection legend={t.addReason} columns={2}><Text lang={lang} label={t.reasonCode} value={f.newReason} onChange={set("newReason")} required hint={codeHint}/>
      <Text lang={lang} label={t.labelEn} value={f.reasonEn} onChange={set("reasonEn")} required/><Text lang={lang} label={t.labelFr} value={f.reasonFr} onChange={set("reasonFr")} required/></FormSection>
     <FormActions primary={t.addReason} icon={<Plus aria-hidden="true"/>} busy={busy}/></form></InFrontDialog>
   </TabPanel>}
  </div>}
  {state==="ready"&&(screen==="M17-S03"||screen==="M17-S04")&&<div className={styles.panel}>
   {selector}
   {!selected&&<StateMessage kind="empty" message={t.noSelection}/>}
   {selected&&!detail&&!notice&&<StateMessage kind="loading" message={t.loading}/>}
   {detail&&<PatientBanner name={patientName(detail.patient_ref)} identifier={recordNumber(detail.patient_ref)} demographics={`${packageName(detail.package_code,lang)} · ${statusLabel(detail.status,lang)}`} allergy={detailAllergy} lang={lang}/>}
   {detail&&<PanelHead actions={epActions}><dl><div><dt>{t.pkg}</dt><dd>{packageName(detail.package_code,lang)}</dd></div><div><dt>{t.status}</dt><dd>{statusLabel(detail.status,lang)}</dd></div>
    {detail.referral_ref&&<div><dt>{lang==="fr"?"Orientation":"Referral"}</dt><dd>{t.linked}{ownerNote(detail.referral_owner_status)}</dd></div>}
    {detail.closure_reason_code&&<div><dt>{t.reason}</dt><dd>{reasonText(detail.closure_reason_code)}</dd></div>}
    {detail.outcome&&<div><dt>{t.outcomeText}</dt><dd>{parsedOutcome(detail.outcome)}</dd></div>}</dl></PanelHead>}
   {detail&&screen==="M17-S03"&&<>
    {!["CLOSED","CANCELLED"].includes(detail.status)&&activePkgs.some(p=>p.package_code===detail.package_code)&&<SessionPaidFirst key={detail.id} episode={detail.id} version={detail.version+":"+detail.assessments.length} lang={lang} busy={busy||!!pending} send={run}/>}
    <h2>{t.assessments} ({detail.assessments.length})</h2>
    {!detail.assessments.length?<StateMessage kind="empty" message={t.noneYet}/>:<ul>{detail.assessments.map(a=><li key={a.id}>{words(a.kind_code)} · {showTime(a.recorded_at)} · {parsedOutcome(a.content)}{a.supersedes_id?" ("+t.correction+")":""}</li>)}</ul>}
    <h2>{t.followups}</h2>
    {!detail.followups.length?<StateMessage kind="empty" message={t.noneYet}/>:<ul>{detail.followups.map(x=><li key={x.id}>{x.due_on} · {words(x.purpose_code)} · {statusLabel(x.status,lang)}{x.status==="SCHEDULED"&&<>{" "}
     <button type="button" className={secondary} disabled={busy} onClick={()=>void run("resolve/"+x.id,{result:"COMPLETED"})}><Check aria-hidden="true"/>{t.completed}</button>{" "}
     <button type="button" className={secondary} disabled={busy} onClick={()=>void run("resolve/"+x.id,{result:"MISSED"})}><X aria-hidden="true"/>{t.missed}</button></>}</li>)}</ul>}
    <h2>{t.links}</h2>
    <ul>{detail.orderLinks.map(o=><li key={o.id}>{LINK_KINDS[o.link_kind]?.[lang==="fr"?1:0]??o.link_kind} · {mod(o.owner_module)}{ownerNote(o.owner_status)}</li>)}</ul>
    <h2>{t.history}</h2>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t.from}</th><th>{t.to}</th><th>{t.reason}</th></tr></thead>
     <tbody>{hist.map(h=><tr key={h.version}><td>{statusLabel(h.from_status,lang)}</td><td>{statusLabel(h.to_status,lang)}</td><td>{h.reason_code?reasonText(h.reason_code):"—"}</td></tr>)}</tbody></table></div>
   </>}
   {detail&&screen==="M17-S04"&&<>
    <h2>{t.closeTitle}</h2>
    {!["TREATMENT_FOLLOWUP","REGISTERED"].includes(detail.status)&&<StateMessage kind="empty" message={statusLabel(detail.status,lang)}/>}
   </>}
  </div>}
  </fieldset>
  {pending&&!epOpen&&retryBanner}
  {/* The forms of one episode, in front of it. They stand outside the page's own command scope: a lost answer locks the page, and its retry is here. */}
  {detail&&state==="ready"&&<>
   <InFrontDialog open={epOpen==="assess"} onClose={closeEp} title={t.record} icon={Save} patient={epPatient} lang={lang} busy={busy}>
    {epTop}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();assess();}}><fieldset disabled={busy||!!pending} className={styles.commandScope}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.record} columns={2}><Text lang={lang} label={t.kind} value={f.kind} onChange={set("kind")} required/>
      <Field label={t.supersedes} lang={lang}><select value={f.supersedes} onChange={e=>set("supersedes")(e.target.value)}>
       <option value="">{t.none}</option>{detail.assessments.map(a=><option key={a.id} value={a.id}>{words(a.kind_code)} · {showTime(a.recorded_at)}</option>)}</select></Field>
      <Field label={t.content} lang={lang} required wide><textarea rows={5} value={f.content} onChange={e=>set("content")(e.target.value)}/></Field></FormSection>
     <FormActions primary={t.record} icon={<Save aria-hidden="true"/>} busy={busy}/></fieldset></form>
   </InFrontDialog>
   <InFrontDialog open={epOpen==="schedule"} onClose={closeEp} title={t.schedule} icon={CalendarPlus} patient={epPatient} lang={lang} busy={busy}>
    {epTop}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();schedule();}}><fieldset disabled={busy||!!pending} className={styles.commandScope}>
     <FormSection legend={t.schedule} columns={2}><Text lang={lang} label={t.due} type="date" value={f.due} onChange={set("due")} required/><Text lang={lang} label={t.purpose} value={f.purpose} onChange={set("purpose")} required/></FormSection>
     <FormActions primary={t.schedule} icon={<CalendarPlus aria-hidden="true"/>} busy={busy}/></fieldset></form>
   </InFrontDialog>
   <InFrontDialog open={epOpen==="link"} onClose={closeEp} title={t.link} icon={Link2} patient={epPatient} lang={lang} busy={busy}>
    {epTop}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();link();}}><fieldset disabled={busy||!!pending} className={styles.commandScope}>
     <FormSection legend={t.link} columns={2}>
      <Field label={t.linkKind} lang={lang} required><select value={f.linkKind} onChange={e=>setF(v=>({...v,linkKind:e.target.value,ext:""}))}>
       {Object.entries(LINK_KINDS).map(([k,v])=><option key={k} value={k}>{v[lang==="fr"?1:0]}</option>)}</select></Field>
      <Field label={t.ownerModule} lang={lang} required><select value={f.owner} onChange={e=>setF(v=>({...v,owner:e.target.value,ext:""}))}>
       <option value="">—</option>{OWNERS.filter(o=>o[0]===f.owner||moduleOn(o[0])).map(o=><option key={o[0]} value={o[0]}>{o[lang==="fr"?2:1]}</option>)}</select></Field>
      <OwnerRecordPicker id="m17-link-record" owner={f.owner} kind={f.linkKind} patient={detail.patient_ref} value={f.ext} onChange={set("ext")} lang={lang} label={t.extRef}/></FormSection>
     <FormActions primary={t.link} icon={<Link2 aria-hidden="true"/>} busy={busy}/></fieldset></form>
   </InFrontDialog>
   <InFrontDialog open={epOpen==="close"} onClose={closeEp} title={detail.status==="REGISTERED"?t.cancel:t.closeTitle} icon={detail.status==="REGISTERED"?Ban:Check} patient={epPatient} lang={lang} busy={busy}>
    {epTop}
    <WithInFrontConfirm>{inFront=><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void (detail.status==="TREATMENT_FOLLOWUP"?close(inFront):cancel(inFront));}}><fieldset disabled={busy||!!pending} className={styles.commandScope}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.closeTitle} columns={2}>
      <Field label={t.closureReason} lang={lang} required hint={cfg?.closureReasons.some(r=>r.active)?undefined:say("No closure reason is configured yet.","Aucun motif de clôture n'est encore configuré.")}><select value={f.reasonCode} onChange={e=>set("reasonCode")(e.target.value)}>
       <option value="">—</option>{(cfg?.closureReasons??[]).filter(r=>r.active).map(r=><option key={r.code} value={r.code}>{lang==="fr"?r.label_fr:r.label_en}</option>)}</select></Field>
      <TransferFacilityPicker id="m17-transfer" patient={detail.patient_ref} value={f.transfer} onChange={set("transfer")} lang={lang} label={t.transfer}/>
      <Field label={t.outcomeText} lang={lang} required={detail.status==="TREATMENT_FOLLOWUP"} wide><textarea rows={5} value={f.outcome} onChange={e=>set("outcome")(e.target.value)}/></Field></FormSection>
     {detail.status==="TREATMENT_FOLLOWUP"?<FormActions primary={t.close} icon={<Check aria-hidden="true"/>} busy={busy}/>
      :<div className={styles.actions}><button type="submit" className="button button-danger" disabled={busy}><Ban aria-hidden="true"/>{t.cancel}</button></div>}
    </fieldset></form>}</WithInFrontConfirm>
   </InFrontDialog>
  </>}
  {notice&&state==="ready"&&!cfgForm&&!epOpen&&<p className={styles.notice} role="status" aria-live="polite">{notice}</p>}
  {dialog}
 </section>;
}
