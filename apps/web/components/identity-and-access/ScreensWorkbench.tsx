"use client";
import {Ban,Check,Send,ShieldAlert,X,type LucideIcon} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useCallback,useEffect,useState} from "react";
import type {ReactNode} from "react";
import {call,uuid,SCREENS} from "../../lib/identity-and-access/client";
import {stateWord} from "../reliability/state-words";
import {showTime} from "../../lib/facility-profile";
import {Badge,Button,CheckField,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,InFrontDialog,Panel,RequiredNote,StateMessage,TabPanel,WorklistTable,WithInFrontConfirm,useConfirmDialog} from "../dashboards/kit";
import {StaffField} from "./StaffField";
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
   "M33-S07":"Emergency access for 30 minutes on a named account. Every use is recorded and reviewed by the next staffed shift."},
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
  sessionsEmpty:"No sessions are recorded yet. A session appears here as soon as a member of staff signs in.",
  bgQueue:"Emergency access review queue",bgRequest:"Request emergency access",
  bgPerms:"Permissions",bgReason:"Reason (at least 10 characters)",bgResource:"Patient or record concerned",
  bgAck:"I acknowledge this access is limited in time, recorded, and will be reviewed by the next staffed shift.",
  bgNoEligible:"No permission has been set up for emergency access; it cannot be activated.",
  bgActivate:"Activate emergency access",bgConfirm:"Activate emergency access for 30 minutes on your own account? It is recorded and reviewed.",
  accept:"Record review: accepted",escalate:"Record review: escalate",
  reviewNote:"Review note",reviewNoteRequired:"Give a note to escalate.",overdue:"Review overdue",noShift:"No review shift set up",deadline:"Review deadline",
  activeNow:"Active now",revokeBg:"End access now",confirmBgRevoke:"End this emergency access immediately?",reviewStatus:"Review",
  audit:"History of changes",seq:"No.",kind:"Change",when:"When",
  bgAudit:"Emergency access record",bgAuditNote:"Checked over the whole record. Reasons and patient details are never shown here.",
  bgAuditLoading:"Checking the record…",bgAuditForbidden:"Only a reviewer can read the emergency access record.",
  bgAuditError:"The record could not be read or checked. Treat it as unchecked.",bgAuditEmpty:"No emergency access has been recorded.",
  chainOk:"Record checked: complete and unchanged",chainBroken:"The record is not intact from entry ",chainLen:"entries",
  by:"Recorded by",linkOk:"Order",hashOk:"Content",pass:"Intact",fail:"Changed"},
 fr:{none:"Aucun enregistrement.",noMatch:"Aucun enregistrement ne correspond à cette recherche.",
  lead:{"M33-S01":"Tous les comptes du personnel de cet hôpital, avec la personne qui les a soumis et celle qui les a vérifiés.",
   "M33-S02":"Ouvrez un compte pour un membre du personnel. Une seconde personne le vérifie avant son activation.",
   "M33-S04":"Demandez un privilège clinique pour un membre du personnel et décidez les demandes en attente de revue.",
   "M33-S06":"Sessions de connexion du personnel. Retirez une session immédiatement en cas de perte d'appareil ou de départ.",
   "M33-S07":"Accès d'urgence de 30 minutes sur un compte nominatif. Chaque usage est enregistré et revu par le prochain quart pourvu."},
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
  sessionsEmpty:"Aucune session n'est encore enregistrée. Une session apparaît ici dès qu'un membre du personnel se connecte.",
  bgQueue:"File de revue des accès d'urgence",bgRequest:"Demander un accès d'urgence",
  bgPerms:"Permissions",bgReason:"Motif (10 caractères minimum)",bgResource:"Patient ou dossier concerné",
  bgAck:"Je reconnais que cet accès est limité dans le temps, enregistré et sera revu par le prochain quart de travail pourvu.",
  bgNoEligible:"Aucune permission n'est définie pour l'accès d'urgence ; il ne peut pas être activé.",
  bgActivate:"Activer l'accès d'urgence",bgConfirm:"Activer un accès d'urgence de 30 minutes sur votre propre compte ? Il est enregistré et revu.",
  accept:"Enregistrer la revue : acceptée",escalate:"Enregistrer la revue : escalade",
  reviewNote:"Note de revue",reviewNoteRequired:"Indiquez une note pour escalader.",overdue:"Revue en retard",noShift:"Aucun quart de revue défini",deadline:"Échéance de revue",
  activeNow:"Actif",revokeBg:"Terminer l'accès maintenant",confirmBgRevoke:"Terminer immédiatement cet accès d'urgence ?",reviewStatus:"Revue",
  audit:"Historique des changements",seq:"N°",kind:"Changement",when:"Date",
  bgAudit:"Registre des accès d'urgence",bgAuditNote:"Vérifié sur tout le registre. Les motifs et les informations des patients ne sont jamais affichés ici.",
  bgAuditLoading:"Vérification du registre…",bgAuditForbidden:"Seul un relecteur peut lire le registre des accès d'urgence.",
  bgAuditError:"Le registre n'a pas pu être lu ni vérifié. Considérez-le comme non vérifié.",bgAuditEmpty:"Aucun accès d'urgence n'a été enregistré.",
  chainOk:"Registre vérifié : complet et inchangé",chainBroken:"Le registre n'est plus intact à partir de l'entrée ",chainLen:"entrées",
  by:"Enregistré par",linkOk:"Ordre",hashOk:"Contenu",pass:"Intact",fail:"Modifié"}
} as const;
const s=(v:unknown)=>v==null?"":String(v);
const PERSON_KEYS=new Set(["subject_id","submitted_by","verified_by","actor_id","actor_ref","by_ref"]);
const TIME_KEYS=new Set(["expires_at","valid_from","valid_until","last_activity_at","granted_at","review_deadline","occurred_at"]);
const STATE_KEYS=new Set(["status","review_status"]);
const PATHS:Record<ScreensId,string>={"M33-S01":"accounts","M33-S02":"accounts","M33-S04":"privileges","M33-S06":"sessions","M33-S07":"break-glass"};
const PERSON_OF:Record<ScreensId,string>={"M33-S01":"subject_id","M33-S02":"subject_id","M33-S04":"subject_id","M33-S06":"actor_id","M33-S07":"actor_id"};
const iso=(v:string)=>new Date(v).toISOString();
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
 const [dlg,setDlg]=useState<Decision|null>(null);
 const [text,setText]=useState("");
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
  if(screen==="M33-S07")reqs.push(call<{items:string[]}>("GET","break-glass-eligible",{base:SCREENS}) as never);
  if(screen==="M33-S07"){
   if(!quiet)setBga(b=>({...b,state:"loading"}));
   void call<{chainOk:boolean;firstBadSeq:string|null;chainLength:string;entries:Row[]}>("GET","break-glass-audit",{base:SCREENS}).then(r=>{
    if(r.ok)setBga({state:"ready",chainOk:r.data.chainOk,firstBad:s(r.data.firstBadSeq),len:s(r.data.chainLength),entries:r.data.entries});
    else setBga({state:r.status===403?"forbidden":"error",chainOk:false,firstBad:"",len:"0",entries:[]});
   });
  }
  const res=await Promise.all(reqs);
  const bad=res.find(r=>!r.ok);
  if(bad&&!bad.ok){setState(bad.status===401?"signin":bad.status===403?"forbidden":"error");setCode(bad.code);return;}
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
 const post=async(p:string,body:unknown,inForm:boolean,after?:()=>void)=>{
  setBusy(true);setNotice(null);setFormError("");
  try{
   const r=await call("POST",p,{body,base:SCREENS});
   if(!r.ok){if(inForm)setFormError(refusal(lang,r.code));else setNotice({ok:false,text:refusal(lang,r.code)});return false;}
   setNotice({ok:true,text:t.ok});after?.();await refresh(true);return true;
  }finally{setBusy(false);}
 };
 const submitAccount=async()=>{
  if(!uuid.test(f.subject||"")||!f.org?.trim()||!f.evidence?.trim()||!f.contact?.trim()||!f.employment?.trim()||!f.expires){setFormError(t.invalid);return;}
  await post("accounts",{subjectId:f.subject,organization:f.org,evidenceRef:f.evidence,contactRef:f.contact,employmentRef:f.employment,
   roles:picked,expiresAt:iso(f.expires)},true,()=>{setF({});setPicked([]);});
 };
 const submitPriv=async()=>{
  if(!uuid.test(f.subject||"")||!f.proc||!f.cred?.trim()||!f.evidence?.trim()||!f.from||!f.until||Date.parse(f.until)<=Date.parse(f.from)){setFormError(t.invalid);return;}
  await post("privileges",{subjectId:f.subject,procedureCode:f.proc,credentialRef:f.cred,evidenceRef:f.evidence,
   validFrom:iso(f.from),validUntil:iso(f.until)},true,()=>setF({}));
 };
 const submitBg=async()=>{
  if(picked.length===0||(f.reason||"").trim().length<10||!ack){setFormError(t.invalid);return;}
  if(!(await ask({title:t.bgActivate,message:t.bgConfirm,confirmLabel:t.bgActivate,cancelLabel:t.cancel,tone:"danger"})))return;
  await post("break-glass",{permissions:picked,reason:f.reason,resourceRef:f.res||undefined,acknowledged:true},true,()=>{setF({});setPicked([]);setAck(false);});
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
 const toggle=(c:string)=>setPicked(p=>p.includes(c)?p.filter(x=>x!==c):[...p,c]);
 const personOf=(r:Row)=>who(r[PERSON_OF[screen]]);
 const list=useWorklist(screen==="M33-S02"?rows.filter(r=>r.status==="PENDING_VERIFICATION"):rows,
  r=>screen==="M33-S06"?sessionState(r):s(screen==="M33-S07"?r.review_status:r.status),
  r=>[personOf(r),s(r.organization),s(r.procedure_code)].join(" "),lang,"access-status");

 const field=(k:string,l:string,type="text",required=true,wide=false)=><Field lang={lang} label={l} required={required} optional={!required} wide={wide}>
  {type==="datetime-local"?<FacilityDateTimeInput lang={lang} required={required} value={f[k]||""} onChange={val=>setF(prev=>({...prev,[k]:val}))}/>:<input type={type} value={f[k]||""} onChange={set(k)} autoComplete="off" spellCheck={false}/>}</Field>;
 const checks=(items:string[],empty:string)=>items.length===0?<p role="note" className={styles.note}>{empty}</p>:
  <FormSection legend={screen==="M33-S07"?t.bgPerms:t.roles} columns={2}>
   {items.map(c=><CheckField key={c} lang={lang} label={stateWord(lang,c)} checked={picked.includes(c)} onChange={()=>toggle(c)}/>)}</FormSection>;
 const subject=<StaffField lang={lang} label={t.subject} value={f.subject||""} onChange={value=>setF(old=>({...old,subject:value}))}/>;
 const cell=(k:string,x:unknown):ReactNode=>Array.isArray(x)?(x as string[]).join(", "):
  TIME_KEYS.has(k)&&s(x)?showTime(s(x)):
  STATE_KEYS.has(k)?<StatusBadge lang={lang} code={x}/>:
  k==="kind"?stateWord(lang,x):
  PERSON_KEYS.has(k)?who(x):
  x as ReactNode;
 const table=(caption:string,cols:[string,string][],data:Row[],key:string,act?:(r:Row)=>ReactNode,filtered=false)=>
  <WorklistTable caption={caption} rows={data} rowKey={r=>s(r[key])} state={data.length===0?{kind:"empty",message:filtered?t.noMatch:t.none}:undefined}
   columns={[...cols.map(([k,l])=>({key:k,label:l,render:(r:Row)=>cell(k,r[k])})),...(act?[{key:"actions",label:t.actions,render:(r:Row)=><div className={styles.actions}>{act(r)}</div>}]:[])]}/>;
 const btn=(l:string,fn:()=>void,icon:LucideIcon)=><Button icon={icon} disabled={busy} onClick={fn}>{l}</Button>;
 const tabbed=(node:ReactNode)=><>{list.controls}<TabPanel idPrefix="access-status" tabKey={list.active} active>{node}</TabPanel></>;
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
 return <AccessFrame screen={screen} lang={lang} setLang={setLang} state={state} code={code} notice={notice} onRetry={()=>void refresh()} lead={t.lead[screen]}>
  {dialog}
  {screen==="M33-S01"&&<Panel title={t.accounts}>
   {tabbed(table(t.accounts,[["subject_id",t.subject],["organization",t.org],["roles",t.roles],["status",t.status],["expires_at",t.expires],["submitted_by",t.submittedBy],["verified_by",t.verifiedBy]],list.shown,"account_id",undefined,list.filtered))}</Panel>}
  {screen==="M33-S02"&&<>
   <Panel title={t.pending}>
    {table(t.pending,[["subject_id",t.subject],["organization",t.org],["status",t.status],["expires_at",t.expires],["submitted_by",t.submittedBy]],list.shown,"account_id",
     r=><>{btn(t.verify,()=>void decideNow({kind:"verify",id:s(r.account_id),person:personOf(r),approve:true}),Check)}
      {btn(t.reject,()=>void decideNow({kind:"verify",id:s(r.account_id),person:personOf(r),approve:false}),X)}</>)}</Panel>
   <Panel title={t.open}>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submitAccount();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.open} columns={2}>{subject}{field("org",t.org)}{field("evidence",t.evidence)}{field("contact",t.contact)}
      {field("employment",t.employment)}{field("expires",t.expiresAt,"datetime-local")}</FormSection>
     {checks(roleCatalog,t.rolesNone)}
     <FormError message={formError}/>
     <FormActions primary={t.submitAccount} icon={<Send aria-hidden="true"/>} busy={busy}/></form></Panel></>}
  {screen==="M33-S04"&&<>
   <Panel title={t.privileges}>
    {tabbed(table(t.privileges,[["subject_id",t.subject],["procedure_code",t.procedure],["credential_ref",t.credential],["valid_from",t.validFrom],["valid_until",t.validUntil],["status",t.status],["decision_note",t.note2]],list.shown,"privilege_id",
     r=>r.status==="PENDING"?<>{btn(t.approve,()=>void decideNow({kind:"priv",id:s(r.privilege_id),person:personOf(r),approve:true}),Check)}
      {btn(t.reject,()=>openDlg({kind:"priv",id:s(r.privilege_id),person:personOf(r),approve:false}),X)}</>:null,list.filtered))}
    {decision}</Panel>
   <Panel title={t.requestPriv}>
    {options.length===0?<StateMessage kind="unavailable" message={t.noProcedures}/>:
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submitPriv();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.requestPriv} columns={2}>{subject}
      <Field lang={lang} label={t.procedure} required><select value={f.proc||""} onChange={set("proc")}>
       <option value="">—</option>{options.map(o=><option key={o} value={o}>{stateWord(lang,o)}</option>)}</select></Field>
      {field("cred",t.credential)}{field("evidence",t.evidence)}{field("from",t.validFrom,"datetime-local")}{field("until",t.validUntil,"datetime-local")}</FormSection>
     <FormError message={dlg?null:formError}/>
     <FormActions primary={t.requestPriv} icon={<Send aria-hidden="true"/>} busy={busy}/></form>}</Panel></>}
  {screen==="M33-S06"&&<Panel title={t.sessions}>
   {rows.length===0?<StateMessage kind="empty" message={t.sessionsEmpty}/>:tabbed(<WorklistTable caption={t.sessions} rows={list.shown} rowKey={r=>s(r.session_ref)}
    state={list.shown.length===0?{kind:"empty",message:t.noMatch}:undefined} columns={[
     {key:"actor",label:t.actor,render:r=>who(r.actor_id)},
     {key:"authenticator",label:t.authenticator,render:r=>stateWord(lang,r.authenticator)},
     {key:"last",label:t.lastActivity,render:r=>cell("last_activity_at",r.last_activity_at)},
     {key:"expires",label:t.expires,render:r=>cell("expires_at",r.expires_at)},
     {key:"status",label:t.status,render:r=>r.revoked_at?<><Badge tone="urgent">{t.revoked}</Badge>{r.revoke_reason?" "+s(r.revoke_reason):""}</>:<Badge tone={r.active?"good":undefined}>{r.active?t.active:t.ended}</Badge>},
     {key:"actions",label:t.actions,render:r=>r.active&&!r.revoked_at?btn(t.revoke,()=>openDlg({kind:"session",id:s(r.session_ref),person:who(r.actor_id)}),Ban):null}
    ]}/>)}
   {decision}</Panel>}
  {screen==="M33-S07"&&<>
   <Panel title={t.bgQueue}>
    {tabbed(<WorklistTable caption={t.bgQueue} rows={list.shown} rowKey={r=>s(r.grant_id)} state={list.shown.length===0?{kind:"empty",message:list.filtered?t.noMatch:t.none}:undefined}
     rowTone={r=>r.overdue?"urgent":undefined} columns={[
      {key:"actor",label:t.actor,render:r=>who(r.actor_id)},
      {key:"perms",label:t.bgPerms,render:r=>cell("permissions",r.permissions)},
      {key:"reason",label:t.bgReason,render:r=>s(r.reason)},
      {key:"granted",label:t.when,render:r=>cell("granted_at",r.granted_at)},
      {key:"expires",label:t.expires,render:r=>cell("expires_at",r.expires_at)},
      {key:"deadline",label:t.deadline,render:r=>cell("review_deadline",r.review_deadline)},
      {key:"flag",label:t.status,render:r=><span className={styles.actions}>{Boolean(r.overdue)&&<Badge tone="urgent">{t.overdue}</Badge>}{Boolean(r.no_review_shift_configured)&&<Badge tone="warning">{t.noShift}</Badge>}{Boolean(r.currently_active)&&<Badge tone="info">{t.activeNow}</Badge>}</span>},
      {key:"review",label:t.reviewStatus,render:r=><StatusBadge lang={lang} code={r.review_status}/>},
      {key:"actions",label:t.actions,render:r=><div className={styles.actions}>
       {r.currently_active&&!r.revoked_at?btn(t.revokeBg,()=>void decideNow({kind:"bgrevoke",id:s(r.grant_id),person:who(r.actor_id)}),Ban):null}
       {r.review_status==="PENDING"&&!r.currently_active?<>{btn(t.accept,()=>openDlg({kind:"bgreview",id:s(r.grant_id),person:who(r.actor_id),approve:true}),Check)}
        {btn(t.escalate,()=>openDlg({kind:"bgreview",id:s(r.grant_id),person:who(r.actor_id),approve:false}),ShieldAlert)}</>:null}</div>}
     ]}/>)}
    {decision}</Panel>
   <Panel title={t.bgRequest}>
    {options.length===0?<StateMessage kind="unavailable" message={t.bgNoEligible}/>:
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submitBg();}}>
     <RequiredNote lang={lang}/>
     {checks(options,t.bgNoEligible)}
     <FormSection legend={t.bgRequest}>{field("reason",t.bgReason)}{field("res",t.bgResource,"text",false)}
      <CheckField lang={lang} label={t.bgAck} required checked={ack} onChange={setAck}/></FormSection>
     <FormError message={dlg?null:formError}/>
     <FormActions primary={t.bgActivate} primaryClassName="button-danger" icon={<ShieldAlert aria-hidden="true"/>} busy={busy} disabled={!ack}/></form>}</Panel>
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
