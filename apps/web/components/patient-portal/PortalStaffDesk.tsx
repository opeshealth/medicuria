"use client";
/* Care-team side of the patient portal (audit W9-01, W9-02, PA-06, R-W9-02): portal accounts (invite, identity check, open,
 * suspend, reinstate, close), portal settings lists, patient messages with reply, booking requests with
 * confirm or decline, result releases (approve or withdraw) and correction requests (accept or decline).
 * Every action goes through /api/patient-portal/proxy; the portal service checks the permission, the version and the
 * independent checker. Each user intent keeps one Idempotency-Key until it succeeds or its inputs change. */
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {uuidV4} from "../../lib/uuid";
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {createPortal} from "react-dom";
import {Ban,CalendarCheck,CalendarX,Check,Eye,LogIn,Pause,Play,Plus,Power,PowerOff,RefreshCw,Send,ShieldCheck,Undo2,UserPlus,X} from "lucide-react";
import {showTime} from "../../lib/facility-profile";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {call,code as CODE,type Result} from "../../lib/patient-portal/client";
import {PORTAL_RIGHTS,isPortalRight,rightWord,toCode} from "../../lib/patient-portal/words";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {api as schedulingApi} from "../../lib/scheduling/client";
import {PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {Badge,Button,CheckField,ConfirmDialog,InFrontDialog,Field,FormError,FormSection,Panel,StateMessage,TabList,TabPanel,WorklistTable,type Column,type Tone} from "../dashboards/kit";
import {Steps} from "../ui/Steps";
import {DetailPanel} from "../ui/DetailPanel";
import {StoredDocuments} from "../document-store/StoredDocuments";
import styles from "./portal-support-desk.module.css";

type Lang="en"|"fr";
export type DeskSection="ACCOUNTS"|"MESSAGES"|"BOOKINGS"|"RELEASES"|"CORRECTIONS"|"SETTINGS";
type Phase="loading"|"ready"|"error"|"signin"|"forbidden";
/** Widest date window Scheduling (M02) serves in one appointments read; a limit of that API, not a hospital choice. */
const SCHEDULING_READ_MAX_MS=31*24*3600*1000;

const D={
 en:{
  refresh:"Refresh",signIn:"Sign in with your hospital account to see this page.",signInAction:"Sign in",
  forbidden:"Your role does not allow you to see this list.",unavailable:"The list could not be loaded. Nothing was changed.",
  loading:"Loading",patient:"Patient",status:"State",received:"Received",action:"Action",open:"Open",close:"Close",
  search:"Search by patient name",noMatch:"Nothing matches this search or tab.",noName:"Name not available",filter:"Show",
  failure:"The request was refused: ",saved:"Saved. The record is now: ",busy:"Saving",
  todo:"To do",done:"Done",all:"All",reason:"Reason",reasonHint:"A few plain words, for example: no clinic that day.",needReason:"Give the reason in a few plain words.",
  // messages
  threads:"Patient messages",threadsEmpty:"No patient has written to the care team yet.",subjectLine:"Subject",team:"Care team",lastMessage:"Last message",
  conversation:"Conversation",fromPatient:"Patient",fromTeam:"Care team",reply:"Reply to the patient",replyHint:"The patient sees this reply in the portal. Do not paste results that were not released.",
  send:"Send reply",needBody:"Write the reply first.",closed:"This conversation is closed. It cannot be answered.",threadFail:"The conversation could not be opened.",
  attachments:"Attachments",
  // bookings
  bookings:"Booking requests",bookingsEmpty:"No patient has asked for an appointment yet.",service:"Service",window:"Preferred dates",
  confirmTitle:"Confirm with a booked appointment",confirmNote:"Book the appointment in Scheduling first, then choose it here. The patient sees its date and time.",
  appointment:"Booked appointment for this patient",chooseAppointment:"Select",noAppointments:"No booked appointment for this patient was found in the preferred dates. Book it in Scheduling, then refresh.",
  appointmentsFail:"Scheduling could not be read, so the request cannot be confirmed now.",appointmentsDenied:"Your role cannot read this patient’s appointments in Scheduling, so the request cannot be confirmed here.",
  confirm:"Confirm the request",decline:"Decline the request",declineTitle:"Decline",declineMessage:"The patient is told the request was declined, with the reason you give.",
  needAppointment:"Choose the booked appointment first.",windowTooLong:"The preferred dates cover more than 31 days; only the first 31 days are searched.",
  // releases
  releases:"Result releases",releasesEmpty:"No result is waiting to be released to the portal.",resource:"Document",requested:"Requested",
  approve:"Release to the patient",withdraw:"Withdraw from the portal",withdrawTitle:"Withdraw",withdrawMessage:"The patient will no longer see this document in the portal.",
  releaseNote:"A different member of staff from the one who asked for the release must approve it.",releaseNoteOne:"The person who asked for the release may also approve it. The record says when one person did both.",
  // corrections
  corrections:"Correction requests",correctionsEmpty:"No patient has asked for a correction.",item:"Record item",statement:"What the patient says",
  accept:"Accept the correction",reject:"Decline the correction",resolution:"Outcome in a few words",resolutionHint:"For example: allergy removed after review.",
  resolveTitle:"Record the outcome",resolveMessage:"The outcome is final and the patient sees it.",correctionNote:"A different member of staff from the one who opened the request must record the outcome. The record itself is changed in its own module.",correctionNoteOne:"The person who opened the request may also record the outcome. The record itself is changed in its own module.",
  noStatement:"No statement text (opened by staff with a reference).",
  // accounts (PA-06)
  accounts:"Portal accounts",accountsEmpty:"No patient has a portal account yet.",
  accountsNote:"Each step of opening an account is done by a different member of staff: one invites the patient, another confirms the identity check, a third opens the account.",reopenOther:"A suspended account can be reinstated only by someone other than the person who suspended it.",reopenOne:"The person who suspended an account may also reinstate it.",notOwn:"I am not this patient, and I do not use this account.",
  accountsNoteOne:"One member of staff may check the patient’s identity and open the account. The reference of the identity check is always kept.",
  openAction:"Confirm the identity and open the portal",openNote:"Check the patient’s identity document first, then open the portal in one press.",
  waiting:"Waiting",activeTab:"Active",suspendedTab:"Suspended",closedTab:"Closed",opened:"Invited",
  invite:"Invite a patient to the portal",invitePatient:"Patient to invite",inviteAction:"Send the invitation",needPatient:"Choose the patient first.",
  inviteNote:"The patient receives the invitation once the account is checked and opened.",
  identity:"Identity check",evidence:"Reference of the identity check",evidenceHint:"The reference recorded at registration (for example the desk check number). Never type the document itself.",
  needRef:"Enter a reference of at least 3 characters.",verify:"Confirm the identity check",activate:"Open the account",
  suspendTitle:"Suspend",suspend:"Suspend the account",suspendMessage:"The patient, and anyone acting for the patient, cannot use the portal until the account is reinstated.",
  reinstate:"Reinstate the account",reinstateMessage:"The patient can use the portal again straight away.",
  closeTitle:"Close",closeAccount:"Close the account",closeMessage:"The account is closed for good. A new invitation is needed to give portal access again.",
  suspendedFor:"Suspended for",closedFor:"Closed for",suspendHint:"A few plain words, for example: lost phone.",
  // portal settings (R-W9-02)
  settings:"Portal settings",settingsNote:"These lists feed the family access, booking and message forms. Turning an entry off hides it from new requests; past records keep it.",
  kinds:{RELATIONSHIP:"Relationships for family and carer access",SCOPE:"What a family member or carer may do",SERVICE:"Services patients can ask to book",TEAM:"Care teams patients can write to"} as Record<string,string>,
  settingsEmpty:"Nothing is set up in this list yet.",entry:"Entry",entryState:"In use",addEntry:"Add an entry",entryLabel:"Entry, in a few words",
  entryHint:{RELATIONSHIP:"For example: parent. It is saved as a short code.",SCOPE:"An entry marked “gives no right” is not known to the portal: turn it off and add the right one.",SERVICE:"For example: general consultation. It is saved as a short code.",TEAM:"For example: maternity team. It is saved as a short code."} as Record<string,string>,add:"Add",turnOff:"Turn off",turnOn:"Turn on",inUse:"In use",off:"Off",
  needEntry:"Give the entry in 2 to 64 letters or numbers.",rightLabel:"Right",chooseRight:"Choose a right",needRight:"Choose a right from the list.",allRights:"Every right is already in the list. Turn one on or off above.",
list:"List",
  selected:"Selected",
 threadsCut:"This list shows 100 conversations: patients waiting for an answer come first, the newest message at the top. Older answered or closed ones may be missing here.",cut:"This list shows 100 items: those still waiting come first, the oldest at the top. Finished ones may be missing here.",
  codes:{independent_checker_required:"A different member of staff must do this step.",stale_version:"Someone changed this record a moment ago. Refresh and try again.",
   invalid_transition:"This record is no longer waiting for this step.",thread_closed:"This conversation is closed.",permission_denied:"Your role does not allow this action.",
   idempotency_collision:"This request was already sent with other values. Refresh and try again.",
   duplicate_open_account:"This patient already has an open portal account.",invalid_evidence:"Enter the reference of the identity check.",
   invalid_reason:"Give the reason in a few plain words.",invalid_code:"Give the entry in 2 to 64 letters or numbers.",account_not_active:"This portal account is not open."} as Record<string,string>
 },
 fr:{
  refresh:"Actualiser",signIn:"Connectez-vous avec votre compte hospitalier pour voir cette page.",signInAction:"Se connecter",
  forbidden:"Votre rôle ne vous permet pas de voir cette liste.",unavailable:"La liste n’a pas pu être chargée. Rien n’a été modifié.",
  loading:"Chargement",patient:"Patient",status:"État",received:"Reçu",action:"Action",open:"Ouvrir",close:"Fermer",
  search:"Rechercher par nom de patient",noMatch:"Rien ne correspond à cette recherche ou à cet onglet.",noName:"Nom non disponible",filter:"Afficher",
  failure:"Demande refusée : ",saved:"Enregistré. L’élément est maintenant : ",busy:"Enregistrement",
  todo:"À traiter",done:"Traités",all:"Tous",reason:"Motif",reasonHint:"Quelques mots simples, par exemple : pas de consultation ce jour-là.",needReason:"Indiquez le motif en quelques mots simples.",
  threads:"Messages des patients",threadsEmpty:"Aucun patient n’a encore écrit à l’équipe soignante.",subjectLine:"Objet",team:"Équipe soignante",lastMessage:"Dernier message",
  conversation:"Conversation",fromPatient:"Patient",fromTeam:"Équipe soignante",reply:"Répondre au patient",replyHint:"Le patient voit cette réponse dans le portail. Ne collez pas de résultats non communiqués.",
  send:"Envoyer la réponse",needBody:"Rédigez d’abord la réponse.",closed:"Cette conversation est fermée. Elle ne peut pas recevoir de réponse.",threadFail:"La conversation n’a pas pu être ouverte.",
  attachments:"Pièces jointes",
  bookings:"Demandes de rendez-vous",bookingsEmpty:"Aucun patient n’a encore demandé de rendez-vous.",service:"Service",window:"Dates souhaitées",
  confirmTitle:"Confirmer avec un rendez-vous réservé",confirmNote:"Réservez d’abord le rendez-vous dans l’agenda, puis choisissez-le ici. Le patient voit sa date et son heure.",
  appointment:"Rendez-vous réservé pour ce patient",chooseAppointment:"Choisir",noAppointments:"Aucun rendez-vous réservé pour ce patient n’a été trouvé aux dates souhaitées. Réservez-le dans l’agenda, puis actualisez.",
  appointmentsFail:"L’agenda n’a pas pu être lu : la demande ne peut pas être confirmée pour le moment.",appointmentsDenied:"Votre rôle ne peut pas lire les rendez-vous de ce patient dans l’agenda : la demande ne peut pas être confirmée ici.",
  confirm:"Confirmer la demande",decline:"Refuser la demande",declineTitle:"Refuser",declineMessage:"Le patient est informé du refus, avec le motif que vous indiquez.",
  needAppointment:"Choisissez d’abord le rendez-vous réservé.",windowTooLong:"Les dates souhaitées couvrent plus de 31 jours ; seuls les 31 premiers jours sont recherchés.",
  releases:"Communication des résultats",releasesEmpty:"Aucun résultat n’attend d’être communiqué au portail.",resource:"Document",requested:"Demandé",
  approve:"Communiquer au patient",withdraw:"Retirer du portail",withdrawTitle:"Retirer",withdrawMessage:"Le patient ne verra plus ce document dans le portail.",
  releaseNote:"Un autre membre du personnel que celui qui a demandé la communication doit l’approuver.",releaseNoteOne:"La personne qui a demandé la communication peut aussi l’approuver. L’historique indique quand une seule personne a fait les deux.",
  corrections:"Demandes de correction",correctionsEmpty:"Aucun patient n’a demandé de correction.",item:"Élément du dossier",statement:"Ce que dit le patient",
  accept:"Accepter la correction",reject:"Refuser la correction",resolution:"Résultat en quelques mots",resolutionHint:"Par exemple : allergie retirée après vérification.",
  resolveTitle:"Enregistrer le résultat",resolveMessage:"Le résultat est définitif et le patient le voit.",correctionNote:"Un autre membre du personnel que celui qui a ouvert la demande doit enregistrer le résultat. Le dossier lui-même est modifié dans son propre module.",correctionNoteOne:"La personne qui a ouvert la demande peut aussi enregistrer le résultat. Le dossier lui-même est modifié dans son propre module.",
  noStatement:"Pas de texte (demande ouverte par le personnel avec une référence).",
  accounts:"Comptes du portail",accountsEmpty:"Aucun patient n’a encore de compte sur le portail.",
  accountsNote:"Chaque étape de l’ouverture d’un compte est faite par un membre du personnel différent : l’un invite le patient, un autre confirme la vérification d’identité, un troisième ouvre le compte.",reopenOther:"Un compte suspendu ne peut être rétabli que par une autre personne que celle qui l’a suspendu.",reopenOne:"La personne qui a suspendu un compte peut aussi le rétablir.",notOwn:"Je ne suis pas ce patient et je n’utilise pas ce compte.",
  accountsNoteOne:"Un seul membre du personnel peut vérifier l’identité du patient et ouvrir le compte. La référence de la vérification d’identité est toujours conservée.",
  openAction:"Confirmer l’identité et ouvrir le portail",openNote:"Vérifiez d’abord la pièce d’identité du patient, puis ouvrez le portail en une seule fois.",
  waiting:"En attente",activeTab:"Actifs",suspendedTab:"Suspendus",closedTab:"Fermés",opened:"Invité le",
  invite:"Inviter un patient sur le portail",invitePatient:"Patient à inviter",inviteAction:"Envoyer l’invitation",needPatient:"Choisissez d’abord le patient.",
  inviteNote:"Le patient reçoit l’invitation une fois le compte vérifié et ouvert.",
  identity:"Vérification d’identité",evidence:"Référence de la vérification d’identité",evidenceHint:"La référence enregistrée à l’admission (par exemple le numéro de contrôle du guichet). Ne saisissez jamais le document lui-même.",
  needRef:"Saisissez une référence d’au moins 3 caractères.",verify:"Confirmer la vérification d’identité",activate:"Ouvrir le compte",
  suspendTitle:"Suspendre",suspend:"Suspendre le compte",suspendMessage:"Le patient, et toute personne qui agit pour lui, ne peut plus utiliser le portail jusqu’au rétablissement du compte.",
  reinstate:"Rétablir le compte",reinstateMessage:"Le patient peut de nouveau utiliser le portail immédiatement.",
  closeTitle:"Fermer",closeAccount:"Fermer le compte",closeMessage:"Le compte est fermé définitivement. Une nouvelle invitation est nécessaire pour rouvrir l’accès au portail.",
  suspendedFor:"Suspendu pour",closedFor:"Fermé pour",suspendHint:"Quelques mots simples, par exemple : téléphone perdu.",
  settings:"Paramètres du portail",settingsNote:"Ces listes alimentent les formulaires d’accès des proches, de rendez-vous et de messages. Désactiver une entrée la masque pour les nouvelles demandes ; les dossiers passés la conservent.",
  kinds:{RELATIONSHIP:"Liens pour l’accès des proches et aidants",SCOPE:"Ce qu’un proche ou un aidant peut faire",SERVICE:"Services que les patients peuvent réserver",TEAM:"Équipes soignantes auxquelles les patients peuvent écrire"} as Record<string,string>,
  settingsEmpty:"Rien n’est encore configuré dans cette liste.",entry:"Entrée",entryState:"Utilisée",addEntry:"Ajouter une entrée",entryLabel:"Entrée, en quelques mots",
  entryHint:{RELATIONSHIP:"Par exemple : parent. Elle est enregistrée sous forme de code court.",SCOPE:"Une entrée marquée « ne donne aucun droit » est inconnue du portail : désactivez-la et ajoutez le bon droit.",SERVICE:"Par exemple : consultation générale. Elle est enregistrée sous forme de code court.",TEAM:"Par exemple : équipe de la maternité. Elle est enregistrée sous forme de code court."} as Record<string,string>,add:"Ajouter",turnOff:"Désactiver",turnOn:"Activer",inUse:"Utilisée",off:"Désactivée",
  needEntry:"Indiquez l’entrée en 2 à 64 lettres ou chiffres.",rightLabel:"Droit",chooseRight:"Choisir un droit",needRight:"Choisissez un droit dans la liste.",allRights:"Tous les droits sont déjà dans la liste. Activez-les ou désactivez-les ci-dessus.",
list:"Liste",
  selected:"Sélection",
 threadsCut:"Cette liste montre 100 conversations : d’abord les patients qui attendent une réponse, le message le plus récent en haut. Des conversations plus anciennes, déjà traitées ou fermées, peuvent manquer ici.",cut:"Cette liste montre 100 éléments : ceux qui attendent encore d’abord, le plus ancien en premier. Des éléments terminés peuvent manquer ici.",
  codes:{independent_checker_required:"Un autre membre du personnel doit faire cette étape.",stale_version:"Quelqu’un vient de modifier cet élément. Actualisez et réessayez.",
   invalid_transition:"Cet élément n’attend plus cette étape.",thread_closed:"Cette conversation est fermée.",permission_denied:"Votre rôle ne permet pas cette action.",
   idempotency_collision:"Cette demande a déjà été envoyée avec d’autres valeurs. Actualisez et réessayez.",
   duplicate_open_account:"Ce patient a déjà un compte portail ouvert.",invalid_evidence:"Saisissez la référence de la vérification d’identité.",
   invalid_reason:"Indiquez le motif en quelques mots simples.",invalid_code:"Indiquez l’entrée en 2 à 64 lettres ou chiffres.",account_not_active:"Ce compte portail n’est pas ouvert."} as Record<string,string>
 }
} as const;
type Words=(typeof D)[Lang];

/** Times from the services come as ISO text or epoch milliseconds. */
function when(v:unknown):string{
 if(typeof v==="number"&&Number.isFinite(v))return showTime(new Date(v).toISOString());
 if(typeof v==="string"&&v)return showTime(v);
 return "—";
}
function iso(v:unknown):string|null{
 if(typeof v==="number"&&Number.isFinite(v))return new Date(v).toISOString();
 if(typeof v==="string"&&Number.isFinite(Date.parse(v)))return new Date(v).toISOString();
 return null;
}
/** A refusal in plain words: the portal codes above, else the shared bilingual sentence (never raw English words on a French screen). */
function failText(t:Words,r:{code:string},lang:Lang){return t.codes[r.code]??serverMessage(r.code,lang);}

/** One Idempotency-Key per user intent: the same key while the inputs stay the same (a retry), a new one after success or a change. */
export function useIntentKey(){
 const last=useRef<{sig:string;key:string}|null>(null);
 return {
  key:(sig:string)=>{if(!last.current||last.current.sig!==sig)last.current={sig,key:uuidV4()};return last.current.key;},
  done:()=>{last.current=null;}
 };
}

/** Reads one staff list. quiet=true is the timed refresh: what is on screen stays when the refresh fails for a passing reason. */
export function useStaffList<R extends {id:string}>(route:string){
 const [rows,setRows]=useState<R[]>([]);const [phase,setPhase]=useState<Phase>("loading");const shown=useRef(false);
 const reload=useCallback(async(quiet=false)=>{
  if(!quiet||!shown.current)setPhase("loading");
  const r=await call<R[]>("GET",route,{query:{limit:100}});
  if(r.ok&&Array.isArray(r.data)){shown.current=true;setRows(r.data);setPhase("ready");return;}
  if(quiet&&shown.current&&!r.ok&&r.status!==401&&r.status!==403)return;
  if(!r.ok&&r.status===401&&shown.current){setPhase("ready");stayOpen("ready","signin");return;}
  shown.current=false;setRows([]);
  setPhase(!r.ok&&r.status===401?"signin":!r.ok&&r.status===403?"forbidden":"error");
 },[route]);
 useEffect(()=>{void reload();},[reload]);
 return {rows,phase,reload};
}

function ListState({phase,t,lang,onRetry}:{phase:Phase;t:Words;lang:Lang;onRetry:()=>void}){
 if(phase==="loading")return <StateMessage kind="loading" message={t.loading}/>;
 if(phase==="signin")return <StateMessage kind="login" lang={lang} message={t.signIn} action={<Button href="/login" icon={LogIn}>{t.signInAction}</Button>}/>;
 if(phase==="forbidden")return <StateMessage kind="denied" lang={lang} message={t.forbidden}/>;
 if(phase==="error")return <StateMessage kind="unavailable" lang={lang} message={t.unavailable} onRetry={onRetry}/>;
 return null;
}

type Rules={onePerson?:boolean;onePersonDecidesAccess?:boolean;onePersonAnswers?:boolean};
/** Which steps this hospital lets one person do alone. Until that is read, or when it cannot be read, the page speaks of two people; the service decides. */
export function usePortalRules():Rules{
 const [rules,setRules]=useState<Rules>({});
 useEffect(()=>{let live=true;void call<Rules>("GET","accounts/opening-rule").then(r=>{if(live&&r.ok)setRules(r.data??{});});return()=>{live=false;};},[]);
 return rules;
}
type Shared={lang:Lang;t:Words;busy:boolean;setBusy:(b:boolean)=>void;offline:boolean;
 say:(text:string,good:boolean)=>void;notice?:{text:string;good:boolean}|null;
 /** The place in the page head, right of the title, where a desk puts its own action (Invite, Add). */
 headSlot?:HTMLElement|null};
/** The action of a desk (Invite a patient, Add an entry): drawn in the page head, right of the title, never under the list. */
function DeskHeadActions({slot,children}:{slot?:HTMLElement|null;children:ReactNode}){
 return slot?createPortal(children,slot):null;
}
/** The page's last result, repeated inside an open record so a refusal is seen without closing it. */
function PanelNotice({notice}:{notice?:{text:string;good:boolean}|null}){
 return notice?<p role={notice.good?"status":"alert"} className={styles.banner} data-tone={notice.good?"good":"danger"}>{notice.text}</p>:null;
}

/** Runs one command; reports the refusal in plain words. Returns the new state on success. */
async function command(s:Shared,route:string,body:object,key:string):Promise<string|null>{
 if(s.busy)return null;
 s.setBusy(true);
 try{
  const r:Result<{status?:string}>=await call<{status?:string}>("POST",route,{body,key});
  if(!r.ok){s.say(failText(s.t,r,s.lang),false);return null;}
  const status=String(r.data?.status??"");
  s.say(s.t.saved+stateLabel(status,s.lang).toLowerCase()+".",true);
  return status||"OK";
 }finally{s.setBusy(false);}
}

type View="TODO"|"DONE"|"ALL";
function ListTools({t,query,setQuery,view,setView,counts,idPrefix,lang}:{t:Words;query:string;setQuery:(v:string)=>void;view:View;setView:(v:View)=>void;counts:Record<View,number>;idPrefix:string;lang:Lang}){
 return <>
  <Field label={t.search} lang={lang}><input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></Field>
  <TabList tabs={[{key:"TODO" as const,label:t.todo,count:counts.TODO},{key:"DONE" as const,label:t.done,count:counts.DONE},{key:"ALL" as const,label:t.all,count:counts.ALL}]}
   active={view} onChange={setView} label={t.filter} idPrefix={idPrefix}/>
 </>;
}

/* ---------- patient messages ---------- */
type ThreadRow={id:string;subject_ref:string;team_code:string;subject_line:string;status:string;version:number;last_message_at:string;created_at:string};
type ThreadDetail={id:string;subjectRef:string;teamCode:string;subjectLine:string;status:string;version:number;
 messages:{id:string;senderKind:string;body:string;attachmentRefs?:string[];createdAt:string}[]};
/** Patients' messages: open, answer, close. An answer keeps its key until it is confirmed, so a repeat does not send it twice. */
function MessagesDesk(s:Shared){
 const {t,lang}=s;const list=useStaffList<ThreadRow>("threads");
 useAutoRefresh(()=>list.reload(true),!s.busy);
 const [view,setView]=useState<View>("TODO");const [query,setQuery]=useState("");
 const [open,setOpen]=useState<ThreadDetail|null>(null);const [openFail,setOpenFail]=useState("");
 const [body,setBody]=useState("");const [error,setError]=useState("");const intent=useIntentKey();
 const who=usePatientIdentities(list.rows.map(r=>r.subject_ref));
 const name=(id:string)=>who[id]?.name?patientLabel(who[id],lang):t.noName;
 const wanted=useRef("");
 const load=async(id:string)=>{
  wanted.current=id;setOpenFail("");
  const r=await call<ThreadDetail>("GET","threads/"+id);
  // A slow answer for another patient's conversation never replaces the one opened since.
  if(wanted.current!==id)return;
  if(r.ok){setOpen(r.data);}else{setOpen(null);setOpenFail(r.status===403?t.forbidden:t.threadFail+" "+failText(t,r,lang));}
 };
 const q=query.trim().toLowerCase();
 const done=(r:ThreadRow)=>r.status!=="OPEN";
 const visible=list.rows.filter(r=>(view==="ALL"||(view==="DONE")===done(r))&&(!q||name(r.subject_ref).toLowerCase().includes(q)))
  .sort((a,b)=>String(b.last_message_at).localeCompare(String(a.last_message_at)));
 const counts={TODO:list.rows.filter(r=>!done(r)).length,DONE:list.rows.filter(done).length,ALL:list.rows.length};
 const columns:Column<ThreadRow>[]=[
  {key:"patient",label:t.patient,render:r=><strong>{name(r.subject_ref)}</strong>},
  {key:"subject",label:t.subjectLine,render:r=>r.subject_line},
  {key:"team",label:t.team,render:r=>stateLabel(r.team_code,lang)},
  {key:"last",label:t.lastMessage,render:r=>when(r.last_message_at)},
  {key:"status",label:t.status,render:r=><Badge tone={r.status==="OPEN"?"warning":undefined}>{stateLabel(r.status,lang)}</Badge>},
  {key:"open",label:t.action,render:r=><button type="button" className="button-open" aria-haspopup="dialog" aria-label={t.open+": "+name(r.subject_ref)+", "+r.subject_line} onClick={()=>{setBody("");setError("");intent.done();void load(r.id);}}><Eye aria-hidden="true"/>{t.open}</button>},
 ];
 const send=async()=>{
  if(!open)return;
  const text=body.trim();
  if(!text){setError(t.needBody);return;}
  setError("");
  const ok=await command(s,"threads/"+open.id+"/reply",{body:text,attachmentRefs:[]},intent.key(open.id+"|"+text));
  if(ok){intent.done();setBody("");await load(open.id);void list.reload(true);}
 };
 return <>
  <Panel title={t.threads} action={<Button icon={RefreshCw} onClick={()=>void list.reload()} disabled={s.busy}>{t.refresh}</Button>}>
   <ListState phase={list.phase} t={t} lang={lang} onRetry={()=>void list.reload()}/>
   <FormError message={openFail||null}/>
   {list.phase==="ready"&&(list.rows.length===0?<StateMessage kind="empty" message={t.threadsEmpty}/>:<div className={styles.tools}>
    <ListTools t={t} lang={lang} query={query} setQuery={setQuery} view={view} setView={setView} counts={counts} idPrefix="m18-threads"/>
    {list.rows.length>=100&&<p className={styles.note} role="status">{t.threadsCut}</p>}
    <TabPanel idPrefix="m18-threads" tabKey={view} active>
     <WorklistTable caption={t.threads} columns={columns} rows={visible} rowKey={r=>r.id} state={visible.length?undefined:{kind:"empty",message:t.noMatch}}/>
    </TabPanel>
   </div>)}
  </Panel>
  {/* The conversation opens in front of the list, not below it. */}
  <DetailPanel open={open!==null} onClose={()=>{setOpen(null);setBody("");intent.done();}} title={t.conversation+(open?": "+name(open.subjectRef)+" — "+open.subjectLine:"")} closeLabel={t.close} wide>
   <PanelNotice notice={s.notice}/>
   {open&&<div className="form-stack">
    <ol className={styles.messages} aria-label={t.conversation}>
     {open.messages.map(m=><li key={m.id} className={styles.message} data-from={m.senderKind==="STAFF"?"team":"patient"}>
      <p className={styles.messageMeta}><strong>{m.senderKind==="STAFF"?t.fromTeam:t.fromPatient}</strong> · {when(m.createdAt)}</p>
      <p className={styles.messageBody}>{m.body}</p>
      {m.attachmentRefs&&m.attachmentRefs.length>0&&<p className={styles.messageMeta}>{t.attachments}: {m.attachmentRefs.length}</p>}
     </li>)}
    </ol>
    {/* Files of this conversation, kept in the document store on the hospital backup server or drive (operations V1140). */}
    <FormSection legend={t.attachments}><StoredDocuments owner="portal-message" subject={open.id} lang={lang} readOnly={open.status!=="OPEN"}/></FormSection>
    {open.status!=="OPEN"?<StateMessage kind="empty" message={t.closed}/>:
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void send();}}>
      <FormSection legend={t.reply}>
       <Field label={t.reply} lang={lang} required hint={t.replyHint} error={error||undefined}><textarea rows={5} maxLength={4000} value={body} onChange={e=>setBody(e.target.value)}/></Field>
      </FormSection>
      <div className="form-actions">
       <Button type="submit" variant="primary" icon={Send} busy={s.busy} disabled={s.offline}>{t.send}</Button>
       <Button icon={X} onClick={()=>{setOpen(null);setBody("");intent.done();}}>{t.close}</Button>
      </div>
     </form>}
   </div>}
  </DetailPanel>
 </>;
}

/* ---------- booking requests ---------- */
type BookingRow={id:string;subject_ref:string;service_code:string;window_start:string;window_end:string;status:string;version:number;
 created_at:string;starts_at?:string|null;appointment_ref?:string|null;decline_reason?:string|null};
type Booked={id:string;patient_ref?:string;status:string;starts_at?:string|number;resource_code?:string};
/** Requested appointments. Confirming ties the request to an appointment that is really booked; declining needs a reason. */
function BookingsDesk(s:Shared){
 const {t,lang}=s;const list=useStaffList<BookingRow>("appointments");
 useAutoRefresh(()=>list.reload(true),!s.busy);
 const [view,setView]=useState<View>("TODO");const [query,setQuery]=useState("");
 const [selected,setSelected]=useState<BookingRow|null>(null);
 const [booked,setBooked]=useState<{state:"loading"|"ready"|"fail"|"denied";rows:Booked[];capped:boolean}>({state:"loading",rows:[],capped:false});
 const [choice,setChoice]=useState("");const [reason,setReason]=useState("");const [error,setError]=useState("");
 const [confirmDecline,setConfirmDecline]=useState(false);
 const confirmIntent=useIntentKey(),declineIntent=useIntentKey();
 const who=usePatientIdentities(list.rows.map(r=>r.subject_ref));
 const name=(id:string)=>who[id]?.name?patientLabel(who[id],lang):t.noName;
 /** This patient's own booked appointments (asked by patient, so a busy month hides none) inside the dates the patient asked for (Scheduling allows 31 days per read). */
 const readBooked=useCallback(async(row:BookingRow)=>{
  setBooked({state:"loading",rows:[],capped:false});
  const from=Date.parse(row.window_start),to=Date.parse(row.window_end),max=SCHEDULING_READ_MAX_MS;
  if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from){setBooked({state:"fail",rows:[],capped:false});return;}
  const end=Math.min(to,from+max);
  const r=await schedulingApi<{items?:Booked[]}>("GET","appointments/page",{query:{from:new Date(from).toISOString(),to:new Date(end).toISOString(),limit:100,patient:row.subject_ref}});
  if(!r.ok){setBooked({state:r.status===403||r.status===401?"denied":"fail",rows:[],capped:false});return;}
  const items=Array.isArray(r.data?.items)?r.data.items:[];
  // Without the patient-reading permission Scheduling hides patient_ref: never guess which appointment is whose.
  if(items.length>0&&items.every(i=>i.patient_ref===undefined)){setBooked({state:"denied",rows:[],capped:false});return;}
  setBooked({state:"ready",rows:items.filter(i=>i.patient_ref===row.subject_ref&&!["CANCELLED","NO_SHOW"].includes(i.status)),capped:to>end});
 },[]);
 useEffect(()=>{setChoice("");setReason("");setError("");confirmIntent.done();declineIntent.done();if(selected&&selected.status==="REQUESTED")void readBooked(selected);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[selected?.id,selected?.version,readBooked]);
 const q=query.trim().toLowerCase();
 const done=(r:BookingRow)=>r.status!=="REQUESTED";
 const visible=list.rows.filter(r=>(view==="ALL"||(view==="DONE")===done(r))&&(!q||name(r.subject_ref).toLowerCase().includes(q)))
  .sort((a,b)=>String(a.window_start).localeCompare(String(b.window_start)));
 const counts={TODO:list.rows.filter(r=>!done(r)).length,DONE:list.rows.filter(done).length,ALL:list.rows.length};
 const tone=(st:string):Tone|undefined=>st==="REQUESTED"?"warning":st==="CONFIRMED"||st==="CHECKED_IN"?"good":undefined;
 const columns:Column<BookingRow>[]=[
  {key:"patient",label:t.patient,render:r=><strong>{name(r.subject_ref)}</strong>},
  {key:"service",label:t.service,render:r=>stateLabel(r.service_code,lang)},
  {key:"window",label:t.window,render:r=>when(r.window_start)+" – "+when(r.window_end)},
  {key:"status",label:t.status,render:r=><Badge tone={tone(r.status)}>{stateLabel(r.status,lang)}</Badge>},
  {key:"received",label:t.received,render:r=>when(r.created_at)},
  {key:"open",label:t.action,render:r=><button type="button" className="button-open" aria-haspopup="dialog" aria-label={t.open+": "+name(r.subject_ref)} onClick={()=>setSelected(r)}><Eye aria-hidden="true"/>{t.open}</button>},
 ];
 const after=async(ok:string|null)=>{if(ok){confirmIntent.done();declineIntent.done();setSelected(null);await list.reload(true);}};
 const confirm=async()=>{
  if(!selected)return;
  const appt=booked.rows.find(b=>b.id===choice);const startsAt=appt?iso(appt.starts_at):null;
  if(!appt||!startsAt){setError(t.needAppointment);return;}
  setError("");
  const body={expectedVersion:selected.version,confirm:true,appointmentRef:appt.id,startsAt};
  await after(await command(s,"appointments/"+selected.id+"/decide",body,confirmIntent.key(JSON.stringify(body))));
 };
 const askDecline=()=>{if(!CODE.test(toCode(reason))){setError(t.needReason);return;}setError("");setConfirmDecline(true);};
 const decline=async()=>{
  setConfirmDecline(false);
  if(!selected)return;
  const body={expectedVersion:selected.version,confirm:false,reason:toCode(reason)};
  await after(await command(s,"appointments/"+selected.id+"/decide",body,declineIntent.key(JSON.stringify(body))));
 };
 return <>
  <Panel title={t.bookings} action={<Button icon={RefreshCw} onClick={()=>void list.reload()} disabled={s.busy}>{t.refresh}</Button>}>
   <ListState phase={list.phase} t={t} lang={lang} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&(list.rows.length===0?<StateMessage kind="empty" message={t.bookingsEmpty}/>:<div className={styles.tools}>
    <ListTools t={t} lang={lang} query={query} setQuery={setQuery} view={view} setView={setView} counts={counts} idPrefix="m18-bookings"/>
    {list.rows.length>=100&&<p className={styles.note} role="status">{t.cut}</p>}
    <TabPanel idPrefix="m18-bookings" tabKey={view} active>
     <WorklistTable caption={t.bookings} columns={columns} rows={visible} rowKey={r=>r.id} state={visible.length?undefined:{kind:"empty",message:t.noMatch}}/>
    </TabPanel>
   </div>)}
  </Panel>
  <DetailPanel open={selected!==null} onClose={()=>setSelected(null)} title={t.selected+(selected?": "+name(selected.subject_ref)+" — "+stateLabel(selected.service_code,lang):"")} closeLabel={t.close}>
   <PanelNotice notice={s.notice}/>
   {!selected?null:selected.status!=="REQUESTED"?
    <p>{stateLabel(selected.status,lang)}{selected.starts_at?" · "+when(selected.starts_at):""}{selected.decline_reason?" · "+t.reason+": "+stateLabel(selected.decline_reason,lang):""}</p>:
    <div className="form-stack">
     <FormError message={error||null}/>
     <Steps of="M18"><FormSection legend={t.confirmTitle} note={t.confirmNote}>
      {booked.state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
      {booked.state==="fail"&&<StateMessage kind="unavailable" lang={lang} message={t.appointmentsFail} onRetry={()=>void readBooked(selected)}/>}
      {booked.state==="denied"&&<StateMessage kind="denied" lang={lang} message={t.appointmentsDenied}/>}
      {booked.state==="ready"&&(booked.rows.length===0?<StateMessage kind="empty" message={t.noAppointments}/>:
       <Field label={t.appointment} lang={lang} required><select value={choice} onChange={e=>setChoice(e.target.value)}>
        <option value="">{t.chooseAppointment}</option>
        {booked.rows.map(b=><option key={b.id} value={b.id}>{when(b.starts_at)}{b.resource_code?" · "+stateLabel(b.resource_code,lang):""} · {stateLabel(b.status,lang)}</option>)}
       </select></Field>)}
      {booked.state==="ready"&&booked.capped&&<p className="text-helper">{t.windowTooLong}</p>}
      <div className="form-actions"><Button variant="primary" icon={CalendarCheck} busy={s.busy} disabled={s.offline||booked.state!=="ready"||!choice} onClick={()=>void confirm()}>{t.confirm}</Button></div>
     </FormSection>
     <FormSection legend={t.declineTitle}>
      <Field label={t.reason} lang={lang} required hint={t.reasonHint}><input value={reason} maxLength={64} autoComplete="off" onChange={e=>setReason(e.target.value)}/></Field>
      <div className="form-actions"><Button variant="danger" icon={CalendarX} disabled={s.busy||s.offline} onClick={askDecline}>{t.decline}</Button></div>
     </FormSection></Steps>
    </div>}
  </DetailPanel>
  <ConfirmDialog open={confirmDecline&&Boolean(selected)} lang={lang} tone="danger" busy={s.busy} title={t.decline}
   patientName={selected?name(selected.subject_ref):undefined} message={t.declineMessage} confirmLabel={t.decline}
   onCancel={()=>setConfirmDecline(false)} onConfirm={()=>void decline()}/>
 </>;
}

/* ---------- result releases ---------- */
type ReleaseRow={id:string;subject_ref:string;resource_ref:string;status:string;version:number;created_at:string;updated_at?:string};
/** What may be shown to the patient in the portal: release it, or withdraw it with a reason. */
function ReleasesDesk(s:Shared){
 const {t,lang}=s;const list=useStaffList<ReleaseRow>("releases");const rules=usePortalRules();
 useAutoRefresh(()=>list.reload(true),!s.busy);
 const [view,setView]=useState<View>("TODO");const [query,setQuery]=useState("");
 const [selected,setSelected]=useState<ReleaseRow|null>(null);const [reason,setReason]=useState("");const [error,setError]=useState("");
 const [confirmWithdraw,setConfirmWithdraw]=useState(false);const approveIntent=useIntentKey(),withdrawIntent=useIntentKey();
 const who=usePatientIdentities(list.rows.map(r=>r.subject_ref));
 const name=(id:string)=>who[id]?.name?patientLabel(who[id],lang):t.noName;
 useEffect(()=>{setReason("");setError("");approveIntent.done();withdrawIntent.done();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[selected?.id,selected?.version]);
 const q=query.trim().toLowerCase();
 const done=(r:ReleaseRow)=>r.status!=="PENDING";
 const visible=list.rows.filter(r=>(view==="ALL"||(view==="DONE")===done(r))&&(!q||name(r.subject_ref).toLowerCase().includes(q)));
 const counts={TODO:list.rows.filter(r=>!done(r)).length,DONE:list.rows.filter(done).length,ALL:list.rows.length};
 const tone=(st:string):Tone|undefined=>st==="PENDING"?"warning":st==="RELEASED"?"good":undefined;
 const columns:Column<ReleaseRow>[]=[
  {key:"patient",label:t.patient,render:r=><strong>{name(r.subject_ref)}</strong>},
  {key:"resource",label:t.resource,render:r=>r.resource_ref},
  {key:"status",label:t.status,render:r=><Badge tone={tone(r.status)}>{stateLabel(r.status,lang)}</Badge>},
  {key:"requested",label:t.requested,render:r=>when(r.created_at)},
  {key:"open",label:t.action,render:r=><button type="button" className="button-open" aria-haspopup="dialog" aria-label={t.open+": "+name(r.subject_ref)} onClick={()=>setSelected(r)}><Eye aria-hidden="true"/>{t.open}</button>},
 ];
 const after=async(ok:string|null)=>{if(ok){approveIntent.done();withdrawIntent.done();setSelected(null);await list.reload(true);}};
 const approve=async()=>{
  if(!selected)return;
  const body={expectedVersion:selected.version};
  await after(await command(s,"releases/"+selected.id+"/approve",body,approveIntent.key(selected.id+"|"+selected.version)));
 };
 const askWithdraw=()=>{if(!CODE.test(toCode(reason))){setError(t.needReason);return;}setError("");setConfirmWithdraw(true);};
 const withdraw=async()=>{
  setConfirmWithdraw(false);if(!selected)return;
  const body={expectedVersion:selected.version,reason:toCode(reason)};
  await after(await command(s,"releases/"+selected.id+"/withdraw",body,withdrawIntent.key(JSON.stringify(body))));
 };
 return <>
  <p className={styles.note} role="note">{rules.onePersonAnswers?t.releaseNoteOne:t.releaseNote}</p>
  <Panel title={t.releases} action={<Button icon={RefreshCw} onClick={()=>void list.reload()} disabled={s.busy}>{t.refresh}</Button>}>
   <ListState phase={list.phase} t={t} lang={lang} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&(list.rows.length===0?<StateMessage kind="empty" message={t.releasesEmpty}/>:<div className={styles.tools}>
    <ListTools t={t} lang={lang} query={query} setQuery={setQuery} view={view} setView={setView} counts={counts} idPrefix="m18-releases"/>
    {list.rows.length>=100&&<p className={styles.note} role="status">{t.cut}</p>}
    <TabPanel idPrefix="m18-releases" tabKey={view} active>
     <WorklistTable caption={t.releases} columns={columns} rows={visible} rowKey={r=>r.id} state={visible.length?undefined:{kind:"empty",message:t.noMatch}}/>
    </TabPanel>
   </div>)}
  </Panel>
  <DetailPanel open={selected!==null} onClose={()=>setSelected(null)} title={t.selected+(selected?": "+name(selected.subject_ref):"")} closeLabel={t.close}>
   <PanelNotice notice={s.notice}/>
   {selected&&<div className="form-stack">
    <p>{t.resource}: {selected.resource_ref} · <Badge tone={tone(selected.status)}>{stateLabel(selected.status,lang)}</Badge></p>
    <FormError message={error||null}/>
    <Steps of="M18"><div className="form-actions"><Button variant="primary" icon={ShieldCheck} busy={s.busy} disabled={s.offline||selected.status!=="PENDING"} onClick={()=>void approve()}>{t.approve}</Button></div>
    <FormSection legend={t.withdrawTitle}>
     <Field label={t.reason} lang={lang} required hint={t.reasonHint}><input value={reason} maxLength={64} autoComplete="off" onChange={e=>setReason(e.target.value)}/></Field>
     <div className="form-actions"><Button variant="danger" icon={Undo2} disabled={s.busy||s.offline||selected.status==="WITHDRAWN"} onClick={askWithdraw}>{t.withdraw}</Button></div>
    </FormSection></Steps>
   </div>}
  </DetailPanel>
  <ConfirmDialog open={confirmWithdraw&&Boolean(selected)} lang={lang} tone="danger" busy={s.busy} title={t.withdraw}
   patientName={selected?name(selected.subject_ref):undefined} message={t.withdrawMessage} confirmLabel={t.withdraw}
   onCancel={()=>setConfirmWithdraw(false)} onConfirm={()=>void withdraw()}/>
 </>;
}

/* ---------- correction requests ---------- */
type CorrectionRow={id:string;subject_ref:string;target_ref:string;statement_ref?:string|null;statement_text?:string|null;status:string;version:number;
 created_at:string;resolution_code?:string|null;resolved_at?:string|null};
/** Corrections asked for by patients, accepted or declined with an outcome. */
function CorrectionsDesk(s:Shared){
 const {t,lang}=s;const list=useStaffList<CorrectionRow>("corrections");const rules=usePortalRules();
 useAutoRefresh(()=>list.reload(true),!s.busy);
 const [view,setView]=useState<View>("TODO");const [query,setQuery]=useState("");
 const [selected,setSelected]=useState<CorrectionRow|null>(null);const [outcome,setOutcome]=useState("");const [error,setError]=useState("");
 const [pending,setPending]=useState<boolean|null>(null);const acceptIntent=useIntentKey(),declineIntent=useIntentKey();
 const who=usePatientIdentities(list.rows.map(r=>r.subject_ref));
 const name=(id:string)=>who[id]?.name?patientLabel(who[id],lang):t.noName;
 useEffect(()=>{setOutcome("");setError("");acceptIntent.done();declineIntent.done();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[selected?.id,selected?.version]);
 const q=query.trim().toLowerCase();
 const done=(r:CorrectionRow)=>r.status!=="OPEN";
 const visible=list.rows.filter(r=>(view==="ALL"||(view==="DONE")===done(r))&&(!q||name(r.subject_ref).toLowerCase().includes(q)));
 const counts={TODO:list.rows.filter(r=>!done(r)).length,DONE:list.rows.filter(done).length,ALL:list.rows.length};
 const tone=(st:string):Tone|undefined=>st==="OPEN"?"warning":st==="ACCEPTED"?"good":undefined;
 const columns:Column<CorrectionRow>[]=[
  {key:"patient",label:t.patient,render:r=><strong>{name(r.subject_ref)}</strong>},
  {key:"item",label:t.item,render:r=>r.target_ref},
  {key:"status",label:t.status,render:r=><Badge tone={tone(r.status)}>{stateLabel(r.status,lang)}</Badge>},
  {key:"received",label:t.received,render:r=>when(r.created_at)},
  {key:"open",label:t.action,render:r=><button type="button" className="button-open" aria-haspopup="dialog" aria-label={t.open+": "+name(r.subject_ref)} onClick={()=>setSelected(r)}><Eye aria-hidden="true"/>{t.open}</button>},
 ];
 const ask=(accept:boolean)=>{if(!CODE.test(toCode(outcome))){setError(t.needReason);return;}setError("");setPending(accept);};
 const resolve=async()=>{
  const accept=pending;setPending(null);
  if(!selected||accept===null)return;
  const body={expectedVersion:selected.version,accept,resolutionCode:toCode(outcome)};
  const intent=accept?acceptIntent:declineIntent;
  const ok=await command(s,"corrections/"+selected.id+"/resolve",body,intent.key(JSON.stringify(body)));
  if(ok){acceptIntent.done();declineIntent.done();setSelected(null);await list.reload(true);}
 };
 return <>
  <p className={styles.note} role="note">{rules.onePersonAnswers?t.correctionNoteOne:t.correctionNote}</p>
  <Panel title={t.corrections} action={<Button icon={RefreshCw} onClick={()=>void list.reload()} disabled={s.busy}>{t.refresh}</Button>}>
   <ListState phase={list.phase} t={t} lang={lang} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&(list.rows.length===0?<StateMessage kind="empty" message={t.correctionsEmpty}/>:<div className={styles.tools}>
    <ListTools t={t} lang={lang} query={query} setQuery={setQuery} view={view} setView={setView} counts={counts} idPrefix="m18-corrections"/>
    {list.rows.length>=100&&<p className={styles.note} role="status">{t.cut}</p>}
    <TabPanel idPrefix="m18-corrections" tabKey={view} active>
     <WorklistTable caption={t.corrections} columns={columns} rows={visible} rowKey={r=>r.id} state={visible.length?undefined:{kind:"empty",message:t.noMatch}}/>
    </TabPanel>
   </div>)}
  </Panel>
  <DetailPanel open={selected!==null} onClose={()=>setSelected(null)} title={t.selected+(selected?": "+name(selected.subject_ref):"")} closeLabel={t.close}>
   <PanelNotice notice={s.notice}/>
   {selected&&<div className="form-stack">
    <p>{t.item}: {selected.target_ref} · <Badge tone={tone(selected.status)}>{stateLabel(selected.status,lang)}</Badge></p>
    <FormSection legend={t.statement}>
     <p className={styles.messageBody}>{selected.statement_text||t.noStatement+(selected.statement_ref?" ("+selected.statement_ref+")":"")}</p>
    </FormSection>
    {selected.status!=="OPEN"?<p>{t.resolution}: {stateLabel(selected.resolution_code,lang)}{selected.resolved_at?" · "+when(selected.resolved_at):""}</p>:
     <Steps of="M18"><FormSection legend={t.resolveTitle}>
      <Field label={t.resolution} lang={lang} required hint={t.resolutionHint} error={error||undefined}><input value={outcome} maxLength={64} autoComplete="off" onChange={e=>setOutcome(e.target.value)}/></Field>
      <div className="form-actions">
       <Button variant="primary" icon={Check} busy={s.busy} disabled={s.offline} onClick={()=>ask(true)}>{t.accept}</Button>
       <Button variant="danger" icon={Ban} disabled={s.busy||s.offline} onClick={()=>ask(false)}>{t.reject}</Button>
      </div>
     </FormSection></Steps>}
   </div>}
  </DetailPanel>
  <ConfirmDialog open={pending!==null&&Boolean(selected)} lang={lang} tone={pending?"primary":"danger"} busy={s.busy}
   title={pending?t.accept:t.reject} patientName={selected?name(selected.subject_ref):undefined} message={t.resolveMessage}
   confirmLabel={pending?t.accept:t.reject} onCancel={()=>setPending(null)} onConfirm={()=>void resolve()}/>
 </>;
}

/* ---------- portal accounts (audit PA-06): invite, identity check, open, suspend, reinstate, close ---------- */
export type AccountRow={id:string;subject_ref:string;status:string;version:number;created_at:string;updated_at?:string;
 suspend_reason?:string|null;close_reason?:string|null;closed_at?:string|null};
type AccountView="WAITING"|"ACTIVE"|"SUSPENDED"|"CLOSED"|"ALL";
const accountView=(st:string):Exclude<AccountView,"ALL">=>st==="ACTIVE"?"ACTIVE":st==="SUSPENDED"?"SUSPENDED":st==="CLOSED"?"CLOSED":"WAITING";
const accountTone=(st:string):Tone|undefined=>st==="ACTIVE"?"good":st==="CLOSED"?undefined:"warning";
type AccountAsk="SUSPEND"|"REINSTATE"|"CLOSE"|null;
/** Portal accounts: check identity, activate, suspend, reinstate or close. Every step carries the version that was read. */
function AccountsDesk(s:Shared){
 const {t,lang}=s;const list=useStaffList<AccountRow>("accounts");
 useAutoRefresh(()=>list.reload(true),!s.busy);
 const [view,setView]=useState<AccountView>("WAITING");const [query,setQuery]=useState("");
 const [selected,setSelected]=useState<AccountRow|null>(null);
 const [patient,setPatient]=useState("");const [evidence,setEvidence]=useState("");const [reason,setReason]=useState("");
 const [error,setError]=useState("");const [inviteError,setInviteError]=useState("");const [ask,setAsk]=useState<AccountAsk>(null);
 const inviteIntent=useIntentKey(),stepIntent=useIntentKey(),checkIntent=useIntentKey(),openIntent=useIntentKey();
 const [inviteEvidence,setInviteEvidence]=useState("");
 /** The invitation form, open in front of the list; `inviteSeen` is the page result already on screen when it opened, so only a new refusal is repeated inside. */
 const [inviting,setInviting]=useState(false);const [inviteSeen,setInviteSeen]=useState<Shared["notice"]>(null);
 // Whether this hospital lets one person open an account. Until that is read, the page keeps to the separate steps.
 const rules=usePortalRules(),onePerson=rules.onePerson===true;const [notOwn,setNotOwn]=useState(false);
 const who=usePatientIdentities([...list.rows.map(r=>r.subject_ref),patient].filter(Boolean));
 const name=(id:string)=>who[id]?.name?patientLabel(who[id],lang):t.noName;
 // A new selection, or the same account at a new version, starts a new intent.
 useEffect(()=>{setEvidence("");setReason("");setError("");setAsk(null);setNotOwn(false);stepIntent.done();
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[selected?.id,selected?.version]);
 useEffect(()=>{setSelected(p=>p?list.rows.find(r=>r.id===p.id)??null:null);},[list.rows]);
 const q=query.trim().toLowerCase();
 const visible=list.rows.filter(r=>(view==="ALL"||accountView(r.status)===view)&&(!q||name(r.subject_ref).toLowerCase().includes(q)));
 const count=(k:AccountView)=>list.rows.filter(r=>k==="ALL"||accountView(r.status)===k).length;
 const columns:Column<AccountRow>[]=[
  {key:"patient",label:t.patient,render:r=><strong>{name(r.subject_ref)}</strong>},
  {key:"status",label:t.status,render:r=><Badge tone={accountTone(r.status)}>{stateLabel(r.status,lang)}</Badge>},
  {key:"opened",label:t.opened,render:r=>when(r.created_at)},
  {key:"open",label:t.action,render:r=><button type="button" className="button-open" aria-haspopup="dialog" aria-label={t.open+": "+name(r.subject_ref)} onClick={()=>setSelected(r)}><Eye aria-hidden="true"/>{t.open}</button>},
 ];
 const after=async(ok:string|null)=>{if(ok){stepIntent.done();setAsk(null);await list.reload(true);}};
 /** Identity check and opening in one press. Each step keeps its key until the account is open, so pressing again goes on where it stopped. */
 const checkAndOpen=async(id:string,version:number,reference:string):Promise<string|null>=>{
  const check={expectedVersion:version,evidenceRef:reference},open={expectedVersion:version+1};
  if(!await command(s,"accounts/"+id+"/verify",check,checkIntent.key(id+JSON.stringify(check))))return null;
  const ok=await command(s,"accounts/"+id+"/activate",open,openIntent.key(id+JSON.stringify(open)));
  if(ok){checkIntent.done();openIntent.done();}
  return ok;
 };
 const inviteAndOpen=async()=>{
  const reference=inviteEvidence.trim();
  if(!patient){setInviteError(t.needPatient);return;}
  if(reference.length<3){setInviteError(t.needRef);return;}
  if(s.busy)return;
  setInviteError("");s.setBusy(true);
  const r=await call<{id?:string}>("POST","accounts",{body:{subjectRef:patient},key:inviteIntent.key(patient)});
  s.setBusy(false);
  if(!r.ok||!r.data?.id){s.say(failText(t,r.ok?{code:"invalid_response"}:r,lang),false);return;}
  const ok=await checkAndOpen(r.data.id,1,reference);
  if(ok){inviteIntent.done();setPatient("");setInviteEvidence("");setInviting(false);}
  await list.reload(true);
 };
 const invite=async()=>{
  if(onePerson){await inviteAndOpen();return;}
  if(!patient){setInviteError(t.needPatient);return;}
  setInviteError("");
  const ok=await command(s,"accounts",{subjectRef:patient},inviteIntent.key(patient));
  if(ok){inviteIntent.done();setPatient("");setInviting(false);await list.reload(true);}
 };
 const step=async(action:"verify"|"activate")=>{
  if(!selected)return;
  let body:object={expectedVersion:selected.version};
  if(action==="verify"){
   if(evidence.trim().length<3){setError(t.needRef);return;}
   if(onePerson){setError("");const ok=await checkAndOpen(selected.id,selected.version,evidence.trim());if(ok)await after(ok);else await list.reload(true);return;}
   body={expectedVersion:selected.version,evidenceRef:evidence.trim()};
  }
  setError("");
  await after(await command(s,"accounts/"+selected.id+"/"+action,body,stepIntent.key(action+"|"+JSON.stringify(body))));
 };
 /** Suspend and close need a reason; every one of the three asks for confirmation first. */
 const request=(what:Exclude<AccountAsk,null>)=>{
  if(what!=="REINSTATE"&&!CODE.test(toCode(reason))){setError(t.needReason);return;}
  setError("");setAsk(what);
 };
 const confirmAsk=async()=>{
  const what=ask;setAsk(null);
  if(!selected||!what)return;
  const route="accounts/"+selected.id+"/"+(what==="SUSPEND"?"suspend":what==="CLOSE"?"close":"reinstate");
  const body=what==="REINSTATE"?{expectedVersion:selected.version,...(notOwn?{notOwnAccess:true}:{})}:{expectedVersion:selected.version,reason:toCode(reason)};
  await after(await command(s,route,body,stepIntent.key(what+"|"+JSON.stringify(body))));
 };
 const st=selected?.status??"";
 return <>
  {/* Page action: in the page head, right of the title; the form opens in front of the list. */}
  <Steps of="M18"><DeskHeadActions slot={s.headSlot}>
   <button type="button" className="button-primary b" aria-haspopup="dialog" onClick={()=>{setInviteError("");setInviteSeen(s.notice??null);setInviting(true);}}><UserPlus aria-hidden="true"/><span>{t.invite}</span></button>
  </DeskHeadActions></Steps>
  <p className={styles.note} role="note">{onePerson?t.accountsNoteOne:t.accountsNote} {rules.onePersonDecidesAccess?t.reopenOne:t.reopenOther}</p>
  <Panel title={t.accounts} action={<Button icon={RefreshCw} onClick={()=>void list.reload()} disabled={s.busy}>{t.refresh}</Button>}>
   <ListState phase={list.phase} t={t} lang={lang} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&(list.rows.length===0?<StateMessage kind="empty" message={t.accountsEmpty}/>:<div className={styles.tools}>
    <Field label={t.search} lang={lang}><input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></Field>
    <TabList tabs={[{key:"WAITING" as const,label:t.waiting,count:count("WAITING")},{key:"ACTIVE" as const,label:t.activeTab,count:count("ACTIVE")},
     {key:"SUSPENDED" as const,label:t.suspendedTab,count:count("SUSPENDED")},{key:"CLOSED" as const,label:t.closedTab,count:count("CLOSED")},{key:"ALL" as const,label:t.all,count:count("ALL")}]}
     active={view} onChange={setView} label={t.filter} idPrefix="m18-accounts"/>
    <TabPanel idPrefix="m18-accounts" tabKey={view} active>
     <WorklistTable caption={t.accounts} columns={columns} rows={visible} rowKey={r=>r.id} state={visible.length?undefined:{kind:"empty",message:t.noMatch}}/>
    </TabPanel>
   </div>)}
  </Panel>
  <DetailPanel open={selected!==null} onClose={()=>setSelected(null)} title={t.selected+(selected?": "+name(selected.subject_ref):"")} closeLabel={t.close}>
   <PanelNotice notice={s.notice}/>
   {selected&&<div className="form-stack">
    <p><Badge tone={accountTone(st)}>{stateLabel(st,lang)}</Badge>
     {st==="SUSPENDED"&&selected.suspend_reason?" · "+t.suspendedFor+": "+stateLabel(selected.suspend_reason,lang):""}
     {st==="CLOSED"&&selected.close_reason?" · "+t.closedFor+": "+stateLabel(selected.close_reason,lang):""}</p>
    <FormError message={error||null}/>
    <Steps of="M18">{st==="INVITED"&&<FormSection legend={t.identity}>
     <Field label={t.evidence} lang={lang} required hint={t.evidenceHint}><input value={evidence} maxLength={160} spellCheck={false} autoComplete="off" onChange={e=>setEvidence(e.target.value)}/></Field>
     <div className="form-actions"><Button variant="primary" icon={ShieldCheck} busy={s.busy} disabled={s.offline} onClick={()=>void step("verify")}>{onePerson?t.openAction:t.verify}</Button></div>
    </FormSection>}
    {st==="VERIFIED"&&<div className="form-actions"><Button variant="primary" icon={Play} busy={s.busy} disabled={s.offline} onClick={()=>void step("activate")}>{t.activate}</Button></div>}
    {st==="SUSPENDED"&&rules.onePersonDecidesAccess&&<CheckField label={t.notOwn} lang={lang} checked={notOwn} onChange={setNotOwn}/>}
    {st==="SUSPENDED"&&<div className="form-actions"><Button variant="primary" icon={Play} busy={s.busy} disabled={s.offline} onClick={()=>request("REINSTATE")}>{t.reinstate}</Button></div>}
    {st!=="CLOSED"&&<FormSection legend={st==="ACTIVE"?t.suspendTitle+" / "+t.closeTitle:t.closeTitle}>
     <Field label={t.reason} lang={lang} required hint={t.suspendHint}><input value={reason} maxLength={64} autoComplete="off" onChange={e=>setReason(e.target.value)}/></Field>
     <div className="form-actions">
      {st==="ACTIVE"&&<Button variant="danger" icon={Pause} disabled={s.busy||s.offline} onClick={()=>request("SUSPEND")}>{t.suspend}</Button>}
      <Button variant="danger" icon={Ban} disabled={s.busy||s.offline} onClick={()=>request("CLOSE")}>{t.closeAccount}</Button>
     </div>
    </FormSection>}</Steps>
   </div>}
  </DetailPanel>
  <Steps of="M18"><InFrontDialog open={inviting} onClose={()=>setInviting(false)} title={t.invite} icon={UserPlus} lang={lang} busy={s.busy}>
   {s.notice&&!s.notice.good&&s.notice!==inviteSeen&&<PanelNotice notice={s.notice}/>}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void invite();}}>
    <p className="text-helper">{onePerson?t.openNote:t.inviteNote}</p>
    <FormError message={inviteError||null}/>
    <PatientPicker id="m18-invite-patient" lang={lang} label={t.invitePatient} value={patient} onChange={setPatient}/>
    {onePerson&&<Field label={t.evidence} lang={lang} required hint={t.evidenceHint}><input value={inviteEvidence} maxLength={160} spellCheck={false} autoComplete="off" onChange={e=>setInviteEvidence(e.target.value)}/></Field>}
    <div className="form-actions"><Button type="submit" variant="primary" icon={onePerson?ShieldCheck:UserPlus} busy={s.busy} disabled={s.offline||!patient}>{onePerson?t.openAction:t.inviteAction}</Button></div>
   </form>
  </InFrontDialog></Steps>
  <ConfirmDialog open={ask!==null&&Boolean(selected)} lang={lang} tone={ask==="REINSTATE"?"primary":"danger"} busy={s.busy}
   title={ask==="SUSPEND"?t.suspend:ask==="CLOSE"?t.closeAccount:t.reinstate}
   patientName={selected?name(selected.subject_ref):undefined}
   message={ask==="SUSPEND"?t.suspendMessage:ask==="CLOSE"?t.closeMessage:t.reinstateMessage}
   confirmLabel={ask==="SUSPEND"?t.suspend:ask==="CLOSE"?t.closeAccount:t.reinstate}
   onCancel={()=>setAsk(null)} onConfirm={()=>void confirmAsk()}/>
 </>;
}

/* ---------- portal settings (audit R-W9-02): the code lists the portal forms offer ---------- */
type ConfigRow={id:string;kind:string;code:string;active:boolean;version:number};
const KINDS=["RELATIONSHIP","SCOPE","SERVICE","TEAM"] as const;
/** The code lists of the portal (teams, reasons and so on), switched on or off. */
function SettingsDesk(s:Shared){
 const {t,lang}=s;const list=useStaffList<ConfigRow>("config");
 useAutoRefresh(()=>list.reload(true),!s.busy);
 const [kind,setKind]=useState<(typeof KINDS)[number]>("RELATIONSHIP");
 const [entry,setEntry]=useState("");const [error,setError]=useState("");
 const addIntent=useIntentKey(),toggleIntent=useIntentKey();
 const [adding,setAdding]=useState(false);const [addSeen,setAddSeen]=useState<Shared["notice"]>(null);
 const rows=list.rows.filter(r=>r.kind===kind).sort((a,b)=>Number(b.active)-Number(a.active)||a.code.localeCompare(b.code));
 /** Family rights are chosen, never typed: the service checks exact codes, so a typed word was saved and gave no right. */
 const rights=kind==="SCOPE",word=(code:string)=>rights?rightWord(code,lang):stateLabel(code,lang);
 const free=Object.keys(PORTAL_RIGHTS).filter(c=>!rows.some(r=>r.code===c));
 const save=async(code:string,active:boolean,intent:ReturnType<typeof useIntentKey>)=>{
  const body={kind,code,active};
  const ok=await command(s,"config",body,intent.key(JSON.stringify(body)));
  if(ok){intent.done();await list.reload(true);}
  return ok;
 };
 const add=async()=>{
  const code=rights?entry:toCode(entry);
  if(rights?!isPortalRight(code):!CODE.test(code)){setError(rights?t.needRight:t.needEntry);return;}
  setError("");
  if(await save(code,true,addIntent)){setEntry("");setAdding(false);}
 };
 const columns:Column<ConfigRow>[]=[
  {key:"entry",label:t.entry,render:r=><strong>{word(r.code)}</strong>},
  {key:"state",label:t.status,render:r=><Badge tone={!r.active?undefined:rights&&!isPortalRight(r.code)?"warning":"good"}>{r.active?t.inUse:t.off}</Badge>},
  {key:"open",label:t.action,render:r=>!r.active&&rights&&!isPortalRight(r.code)?"—":<button type="button" disabled={s.busy||s.offline} aria-label={(r.active?t.turnOff:t.turnOn)+": "+word(r.code)}
   onClick={()=>void save(r.code,!r.active,toggleIntent)}>{r.active?<PowerOff aria-hidden="true"/>:<Power aria-hidden="true"/>}{r.active?t.turnOff:t.turnOn}</button>},
 ];
 return <>
  {/* Page action: in the page head, right of the title; the form opens in front of the list it adds to. */}
  {list.phase==="ready"&&<DeskHeadActions slot={s.headSlot}>
   <button type="button" className="button-primary b" aria-haspopup="dialog" onClick={()=>{setError("");setAddSeen(s.notice??null);setAdding(true);}}><Plus aria-hidden="true"/><span>{t.addEntry}</span></button>
  </DeskHeadActions>}
  <p className={styles.note} role="note">{t.settingsNote}</p>
  <Panel title={t.settings} action={<Button icon={RefreshCw} onClick={()=>void list.reload()} disabled={s.busy}>{t.refresh}</Button>}>
   <ListState phase={list.phase} t={t} lang={lang} onRetry={()=>void list.reload()}/>
   {list.phase==="ready"&&<div className={styles.tools}>
    <TabList tabs={KINDS.map(k=>({key:k,label:t.kinds[k],count:list.rows.filter(r=>r.kind===k&&r.active).length}))} active={kind}
     onChange={k=>{setKind(k);setEntry("");setError("");addIntent.done();}} label={t.list} idPrefix="m18-settings"/>
    <TabPanel idPrefix="m18-settings" tabKey={kind} active>
     <WorklistTable caption={t.kinds[kind]} columns={columns} rows={rows} rowKey={r=>r.id} state={rows.length?undefined:{kind:"empty",message:t.settingsEmpty}}/>
    </TabPanel>
   </div>}
  </Panel>
  <InFrontDialog open={adding&&list.phase==="ready"} onClose={()=>setAdding(false)} title={t.addEntry} description={t.kinds[kind]} icon={Plus} lang={lang} busy={s.busy}>
   {s.notice&&!s.notice.good&&s.notice!==addSeen&&<PanelNotice notice={s.notice}/>}
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void add();}}>
      <FormSection legend={t.addEntry}>
       {rights?<Field label={t.rightLabel} lang={lang} required={free.length>0} hint={free.length?t.entryHint[kind]:t.allRights} error={error||undefined}><select value={entry} disabled={!free.length} onChange={e=>setEntry(e.target.value)}>
        <option value="">{t.chooseRight}</option>{free.map(c=><option key={c} value={c}>{rightWord(c,lang)}</option>)}</select></Field>:
       <Field label={t.entryLabel} lang={lang} required hint={t.entryHint[kind]} error={error||undefined}><input value={entry} maxLength={64} autoComplete="off" onChange={e=>setEntry(e.target.value)}/></Field>}
       <div className="form-actions"><Button type="submit" variant="primary" icon={Plus} busy={s.busy} disabled={s.offline||(rights&&!free.length)}>{t.add}</Button></div>
      </FormSection>
     </form>
  </InFrontDialog>
 </>;
}

/** One care-team section of the portal. The parent owns language, offline state and the result banner. */
export function PortalStaffDesk({section,lang,offline,busy,setBusy,say,notice,headSlot}:{section:DeskSection;lang:Lang;offline:boolean;busy:boolean;
 setBusy:(b:boolean)=>void;say:(text:string,good:boolean)=>void;notice?:{text:string;good:boolean}|null;headSlot?:HTMLElement|null}){
 const s:Shared={lang,t:D[lang],busy,setBusy,offline,say,notice,headSlot};
 if(section==="ACCOUNTS")return <AccountsDesk {...s}/>;
 if(section==="SETTINGS")return <SettingsDesk {...s}/>;
 if(section==="MESSAGES")return <MessagesDesk {...s}/>;
 if(section==="BOOKINGS")return <BookingsDesk {...s}/>;
 if(section==="RELEASES")return <ReleasesDesk {...s}/>;
 return <CorrectionsDesk {...s}/>;
}
