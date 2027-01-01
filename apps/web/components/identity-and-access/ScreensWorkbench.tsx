"use client";
/** Staff accounts, clinical privileges, sign-in sessions and emergency access, one page for each. Every emergency access is recorded and
   reviewed afterwards. */
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {DateInput} from "../ui/DateInput";
import {Ban,Check,KeyRound,Plus,Send,ShieldAlert,UserPlus,X,type LucideIcon} from "lucide-react";
import {DrawnList,RowButton} from "./Drawn15";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useCallback,useEffect,useState} from "react";
import type {ReactNode} from "react";
import {call,uuid,SCREENS} from "../../lib/identity-and-access/client";
import {stateWord} from "../reliability/state-words";
import {showTime} from "../../lib/facility-profile";
import {facilityInputToIso,Badge,Button,CheckField,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,InFrontDialog,Panel,RequiredNote,StateMessage,WorklistTable,WithInFrontConfirm,useConfirmDialog} from "../dashboards/kit";
import {StaffField} from "./StaffField";
import {PatientPicker} from "../shared-pickers/pickers";
import {useDepartmentStep} from "./DepartmentStep";
import {AccessFrame,StatusBadge,refusal,useWho,useWorklist,type LoadState,type Notice} from "./AccessFrame";
import styles from "../../app/workforce/access-admin/access-admin.module.css";

export type ScreensId="M33-S01"|"M33-S02"|"M33-S04"|"M33-S06"|"M33-S07";
type Row=Record<string,unknown>;
type Decision={kind:"verify"|"priv"|"session"|"bgreview"|"bgrevoke";id:string;person:string;approve?:boolean};
const T={
 en:{none:"No records.",noMatch:"No record matches this search.",
  lead:{"M33-S01":"Every workforce account of this hospital, with who submitted it and who verified it.",
   "M33-S02":"Open an account for a member of staff. A second person verifies it before it becomes active.",
   "M33-S04":"Ask for a clinical privilege for a member of staff and decide the requests that wait for review.",
   "M33-S06":"Sign-in sessions of staff. Withdraw a session at once when a device is lost or a person has left.",
   "M33-S07":"Emergency access for a limited time on a named account. Every use is recorded and reviewed by the next staffed shift."},
  ok:"Done.",invalid:"Complete the required fields and check that the dates are in order.",
  cancel:"Cancel",status:"Status",expires:"Expires",actions:"Actions",
  open:"Open workforce account",subject:"Staff member",org:"Organisation",evidence:"Identity evidence reference",
  contact:"Contact reference",employment:"Employment reference",roles:"Roles",rolesNone:"No roles have been set up yet: accounts can only be created without roles.",
  expiresAt:"Account expiry",submitAccount:"Submit for verification",verify:"Activate verified account",reject:"Reject",
  confirmVerify:"Activate this account? You must not be the person who submitted it or the account holder.",confirmReject:"Reject this request? Nothing is granted.",
  accounts:"Workforce accounts",pending:"Waiting for verification by a second person",submittedBy:"Submitted by",verifiedBy:"Verified by",
  procedure:"Procedure",noProcedures:"No procedures have been set up yet: a privilege cannot be requested until the hospital adds its procedures.",
  credential:"Credential reference",validFrom:"Valid from",validUntil:"Valid until",requestPriv:"Request privilege review",
  approve:"Approve limited privilege",privileges:"Clinical privileges",note2:"Decision note",noteRequired:"Give a note to reject.",
  confirmApprove:"Approve this privilege? You must not be the person who asked or the person who receives it.",
  sessions:"Sessions",actor:"Staff member",authenticator:"Sign-in method",lastActivity:"Last activity",revoke:"Withdraw session",
  revokeTitle:"Withdraw this session now",reason:"Reason (5 to 500 characters)",reasonShort:"Give a reason of at least 5 characters.",confirmRevoke:"Withdraw now",
  confirmRevokeText:"This person is signed out at once.",revoked:"Withdrawn",active:"Active",ended:"Ended",
  sessionsEmpty:"No session is recorded in this list. Sign-ins with a staff ID and password or PIN, and one-click job sign-ins, are not recorded here, so people may be signed in now.",
  bgQueue:"Emergency access review queue",bgRequest:"Request emergency access",
  bgPerms:"Permissions",bgReason:"Reason (at least 10 characters)",bgResource:"Patient *",
  bgPin:"Your PIN again",bgAck:"I acknowledge this access is limited in time, recorded, and will be reviewed by the next staffed shift.",
  bgNoEligible:"No permission has been set up for emergency access; it cannot be activated.",
  bgActivate:"Activate emergency access",bgConfirm:"Activate emergency access on your own account? It ends by itself. It is recorded and reviewed.",
  accept:"Record review: accepted",escalate:"Record review: escalate",
  reviewNote:"Review note",reviewNoteRequired:"Give a note to escalate.",overdue:"Review overdue",noShift:"No review shift set up",deadline:"Review deadline",
  activeNow:"Active now",revokeBg:"End access now",confirmBgRevoke:"End this emergency access immediately?",reviewStatus:"Review",
  audit:"History of changes",seq:"No.",kind:"Change",when:"When",
  bgAudit:"Emergency access record",bgAuditNote:"Checked over the whole record. Reasons and patient details are never shown here.",
  bgAuditLoading:"Checking the record…",bgAuditForbidden:"Only a reviewer can read the emergency access record.",
  bgAuditError:"The record could not be read or checked. Treat it as unchecked.",bgAuditEmpty:"No emergency access has been recorded.",
  chainOk:"Record checked: complete and unchanged",chainBroken:"The record is not intact from entry ",chainLen:"entries",
  by:"Recorded by",linkOk:"Order",hashOk:"Content",pass:"Intact",fail:"Changed",
  recover:"Reset PIN",recoverTitle:"Give a recovery code",recoverHow:"Who gives the code",recoverSupervisor:"Supervisor",recoverItDesk:"IT desk",
  recoverReason:"Reason (5 to 300 characters)",recoverGive:"Give a code",recoverShown:"Give this code to the person. It is shown once, works once and expires at",
  recoverNote:"The person opens Recover your account on the sign-in page, types their staff ID, this code and a new PIN or password. You cannot give a code for your own account.",close:"Close"},
 fr:{none:"Aucun enregistrement.",noMatch:"Aucun enregistrement ne correspond à cette recherche.",
  lead:{"M33-S01":"Tous les comptes du personnel de cet hôpital, avec la personne qui les a soumis et celle qui les a vérifiés.",
   "M33-S02":"Ouvrez un compte pour un membre du personnel. Une seconde personne le vérifie avant son activation.",
   "M33-S04":"Demandez un privilège clinique pour un membre du personnel et décidez les demandes en attente de revue.",
   "M33-S06":"Sessions de connexion du personnel. Retirez une session immédiatement en cas de perte d'appareil ou de départ.",
   "M33-S07":"Accès d'urgence de durée limitée sur un compte nominatif. Chaque usage est enregistré et revu par le prochain quart pourvu."},
  ok:"Terminé.",invalid:"Renseignez les champs obligatoires et vérifiez l'ordre des dates.",
  cancel:"Annuler",status:"Statut",expires:"Expire",actions:"Actions",
  open:"Ouvrir un compte du personnel",subject:"Membre du personnel",org:"Organisation",evidence:"Référence de preuve d'identité",
  contact:"Référence de contact",employment:"Référence d'emploi",roles:"Rôles",rolesNone:"Aucun rôle n'est encore défini : les comptes ne peuvent être créés que sans rôle.",
  expiresAt:"Expiration du compte",submitAccount:"Soumettre pour vérification",verify:"Activer le compte vérifié",reject:"Rejeter",
  confirmVerify:"Activer ce compte ? Vous ne pouvez être ni la personne qui l'a soumis ni le titulaire.",confirmReject:"Rejeter cette demande ? Rien n'est accordé.",
  accounts:"Comptes du personnel",pending:"En attente de vérification par une seconde personne",submittedBy:"Soumis par",verifiedBy:"Vérifié par",
  procedure:"Procédure",noProcedures:"Aucune procédure n'est encore définie : aucun privilège ne peut être demandé tant que l'hôpital n'a pas ajouté ses procédures.",
  credential:"Référence de qualification",validFrom:"Valide à partir du",validUntil:"Valide jusqu'au",requestPriv:"Demander la revue d'un privilège",
  approve:"Approuver le privilège délimité",privileges:"Privilèges cliniques",note2:"Note de décision",noteRequired:"Indiquez une note pour rejeter.",
  confirmApprove:"Approuver ce privilège ? Vous ne pouvez être ni la personne qui a demandé ni celle qui le reçoit.",
  sessions:"Sessions",actor:"Membre du personnel",authenticator:"Moyen de connexion",lastActivity:"Dernière activité",revoke:"Retirer la session",
  revokeTitle:"Retirer cette session maintenant",reason:"Motif (5 à 500 caractères)",reasonShort:"Donnez un motif d'au moins 5 caractères.",confirmRevoke:"Retirer maintenant",
  confirmRevokeText:"Cette personne est déconnectée immédiatement.",revoked:"Retirée",active:"Active",ended:"Terminée",
  sessionsEmpty:"Aucune session n'est enregistrée dans cette liste. Les connexions par matricule et mot de passe ou code PIN, et les connexions en un clic par poste, n'y sont pas enregistrées : des personnes peuvent donc être connectées en ce moment.",
  bgQueue:"File de revue des accès d'urgence",bgRequest:"Demander un accès d'urgence",
  bgPerms:"Permissions",bgReason:"Motif (10 caractères minimum)",bgResource:"Patient *",
  bgPin:"Votre code PIN à nouveau",bgAck:"Je reconnais que cet accès est limité dans le temps, enregistré et sera revu par le prochain quart de travail pourvu.",
  bgNoEligible:"Aucune permission n'est définie pour l'accès d'urgence ; il ne peut pas être activé.",
  bgActivate:"Activer l'accès d'urgence",bgConfirm:"Activer un accès d'urgence sur votre propre compte ? Il se termine de lui-même. Il est enregistré et revu.",
  accept:"Enregistrer la revue : acceptée",escalate:"Enregistrer la revue : escalade",
  reviewNote:"Note de revue",reviewNoteRequired:"Indiquez une note pour escalader.",overdue:"Revue en retard",noShift:"Aucun quart de revue défini",deadline:"Échéance de revue",
  activeNow:"Actif",revokeBg:"Terminer l'accès maintenant",confirmBgRevoke:"Terminer immédiatement cet accès d'urgence ?",reviewStatus:"Revue",
  audit:"Historique des changements",seq:"N°",kind:"Changement",when:"Date",
  bgAudit:"Registre des accès d'urgence",bgAuditNote:"Vérifié sur tout le registre. Les motifs et les informations des patients ne sont jamais affichés ici.",
  bgAuditLoading:"Vérification du registre…",bgAuditForbidden:"Seul un relecteur peut lire le registre des accès d'urgence.",
  bgAuditError:"Le registre n'a pas pu être lu ni vérifié. Considérez-le comme non vérifié.",bgAuditEmpty:"Aucun accès d'urgence n'a été enregistré.",
  chainOk:"Registre vérifié : complet et inchangé",chainBroken:"Le registre n'est plus intact à partir de l'entrée ",chainLen:"entrées",
  by:"Enregistré par",linkOk:"Ordre",hashOk:"Contenu",pass:"Intact",fail:"Modifié",
  recover:"Réinitialiser le PIN",recoverTitle:"Donner un code de récupération",recoverHow:"Qui donne le code",recoverSupervisor:"Responsable",recoverItDesk:"Service informatique",
  recoverReason:"Motif (5 à 300 caractères)",recoverGive:"Donner un code",recoverShown:"Donnez ce code à la personne. Il s’affiche une seule fois, sert une fois et expire à",
  recoverNote:"La personne ouvre « Récupérer votre compte » sur la page de connexion, saisit son identifiant, ce code et un nouveau PIN ou mot de passe. Vous ne pouvez pas donner un code pour votre propre compte.",close:"Fermer"}
} as const;
const s=(v:unknown)=>v==null?"":String(v);
const PERSON_KEYS=new Set(["subject_id","submitted_by","verified_by","actor_id","actor_ref","by_ref"]);
const TIME_KEYS=new Set(["expires_at","valid_from","valid_until","last_activity_at","granted_at","review_deadline","occurred_at"]);
const STATE_KEYS=new Set(["status","review_status"]);
const PATHS:Record<ScreensId,string>={"M33-S01":"accounts","M33-S02":"accounts","M33-S04":"privileges","M33-S06":"sessions","M33-S07":"break-glass"};
const PERSON_OF:Record<ScreensId,string>={"M33-S01":"subject_id","M33-S02":"subject_id","M33-S04":"subject_id","M33-S06":"actor_id","M33-S07":"actor_id"};
const iso=(v:string)=>new Date(facilityInputToIso(v)).toISOString();
const sessionState=(r:Row)=>r.revoked_at?"REVOKED":r.active?"ACTIVE":"EXPIRED";

export function ScreensWorkbench({screen}:{screen:ScreensId}){
 const [lang,setLang]=useShellLanguage();
 const t=T[lang];
 const who=useWho(lang);
 const {ask,dialog}=useConfirmDialog(lang);
 const [state,setState]=useState<LoadState>("loading");
 const [code,setCode]=useState("");
 const [notice,setNotice]=useState<Notice>(null);
 const [formError,setFormError]=useState("");
 const [busy,setBusy]=useState(false);
 const [rows,setRows]=useState<Row[]>([]);
 const [audit,setAudit]=useState<Row[]>([]);
 const [bga,setBga]=useState<{state:"loading"|"ready"|"forbidden"|"error";chainOk:boolean;firstBad:string;len:string;entries:Row[]}>(
  {state:"loading",chainOk:true,firstBad:"",len:"0",entries:[]});
 const [options,setOptions]=useState<string[]>([]);
 const [roleCatalog,setRoleCatalog]=useState<string[]>([]);
 const [f,setF]=useState<Record<string,string>>({});
 const [picked,setPicked]=useState<string[]>([]);
 const [ack,setAck]=useState(false);
 // The hospital asks for the PIN again before an emergency access, unless its setting says no.
 const [askPin,setAskPin]=useState(true);
 const [dlg,setDlg]=useState<Decision|null>(null);
 const [text,setText]=useState("");
 const [rec,setRec]=useState<{id:string;person:string}|null>(null);
 const [recKind,setRecKind]=useState<"SUPERVISOR"|"IT_DESK">("SUPERVISOR");
 const [recText,setRecText]=useState("");
 const [issued,setIssued]=useState<{code:string;expiresAt:string}|null>(null);
 const set=(k:string)=>(e:{target:{value:string}})=>setF({...f,[k]:e.target.value});
 /** Reads the lists. A quiet read (auto refresh, or after an action) keeps the rows and what the user typed on screen. */
 const refresh=useCallback(async(quiet=false)=>{
  if(!quiet)setState("loading");
  // The history of account changes is not shown on the emergency access page, and the people who use that page may not read it.
  const withAudit=screen!=="M33-S07";
  const reqs=[call<{items:Row[]}>("GET",PATHS[screen],{base:SCREENS})];
  if(withAudit)reqs.push(call<{items:Row[]}>("GET","audit",{base:SCREENS}));
  if(screen==="M33-S02")reqs.push(call<{items:string[]}>("GET","roles",{base:SCREENS}) as never);
  if(screen==="M33-S04")reqs.push(call<{items:string[]}>("GET","procedures",{base:SCREENS}) as never);
  // The administrator may see the emergency accesses without asking for one or reviewing it (VIEW). For them the list still opens; the
  // review log, which needs more than that, is then not asked for.
  const eligible=screen==="M33-S07"?await call<{items:string[];pinRequired?:boolean|null}>("GET","break-glass-eligible",{base:SCREENS}):null;
  if(eligible?.ok)setAskPin(eligible.data.pinRequired!==false);
  if(eligible)reqs.push(Promise.resolve(!eligible.ok&&eligible.status===403?{ok:true,status:200,data:{items:[]}}:eligible) as never);
  if(eligible&&!eligible.ok&&eligible.status===403)setBga({state:"forbidden",chainOk:false,firstBad:"",len:"0",entries:[]});
  else if(screen==="M33-S07"){
   if(!quiet)setBga(b=>({...b,state:"loading"}));
   void call<{chainOk:boolean;firstBadSeq:string|null;chainLength:string;entries:Row[]}>("GET","break-glass-audit",{base:SCREENS}).then(r=>{
    if(r.ok)setBga({state:"ready",chainOk:r.data.chainOk,firstBad:s(r.data.firstBadSeq),len:s(r.data.chainLength),entries:r.data.entries});
    else setBga({state:r.status===403?"forbidden":"error",chainOk:false,firstBad:"",len:"0",entries:[]});
   });
  }
  const res=await Promise.all(reqs);
  const bad=res.find(r=>!r.ok);
  if(bad&&!bad.ok){setState(bad.status===401?stayOpen("ready","signin"):bad.status===403?"forbidden":"error");setCode(bad.code);return;}
  const ok=(i:number)=>{const r=res[i];return r&&r.ok?(r.data as {items:never[]}).items:[];};
  const extra=withAudit?2:1;
  setRows(ok(0) as Row[]);setAudit(withAudit?ok(1) as Row[]:[]);
  if(screen==="M33-S02")setRoleCatalog(ok(extra) as unknown as string[]);
  if(screen==="M33-S04"||screen==="M33-S07")setOptions(ok(extra) as unknown as string[]);
  setState("ready");
 },[screen]);
 useEffect(()=>{void refresh();},[refresh]);
 useAutoRefresh(()=>refresh(true),state==="ready"&&!busy);

 /** Sends one action. A refusal is shown next to the form that sent it (inForm) or as the result of the row action. */
 /** The form of the page (open an account, ask for a privilege, emergency access): open in front of the list, from the button of the page head. */
 const [form,setForm]=useState<null|"open"|"priv"|"bg">(null);
 const post=async(p:string,body:unknown,inForm:boolean,after?:()=>void)=>{
  setBusy(true);setNotice(null);setFormError("");
  try{
   const r=await call("POST",p,{body,base:SCREENS});
   if(!r.ok){if(inForm)setFormError(refusal(lang,r.code));else setNotice({ok:false,text:refusal(lang,r.code)});return false;}
   setNotice({ok:true,text:t.ok});after?.();await refresh(true);return true;
  }finally{setBusy(false);}
 };
 // The department and the post are an HR record: the same form asks for them, and they are saved as a second step after the account.
 const department=useDepartmentStep(screen==="M33-S02",lang,f.subject??"");
 const submitAccount=async()=>{
  if(!uuid.test(f.subject||"")||!f.org?.trim()||!f.evidence?.trim()||!f.contact?.trim()||!f.employment?.trim()||!f.expires){setFormError(t.invalid);return;}
  const missing=department.problem();if(missing){setFormError(missing);return;}
  const step=department.prepare(who(f.subject));
  const saved=await post("accounts",{subjectId:f.subject,organization:f.org,evidenceRef:f.evidence,contactRef:f.contact,employmentRef:f.employment,
   roles:picked,expiresAt:iso(f.expires)},true,()=>{setF({});setPicked([]);setForm(null);});
  // The account request is kept whatever happens next; only the department step is sent again from its own panel.
  if(saved)await step();
 };
 const submitPriv=async()=>{
  if(!uuid.test(f.subject||"")||!f.proc||!f.cred?.trim()||!f.evidence?.trim()||!f.from||!f.until||Date.parse(f.until)<=Date.parse(f.from)){setFormError(t.invalid);return;}
  await post("privileges",{subjectId:f.subject,procedureCode:f.proc,credentialRef:f.cred,evidenceRef:f.evidence,
   validFrom:iso(f.from),validUntil:iso(f.until)},true,()=>{setF({});setForm(null);});
 };
 const submitBg=async(confirm:Ask=ask)=>{
  if(picked.length===0||!f.res||(f.reason||"").trim().length<10||!ack||(askPin&&!f.pin)){setFormError(t.invalid);return;}
  if(!(await confirm({title:t.bgActivate,message:t.bgConfirm,confirmLabel:t.bgActivate,cancelLabel:t.cancel,tone:"danger"})))return;
  const opened=await post("break-glass",{permissions:picked,reason:f.reason,resourceRef:"patient:"+f.res.toLowerCase(),acknowledged:true,...(askPin?{pin:f.pin}:{})},true,()=>{setF({});setPicked([]);setAck(false);setForm(null);});
  if(!opened)setF(x=>({...x,pin:""})); // a PIN is typed for one request only
 };
 /** A decision that needs no note: asked in a dialog that names the person, then sent. */
 const decideNow=async(d:Decision)=>{
  const [title,message]:[string,string]=d.kind==="verify"?[d.approve?t.verify:t.reject,d.approve?t.confirmVerify:t.confirmReject]
   :d.kind==="priv"?[t.approve,t.confirmApprove]:[t.revokeBg,t.confirmBgRevoke];
  if(!(await ask({title:title+": "+d.person,message,confirmLabel:title,cancelLabel:t.cancel,tone:d.kind==="bgrevoke"||d.approve===false?"danger":"primary"})))return;
  if(d.kind==="verify")await post("accounts/"+d.id+"/verify",{decision:d.approve?"approve":"reject"},false);
  else if(d.kind==="priv")await post("privileges/"+d.id+"/decision",{decision:"approve"},false);
  else await post("break-glass/"+d.id+"/revoke",{},false);
 };
 /** A decision that needs a reason or a note: written in a dialog in front of the page, then sent. */
 type Ask=(q:{title:string;message:string;confirmLabel:string;cancelLabel:string;tone:"primary"|"danger"})=>Promise<boolean>;
 // Called from inside the decision dialog with that dialog's own question bar, so no second modal stacks on it.
 const runDlg=async(ask:Ask)=>{
  if(!dlg)return;
  const note=text.trim();
  let ok=false;
  if(dlg.kind==="priv"){
   if(!note){setFormError(t.noteRequired);return;}
   if(!(await ask({title:t.reject+": "+dlg.person,message:t.confirmReject,confirmLabel:t.reject,cancelLabel:t.cancel,tone:"danger"})))return;
   ok=await post("privileges/"+dlg.id+"/decision",{decision:"reject",note},true);
  }else if(dlg.kind==="session"){
   if(note.length<5){setFormError(t.reasonShort);return;}
   if(!(await ask({title:t.revokeTitle+": "+dlg.person,message:t.confirmRevokeText,confirmLabel:t.confirmRevoke,cancelLabel:t.cancel,tone:"danger"})))return;
   ok=await post("sessions/"+dlg.id+"/revoke",{reason:note},true);
  }else if(dlg.kind==="bgreview"){
   if(!dlg.approve&&!note){setFormError(t.reviewNoteRequired);return;}
   ok=await post("break-glass/"+dlg.id+"/review",note?{decision:dlg.approve?"ACCEPTED":"ESCALATED",note}:{decision:"ACCEPTED"},true);
  }
  if(ok){setDlg(null);setText("");}
 };
 const openDlg=(d:Decision)=>{setDlg(d);setText("");setFormError("");};
 const closeRec=()=>{setRec(null);setRecText("");setIssued(null);setFormError("");};
 /** A supervisor or the IT desk gives a one-time recovery code (drawing 22). The code is shown once and never kept here. */
 const giveCode=async()=>{
  if(!rec)return;
  const reason=recText.trim();
  if(reason.length<5||reason.length>300){setFormError(t.recoverReason);return;}
  setBusy(true);setFormError("");
  try{
   const r=await call<{code:string;expiresAt:string}>("POST","accounts/"+rec.id+"/recovery-code",{body:{kind:recKind,reason},base:SCREENS});
   if(!r.ok){setFormError(refusal(lang,r.code));return;}
   setIssued(r.data);setRecText("");
  }finally{setBusy(false);}
 };
 const recovery=<InFrontDialog open={rec!==null} onClose={closeRec} title={t.recoverTitle} description={rec?.person} size="simple" lang={lang} busy={busy}>
  {rec&&(issued?<div className="form-stack" role="status">
   <p>{t.recoverShown} <b>{showTime(issued.expiresAt)}</b>.</p>
   <p style={{fontSize:"1.75rem",letterSpacing:".12em",fontVariantNumeric:"tabular-nums"}}><b>{issued.code}</b></p>
   <p className={styles.note}>{t.recoverNote}</p>
   <div><Button icon={Check} onClick={closeRec}>{t.close}</Button></div>
  </div>:<form className="form-stack" noValidate aria-label={t.recoverTitle} onSubmit={e=>{e.preventDefault();void giveCode();}}>
   <Field lang={lang} label={t.recoverHow} required><select value={recKind} onChange={e=>setRecKind(e.target.value as "SUPERVISOR"|"IT_DESK")}>
    <option value="SUPERVISOR">{t.recoverSupervisor}</option><option value="IT_DESK">{t.recoverItDesk}</option></select></Field>
   <Field lang={lang} label={t.recoverReason} required error={formError||undefined}><input value={recText} maxLength={300} onChange={e=>setRecText(e.target.value)}/></Field>
   <p className={styles.note}>{t.recoverNote}</p>
   <FormActions primary={t.recoverGive} icon={<KeyRound aria-hidden="true"/>} busy={busy} secondary={<Button icon={X} onClick={closeRec}>{t.cancel}</Button>}/>
  </form>)}
 </InFrontDialog>;
 const toggle=(c:string)=>setPicked(p=>p.includes(c)?p.filter(x=>x!==c):[...p,c]);
 const personOf=(r:Row)=>who(r[PERSON_OF[screen]]);
 const list=useWorklist(screen==="M33-S02"?rows.filter(r=>r.status==="PENDING_VERIFICATION"):rows,
  r=>screen==="M33-S06"?sessionState(r):s(screen==="M33-S07"?r.review_status:r.status),
  r=>[personOf(r),s(r.organization),s(r.procedure_code)].join(" "),lang,"access-status");

 const field=(k:string,l:string,type="text",required=true,wide=false)=><Field lang={lang} label={l} required={required} optional={!required} wide={wide}>
  {type==="datetime-local"?<FacilityDateTimeInput lang={lang} required={required} value={f[k]||""} onChange={val=>setF(prev=>({...prev,[k]:val}))}/>:<DateInput type={type} value={f[k]||""} onChange={set(k)} autoComplete="off" spellCheck={false}/>}</Field>;
 const checks=(items:string[],empty:string)=>items.length===0?<p role="note" className={styles.note}>{empty}</p>:
  <FormSection legend={screen==="M33-S07"?t.bgPerms:t.roles} columns={2}>
   {items.map(c=><CheckField key={c} lang={lang} label={stateWord(lang,c)} checked={picked.includes(c)} onChange={()=>toggle(c)}/>)}</FormSection>;
 const subject=<StaffField lang={lang} label={t.subject} value={f.subject||""} onChange={value=>setF(old=>({...old,subject:value}))}/>;
 const cell=(k:string,x:unknown):ReactNode=>Array.isArray(x)?(x as string[]).map(v=>k==="permissions"?stateWord(lang,v):v).join(", "):
  TIME_KEYS.has(k)&&s(x)?showTime(s(x)):
  STATE_KEYS.has(k)?<StatusBadge lang={lang} code={x}/>:
  k==="kind"?stateWord(lang,x):
  PERSON_KEYS.has(k)?who(x):
  x as ReactNode;
 const table=(caption:string,cols:[string,string][],data:Row[],key:string,act?:(r:Row)=>ReactNode,filtered=false)=>
  <WorklistTable caption={caption} rows={data} rowKey={r=>s(r[key])} state={data.length===0?{kind:"empty",message:filtered?t.noMatch:t.none}:undefined}
   columns={[...cols.map(([k,l])=>({key:k,label:l,render:(r:Row)=>cell(k,r[k])})),...(act?[{key:"actions",label:t.actions,render:(r:Row)=><div className={styles.actions}>{act(r)}</div>}]:[])]}/>;
 const btn=(l:string,fn:()=>void,icon:LucideIcon)=><Button icon={icon} disabled={busy} onClick={fn}>{l}</Button>;
 const dlgTitle=dlg?(dlg.kind==="session"?t.revokeTitle:dlg.kind==="priv"?t.reject:dlg.approve?t.accept:t.escalate):"";
 const closeDlg=()=>{setDlg(null);setText("");setFormError("");};
 // The note or reason is written in a dialog in front of the page that names the person, then sent.
 const decision=<InFrontDialog open={dlg!==null} onClose={closeDlg} title={dlgTitle} description={dlg?.person} size="simple" lang={lang} busy={busy}>
 {dlg&&<WithInFrontConfirm>{inFront=><form className="form-stack" noValidate aria-label={dlgTitle} onSubmit={e=>{e.preventDefault();void runDlg(inFront??ask);}}>
  <Field lang={lang} label={dlg.kind==="session"?t.reason:dlg.kind==="bgreview"?t.reviewNote:t.note2} required={dlg.kind!=="bgreview"||!dlg.approve} optional={dlg.kind==="bgreview"&&dlg.approve} error={formError||undefined}>
   <input value={text} maxLength={dlg.kind==="session"?500:1000} onChange={e=>setText(e.target.value)}/></Field>
  <FormActions primary={dlg.kind==="session"?t.confirmRevoke:dlg.kind==="priv"?t.reject:dlg.approve?t.accept:t.escalate} primaryClassName={dlg.kind==="bgreview"?"button-secondary":"button-danger"}
   icon={dlg.kind==="session"?<Ban aria-hidden="true"/>:dlg.kind==="bgreview"&&dlg.approve?<Check aria-hidden="true"/>:<X aria-hidden="true"/>} busy={busy}
   secondary={<Button icon={X} onClick={closeDlg}>{t.cancel}</Button>}/>
 </form>}</WithInFrontConfirm>}
 </InFrontDialog>;
 // Page action: in the page head, right of the title; its form opens in front of the list.
 const headAction=screen==="M33-S02"?{form:"open" as const,label:t.open,icon:UserPlus}:screen==="M33-S04"?{form:"priv" as const,label:t.requestPriv,icon:Plus}
  :screen==="M33-S07"?{form:"bg" as const,label:t.bgRequest,icon:ShieldAlert}:null;
 const closeForm=()=>{setForm(null);setFormError("");};
 return <AccessFrame screen={screen} lang={lang} setLang={setLang} state={state} code={code} notice={notice} onRetry={()=>void refresh()} lead={t.lead[screen]}
  acts={headAction&&<button type="button" className="button-primary b" aria-haspopup="dialog" data-open-create="" onClick={()=>{setFormError("");setForm(headAction.form);}}><headAction.icon aria-hidden="true"/><span>{headAction.label}</span></button>}>
  {dialog}
  {recovery}
  {screen==="M33-S01"&&<DrawnList lang={lang} name={t.accounts} cols={[t.subject,t.org,t.roles,t.status,t.expires,t.actions]} stateLabel={x=>stateWord(lang,x)} emptyText={t.none}
   rows={rows.map(r=>({key:s(r.account_id),state:s(r.status),text:[personOf(r),s(r.organization)].join(" "),
    cells:[personOf(r),s(r.organization),cell("roles",r.roles),<StatusBadge key="s" lang={lang} code={r.status}/>,cell("expires_at",r.expires_at),
     r.status==="ACTIVE"?<RowButton key="a" icon={KeyRound} label={t.recover} disabled={busy} onClick={()=>{setRec({id:s(r.account_id),person:personOf(r)});setIssued(null);setFormError("");}}/>:null],
    csv:[personOf(r),s(r.organization),Array.isArray(r.roles)?(r.roles as string[]).join(", "):"",stateWord(lang,r.status),s(r.expires_at)]}))}/>}
  {screen==="M33-S02"&&<>
   <Panel title={t.pending}>
    {table(t.pending,[["subject_id",t.subject],["organization",t.org],["status",t.status],["expires_at",t.expires],["submitted_by",t.submittedBy]],list.shown,"account_id",
     r=><>{btn(t.verify,()=>void decideNow({kind:"verify",id:s(r.account_id),person:personOf(r),approve:true}),Check)}
      {btn(t.reject,()=>void decideNow({kind:"verify",id:s(r.account_id),person:personOf(r),approve:false}),X)}</>)}</Panel>
   {department.panel}
   <InFrontDialog open={form==="open"} onClose={closeForm} title={t.open} icon={UserPlus} lang={lang} busy={busy}>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submitAccount();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.open} columns={2}>{subject}{field("org",t.org)}{field("evidence",t.evidence)}{field("contact",t.contact)}
      {field("employment",t.employment)}{field("expires",t.expiresAt,"datetime-local")}</FormSection>
     {department.fields}
     {checks(roleCatalog,t.rolesNone)}
     <FormError message={formError}/>
     <FormActions primary={t.submitAccount} icon={<Send aria-hidden="true"/>} busy={busy}/></form></InFrontDialog></>}
  {screen==="M33-S04"&&<>
   <DrawnList lang={lang} name={t.privileges} cols={[t.subject,t.procedure,t.credential,t.validFrom,t.validUntil,t.status,t.note2,t.actions]} stateLabel={x=>stateWord(lang,x)} emptyText={t.none}
     rows={rows.map(r=>({key:s(r.privilege_id),state:s(r.status),text:[personOf(r),s(r.procedure_code)].join(" "),
      cells:[personOf(r),stateWord(lang,r.procedure_code),s(r.credential_ref),cell("valid_from",r.valid_from),cell("valid_until",r.valid_until),<StatusBadge key="s" lang={lang} code={r.status}/>,s(r.decision_note),
       r.status==="PENDING"?<span key="a" className={styles.actions}><RowButton icon={Check} label={t.approve} disabled={busy} onClick={()=>void decideNow({kind:"priv",id:s(r.privilege_id),person:personOf(r),approve:true})}/>
        <RowButton icon={X} label={t.reject} disabled={busy} onClick={()=>openDlg({kind:"priv",id:s(r.privilege_id),person:personOf(r),approve:false})}/></span>:null],
      csv:[personOf(r),s(r.procedure_code),s(r.credential_ref),s(r.valid_from),s(r.valid_until),stateWord(lang,r.status),s(r.decision_note)]}))}/>
    {decision}
    <InFrontDialog open={form==="priv"} onClose={closeForm} title={t.requestPriv} icon={Plus} lang={lang} busy={busy}>
    {options.length===0?<StateMessage kind="unavailable" message={t.noProcedures}/>:
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submitPriv();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.requestPriv} columns={2}>{subject}
      <Field lang={lang} label={t.procedure} required><select value={f.proc||""} onChange={set("proc")}>
       <option value="">—</option>{options.map(o=><option key={o} value={o}>{stateWord(lang,o)}</option>)}</select></Field>
      {field("cred",t.credential)}{field("evidence",t.evidence)}{field("from",t.validFrom,"datetime-local")}{field("until",t.validUntil,"datetime-local")}</FormSection>
     <FormError message={dlg?null:formError}/>
     <FormActions primary={t.requestPriv} icon={<Send aria-hidden="true"/>} busy={busy}/></form>}</InFrontDialog></>}
  {screen==="M33-S06"&&<>{rows.length===0?<StateMessage kind="empty" message={t.sessionsEmpty}/>:
   <DrawnList lang={lang} name={t.sessions} cols={[t.actor,t.authenticator,t.lastActivity,t.expires,t.status,t.actions]} stateLabel={x=>x==="REVOKED"?t.revoked:x==="ACTIVE"?t.active:t.ended} emptyText={t.noMatch}
    rows={rows.map(r=>({key:s(r.session_ref),state:sessionState(r),text:personOf(r),
     cells:[personOf(r),stateWord(lang,r.authenticator),cell("last_activity_at",r.last_activity_at),cell("expires_at",r.expires_at),
      r.revoked_at?<><Badge tone="urgent">{t.revoked}</Badge>{r.revoke_reason?" "+s(r.revoke_reason):""}</>:<Badge tone={r.active?"good":undefined}>{r.active?t.active:t.ended}</Badge>,
      r.active&&!r.revoked_at?<RowButton key="a" icon={Ban} label={t.revoke} disabled={busy} onClick={()=>openDlg({kind:"session",id:s(r.session_ref),person:personOf(r)})}/>:null],
     csv:[personOf(r),s(r.authenticator),s(r.last_activity_at),s(r.expires_at),sessionState(r)]}))}/>}
   {decision}</>}
  {screen==="M33-S07"&&<>
   <DrawnList lang={lang} name={t.bgQueue} cols={[t.actor,t.bgPerms,t.bgReason,t.when,t.expires,t.deadline,t.status,t.reviewStatus,t.actions]} stateLabel={x=>stateWord(lang,x)} emptyText={t.none}
     rows={rows.map(r=>({key:s(r.grant_id),state:s(r.review_status),text:[personOf(r),s(r.reason)].join(" "),
      cells:[personOf(r),cell("permissions",r.permissions),s(r.reason),cell("granted_at",r.granted_at),cell("expires_at",r.expires_at),cell("review_deadline",r.review_deadline),
       <span key="f" className={styles.actions}>{Boolean(r.overdue)&&<Badge tone="urgent">{t.overdue}</Badge>}{Boolean(r.no_review_shift_configured)&&<Badge tone="warning">{t.noShift}</Badge>}{Boolean(r.currently_active)&&<Badge tone="info">{t.activeNow}</Badge>}</span>,
       <StatusBadge key="r" lang={lang} code={r.review_status}/>,
       <span key="a" className={styles.actions}>
        {r.currently_active&&!r.revoked_at?<RowButton icon={Ban} label={t.revokeBg} disabled={busy} onClick={()=>void decideNow({kind:"bgrevoke",id:s(r.grant_id),person:personOf(r)})}/>:null}
        {r.review_status==="PENDING"&&!r.currently_active?<><RowButton icon={Check} label={t.accept} disabled={busy} onClick={()=>openDlg({kind:"bgreview",id:s(r.grant_id),person:personOf(r),approve:true})}/>
         <RowButton icon={ShieldAlert} label={t.escalate} disabled={busy} onClick={()=>openDlg({kind:"bgreview",id:s(r.grant_id),person:personOf(r),approve:false})}/></>:null}</span>],
      csv:[personOf(r),Array.isArray(r.permissions)?(r.permissions as string[]).map(v=>stateWord(lang,v)).join(", "):"",s(r.reason),s(r.granted_at),s(r.expires_at),s(r.review_deadline),"",stateWord(lang,r.review_status)]}))}/>
    {decision}
    <InFrontDialog open={form==="bg"} onClose={closeForm} title={t.bgRequest} icon={ShieldAlert} lang={lang} busy={busy}>
    {options.length===0?<StateMessage kind="unavailable" message={t.bgNoEligible}/>:
    <WithInFrontConfirm>{inFront=><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submitBg(inFront??ask);}}>
     <RequiredNote lang={lang}/>
     {checks(options,t.bgNoEligible)}
     <FormSection legend={t.bgRequest}>{field("reason",t.bgReason)}<PatientPicker id="bg-patient" label={t.bgResource} value={f.res??""} onChange={res=>setF(x=>({...x,res}))} lang={lang}/>
      {askPin&&<Field lang={lang} label={t.bgPin} required><input type="password" inputMode="numeric" autoComplete="off" maxLength={12} value={f.pin??""} onChange={e=>{const pin=e.target.value.replace(/\D/g,"");setF(x=>({...x,pin}));}}/></Field>}
      <CheckField lang={lang} label={t.bgAck} required checked={ack} onChange={setAck}/></FormSection>
     <FormError message={dlg?null:formError}/>
     <FormActions primary={t.bgActivate} primaryClassName="button-danger" icon={<ShieldAlert aria-hidden="true"/>} busy={busy} disabled={!ack}/></form>}</WithInFrontConfirm>}</InFrontDialog>
   <Panel title={t.bgAudit} description={t.bgAuditNote}>
    {bga.state==="loading"&&<StateMessage kind="loading" message={t.bgAuditLoading}/>}
    {bga.state==="forbidden"&&<StateMessage kind="denied" message={t.bgAuditForbidden}/>}
    {bga.state==="error"&&<StateMessage kind="error" lang={lang} message={t.bgAuditError} onRetry={()=>void refresh(true)}/>}
    {bga.state==="ready"&&<>
     <p role={bga.chainOk?"status":"alert"}><Badge tone={bga.chainOk?"good":"urgent"}>{bga.chainOk?t.chainOk:t.chainBroken+bga.firstBad}</Badge> {bga.len} {t.chainLen}</p>
     {bga.entries.length===0?<StateMessage kind="empty" message={t.bgAuditEmpty}/>:
      <WorklistTable caption={t.bgAudit} rows={bga.entries} rowKey={a=>s(a.seq)} columns={[
       {key:"seq",label:t.seq,numeric:true,render:a=>s(a.seq)},
       {key:"when",label:t.when,render:a=>cell("occurred_at",a.occurred_at)},
       {key:"kind",label:t.kind,render:a=>stateWord(lang,a.kind)},
       {key:"actor",label:t.actor,render:a=>who(a.actor_ref)},
       {key:"by",label:t.by,render:a=>who(a.by_ref)},
       {key:"link",label:t.linkOk,render:a=><Badge tone={a.link_ok?"good":"urgent"}>{a.link_ok?t.pass:t.fail}</Badge>},
       {key:"hash",label:t.hashOk,render:a=><Badge tone={a.hash_ok?"good":"urgent"}>{a.hash_ok?t.pass:t.fail}</Badge>}
      ]}/>}</>}</Panel></>}
  {screen!=="M33-S07"&&<Panel title={t.audit}>
   {table(t.audit,[["occurred_at",t.when],["kind",t.kind],["actor_id",t.actor]],audit,"seq")}</Panel>}
 </AccessFrame>;
}
