"use client";
import {Ban,Check,ClipboardCheck,KeyRound,LogIn,MonitorSmartphone,RefreshCw,Send,ShieldAlert,Stethoscope,UserCheck,UserPlus,Users,X,type LucideIcon} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {call,uuid,SCREENS} from "../../lib/m33/client";
import {stateWord} from "../reliability/state-words";
import {showTime} from "../../lib/facility-profile";
import {CheckField,FacilityDateTimeInput,Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit";
import actions from "../shared-pickers/actions.module.css";
import {StaffField} from "./StaffField";
import styles from "../../app/workforce/access-admin/access-admin.module.css";
import v from "./v24.module.css";

export type ScreensId="M33-S01"|"M33-S02"|"M33-S04"|"M33-S06"|"M33-S07";
type Locale="en"|"fr";
type State="loading"|"ready"|"signin"|"forbidden"|"error";
type Row=Record<string,unknown>;
export const M33_NAV:{id:string;en:string;fr:string}[]=[
 {id:"M33-S01",en:"Workforce accounts",fr:"Comptes du personnel"},
 {id:"M33-S02",en:"Onboarding and verification",fr:"Intégration et vérification"},
 {id:"M33-S03",en:"Role and permission requests",fr:"Demandes de rôles et permissions"},
 {id:"M33-S04",en:"Clinical privilege review",fr:"Revue des privilèges cliniques"},
 {id:"M33-S05",en:"Access reviews and revocation",fr:"Revues d'accès et révocation"},
 {id:"M33-S06",en:"Sessions and authentication",fr:"Sessions et authentification"},
 {id:"M33-S07",en:"Emergency access (break-glass)",fr:"Accès d'urgence (bris de glace)"}];
const NAV_ICONS:Record<string,LucideIcon>={"M33-S01":Users,"M33-S02":UserCheck,"M33-S03":KeyRound,"M33-S04":Stethoscope,"M33-S05":ClipboardCheck,"M33-S06":MonitorSmartphone,"M33-S07":ShieldAlert};
export function NavIcon({id}:{id:string}){const Icon=NAV_ICONS[id];return <Icon aria-hidden="true" className={"icon-md "+v.ico}/>;}
const T={
 en:{title:"Workforce access administration",language:"Language",refresh:"Refresh",loading:"Loading…",
  signIn:"Sign in with hospital identity",forbidden:"You are not authorized for this action or scope.",
  failed:"The administration service is unavailable or returned an error.",none:"No records.",
  note:"Identity and facility scope come from your verified session. Authority and maker-checker rules are enforced by the database. Evidence, contact and employment values are opaque references, never documents.",
  ok:"Action accepted.",error:"Rejected: ",invalid:"Check the highlighted values: IDs, codes, dates and required text.",
  confirm:"Confirm",cancel:"Cancel",status:"Status",expires:"Expires",
  open:"Open workforce account",subject:"Staff member",org:"Organization",evidence:"Identity evidence reference",
  contact:"Contact reference",employment:"Employment reference",roles:"Roles",rolesNone:"No role catalog configured: accounts can only be created without roles.",
  expiresAt:"Account expiry",submitAccount:"Submit for verification",verify:"Activate verified account",reject:"Reject",
  confirmVerify:"Confirm verification. You must not be the submitter or the subject.",confirmReject:"Confirm rejection.",
  accounts:"Workforce accounts",pending:"Awaiting independent verification",submittedBy:"Submitted by",verifiedBy:"Verified by",
  procedure:"Procedure",noProcedures:"No procedure catalog configured: privilege requests cannot be created until the hospital configures procedures.",
  credential:"Credential reference",validFrom:"Valid from",validUntil:"Valid until",requestPriv:"Request privilege review",
  approve:"Approve scoped privilege",privileges:"Clinical privileges",note2:"Decision note (required to reject)",
  confirmApprove:"Confirm approval. You must not be the requester or the subject.",
  sessions:"Sessions",actor:"Staff member",authenticator:"Authenticator",lastActivity:"Last activity",revoke:"Revoke session",
  revokeTitle:"Revoke this session now",reason:"Reason (5-500 characters)",confirmRevoke:"Revoke now",revoked:"Revoked",active:"Active",
  sessionsEmpty:"No sessions are registered. Sessions appear here once the sign-in service records them; the list of sign-in devices is not available here.",
  bgQueue:"Emergency access review queue",bgRequest:"Request emergency access (named account, 30 minutes)",
  bgPerms:"Permissions (eligible only)",bgReason:"Reason (mandatory, 10+ characters)",bgResource:"Patient or resource reference (optional, opaque)",
  bgAck:"I acknowledge this access is time-boxed, audited, and will be reviewed by the next staffed shift.",
  bgNoEligible:"No eligible emergency permissions are configured; activation is unavailable.",
  bgActivate:"Activate policy-approved access",accept:"Record review: accepted",escalate:"Record review: escalate",
  reviewNote:"Review note (required to escalate)",overdue:"OVERDUE",noShift:"No staffed review shift configured",deadline:"Review deadline",
  activeNow:"Active now",revokeBg:"End access now",confirmBgRevoke:"End this emergency access immediately?",reviewStatus:"Review",
  audit:"Audit trail (hash-chained)",seq:"Seq",kind:"Event",when:"When",entry:"Entry hash",
  bgAudit:"Emergency access audit (read-only, hash-verified)",bgAuditNote:"Verified in the database over the whole cell chain. Staff identifiers are shortened; reasons and patient references are never shown here.",
  bgAuditLoading:"Verifying audit chain…",bgAuditForbidden:"Reviewer authority is required to read the emergency access audit.",
  bgAuditError:"The audit could not be read or verified. Treat it as unverified.",bgAuditEmpty:"No emergency access events recorded.",
  chainOk:"Chain verified",chainBroken:"CHAIN BROKEN from sequence ",chainLen:"entries in chain",
  by:"Recorded by",grantRef:"Grant",linkOk:"Link",hashOk:"Hash",pass:"OK",fail:"FAIL",staff:"Staff member",ref:"Reference",hashRef:"Record check"},
 fr:{title:"Administration des accès du personnel",language:"Langue",refresh:"Actualiser",loading:"Chargement…",
  signIn:"Connexion avec l'identité hospitalière",forbidden:"Vous n'êtes pas autorisé pour cette action ou ce périmètre.",
  failed:"Le service d'administration est indisponible ou a renvoyé une erreur.",none:"Aucun enregistrement.",
  note:"L'identité et l'établissement proviennent de votre session vérifiée. Les autorisations et la séparation des tâches sont appliquées par la base de données. Les preuves, contacts et références d'emploi sont des références opaques, jamais des documents.",
  ok:"Action acceptée.",error:"Rejeté : ",invalid:"Vérifiez les valeurs : ID, codes, dates et textes obligatoires.",
  confirm:"Confirmer",cancel:"Annuler",status:"Statut",expires:"Expire",
  open:"Ouvrir un compte du personnel",subject:"Membre du personnel",org:"Organisation",evidence:"Référence de preuve d'identité",
  contact:"Référence de contact",employment:"Référence d'emploi",roles:"Rôles",rolesNone:"Aucun catalogue de rôles configuré : les comptes ne peuvent être créés que sans rôle.",
  expiresAt:"Expiration du compte",submitAccount:"Soumettre pour vérification",verify:"Activer le compte vérifié",reject:"Rejeter",
  confirmVerify:"Confirmer la vérification. Vous ne pouvez être ni le soumetteur ni le titulaire.",confirmReject:"Confirmer le rejet.",
  accounts:"Comptes du personnel",pending:"En attente de vérification indépendante",submittedBy:"Soumis par",verifiedBy:"Vérifié par",
  procedure:"Procédure",noProcedures:"Aucun catalogue de procédures configuré : aucune demande de privilège possible tant que l'établissement ne les configure pas.",
  credential:"Référence de qualification",validFrom:"Valide à partir du",validUntil:"Valide jusqu'au",requestPriv:"Demander la revue d'un privilège",
  approve:"Approuver le privilège délimité",privileges:"Privilèges cliniques",note2:"Note de décision (obligatoire pour rejeter)",
  confirmApprove:"Confirmer l'approbation. Vous ne pouvez être ni le demandeur ni le titulaire.",
  sessions:"Sessions",actor:"Membre du personnel",authenticator:"Authentificateur",lastActivity:"Dernière activité",revoke:"Révoquer la session",
  revokeTitle:"Révoquer cette session maintenant",reason:"Motif (5 à 500 caractères)",confirmRevoke:"Révoquer maintenant",revoked:"Révoquée",active:"Active",
  sessionsEmpty:"Aucune session enregistrée. Les sessions apparaissent ici dès que le service de connexion les enregistre ; la liste des moyens de connexion n'est pas disponible ici.",
  bgQueue:"File de revue des accès d'urgence",bgRequest:"Demander un accès d'urgence (compte nominatif, 30 minutes)",
  bgPerms:"Permissions (éligibles uniquement)",bgReason:"Motif (obligatoire, 10 caractères minimum)",bgResource:"Référence patient ou ressource (facultatif, opaque)",
  bgAck:"Je reconnais que cet accès est limité dans le temps, journalisé et sera revu par le prochain quart de travail pourvu.",
  bgNoEligible:"Aucune permission d'urgence éligible n'est configurée ; l'activation est indisponible.",
  bgActivate:"Activer l'accès approuvé par la politique",accept:"Enregistrer la revue : acceptée",escalate:"Enregistrer la revue : escalade",
  reviewNote:"Note de revue (obligatoire pour escalader)",overdue:"EN RETARD",noShift:"Aucun quart de revue pourvu configuré",deadline:"Échéance de revue",
  activeNow:"Actif",revokeBg:"Terminer l'accès maintenant",confirmBgRevoke:"Terminer immédiatement cet accès d'urgence ?",reviewStatus:"Revue",
  audit:"Piste d'audit (chaînée par empreintes)",seq:"N°",kind:"Événement",when:"Date",entry:"Empreinte",
  bgAudit:"Audit des accès d'urgence (lecture seule, vérifié)",bgAuditNote:"Vérifié par la base de données sur toute la chaîne de la cellule. Les identifiants sont abrégés ; les motifs et références patient ne sont jamais affichés ici.",
  bgAuditLoading:"Vérification de la chaîne d'audit…",bgAuditForbidden:"L'autorité de relecture est requise pour lire l'audit des accès d'urgence.",
  bgAuditError:"L'audit n'a pas pu être lu ni vérifié. Considérez-le comme non vérifié.",bgAuditEmpty:"Aucun événement d'accès d'urgence enregistré.",
  chainOk:"Chaîne vérifiée",chainBroken:"CHAÎNE ROMPUE à partir du n° ",chainLen:"entrées dans la chaîne",
  by:"Enregistré par",grantRef:"Accès",linkOk:"Lien",hashOk:"Empreinte",pass:"OK",fail:"ÉCHEC",staff:"Membre du personnel",ref:"Référence",hashRef:"Contrôle"}
} as const;
const ERR_FR:Record<string,string>={authority_denied:"autorisation refusée",maker_checker_violation:"séparation des tâches",
 self_onboard_forbidden:"auto-intégration interdite",self_review_forbidden:"auto-revue interdite",unknown_role:"rôle inconnu",
 unknown_procedure:"procédure inconnue",invalid_transition:"transition invalide",scope_denied:"périmètre refusé",
 permission_not_eligible:"permission non éligible",active_grant_exists:"un accès actif existe déjà",grant_still_active:"accès encore actif",
 reason_required:"motif obligatoire",note_required:"note obligatoire",account_not_active:"compte non actif",not_found:"introuvable"};
const s=(v:unknown)=>v==null?"":String(v);
// Display only: people appear as "Staff member" with a short reference; record hashes as a short check reference.
const PERSON_KEYS=new Set(["subject_id","submitted_by","verified_by","actor_id","actor_ref","by_ref"]);
const HASH_KEYS=new Set(["entry_hash","prev_hash"]);
const TIME_KEYS=new Set(["expires_at","valid_from","valid_until","last_activity_at","granted_at","review_deadline","occurred_at"]);
const STATE_KEYS=new Set(["status","review_status","kind"]);
const iso=(v:string)=>new Date(v).toISOString();
const codes=(v:string)=>v.split(",").map(x=>x.trim()).filter(Boolean);

export function ScreensWorkbench({screen}:{screen:ScreensId}){
 const [lang,setLang]=useShellLanguage();
 const t=T[lang];
 const [state,setState]=useState<State>("loading");
 const [notice,setNotice]=useState("");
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
 const [dlg,setDlg]=useState<{kind:string;id:string;approve?:boolean}|null>(null);
 const [text,setText]=useState("");
 const set=(k:string)=>(e:{target:{value:string}})=>setF({...f,[k]:e.target.value});
 const explain=(code:string)=>t.error+(lang==="fr"?ERR_FR[code]??code:code).replaceAll("_"," ");
 const path:Record<ScreensId,string>={"M33-S01":"accounts","M33-S02":"accounts","M33-S04":"privileges","M33-S06":"sessions","M33-S07":"break-glass"};
 const refresh=useCallback(async()=>{
  setState("loading");
  const reqs=[call<{items:Row[]}>("GET",path[screen],{base:SCREENS}),
   call<{items:Row[]}>("GET","audit",{base:SCREENS})];
  if(screen==="M33-S02")reqs.push(call<{items:string[]}>("GET","roles",{base:SCREENS}) as never);
  if(screen==="M33-S04")reqs.push(call<{items:string[]}>("GET","procedures",{base:SCREENS}) as never);
  if(screen==="M33-S07")reqs.push(call<{items:string[]}>("GET","break-glass-eligible",{base:SCREENS}) as never);
  if(screen==="M33-S07"){
   setBga(b=>({...b,state:"loading"}));
   void call<{chainOk:boolean;firstBadSeq:string|null;chainLength:string;entries:Row[]}>("GET","break-glass-audit",{base:SCREENS}).then(r=>{
    if(r.ok)setBga({state:"ready",chainOk:r.data.chainOk,firstBad:s(r.data.firstBadSeq),len:s(r.data.chainLength),entries:r.data.entries});
    else setBga({state:r.status===403?"forbidden":"error",chainOk:false,firstBad:"",len:"0",entries:[]});
   });
  }
  const res=await Promise.all(reqs);
  const bad=res.find(r=>!r.ok);
  if(bad&&!bad.ok){setState(bad.status===401?"signin":bad.status===403?"forbidden":"error");setNotice(bad.code);return;}
  const ok=(i:number)=>{const r=res[i];return r&&r.ok?(r.data as {items:never[]}).items:[];};
  setRows(ok(0) as Row[]);setAudit(ok(1) as Row[]);
  if(screen==="M33-S02")setRoleCatalog(ok(2) as unknown as string[]);
  if(screen==="M33-S04"||screen==="M33-S07")setOptions(ok(2) as unknown as string[]);
  setState("ready");
 },[screen]); // eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{void refresh();},[refresh]);

 const post=async(p:string,body:unknown,after?:()=>void)=>{
  setBusy(true);setNotice("");
  try{
   const r=await call("POST",p,{body,base:SCREENS});
   if(!r.ok){setNotice(explain(r.code));return false;}
   setNotice(t.ok);after?.();await refresh();return true;
  }finally{setBusy(false);}
 };
 const submitAccount=async()=>{
  if(!uuid.test(f.subject||"")||!f.org?.trim()||!f.evidence?.trim()||!f.contact?.trim()||!f.employment?.trim()||!f.expires){setNotice(t.invalid);return;}
  await post("accounts",{subjectId:f.subject,organization:f.org,evidenceRef:f.evidence,contactRef:f.contact,employmentRef:f.employment,
   roles:picked,expiresAt:iso(f.expires)},()=>{setF({});setPicked([]);});
 };
 const submitPriv=async()=>{
  if(!uuid.test(f.subject||"")||!f.proc||!f.cred?.trim()||!f.evidence?.trim()||!f.from||!f.until||Date.parse(f.until)<=Date.parse(f.from)){setNotice(t.invalid);return;}
  await post("privileges",{subjectId:f.subject,procedureCode:f.proc,credentialRef:f.cred,evidenceRef:f.evidence,
   validFrom:iso(f.from),validUntil:iso(f.until)},()=>setF({}));
 };
 const submitBg=async()=>{
  if(picked.length===0||(f.reason||"").trim().length<10||!ack){setNotice(t.invalid);return;}
  await post("break-glass",{permissions:picked,reason:f.reason,resourceRef:f.res||undefined,acknowledged:true},()=>{setF({});setPicked([]);setAck(false);});
 };
 const runDlg=async()=>{
  if(!dlg)return;
  let ok=false;
  if(dlg.kind==="verify")ok=await post("accounts/"+dlg.id+"/verify",{decision:dlg.approve?"approve":"reject"});
  else if(dlg.kind==="priv"){
   if(!dlg.approve&&!text.trim()){setNotice(t.invalid);return;}
   ok=await post("privileges/"+dlg.id+"/decision",dlg.approve&&!text.trim()?{decision:"approve"}:{decision:dlg.approve?"approve":"reject",note:text.trim()});
  }else if(dlg.kind==="session"){
   if(text.trim().length<5){setNotice(t.invalid);return;}
   ok=await post("sessions/"+dlg.id+"/revoke",{reason:text.trim()});
  }else if(dlg.kind==="bgreview"){
   if(!dlg.approve&&!text.trim()){setNotice(t.invalid);return;}
   ok=await post("break-glass/"+dlg.id+"/review",text.trim()?{decision:dlg.approve?"ACCEPTED":"ESCALATED",note:text.trim()}:{decision:"ACCEPTED"});
  }else if(dlg.kind==="bgrevoke")ok=await post("break-glass/"+dlg.id+"/revoke",{});
  if(ok){setDlg(null);setText("");}
 };
 const label=M33_NAV.find(x=>x.id===screen)!;
 const toggle=(code:string)=>setPicked(p=>p.includes(code)?p.filter(x=>x!==code):[...p,code]);
 const field=(k:string,l:string,type="text",required=true,wide=false)=><Field lang={lang} label={l} required={required} wide={wide}>
  {type==="datetime-local"?<FacilityDateTimeInput lang={lang} required={required} value={f[k]||""} onChange={val=>setF(prev=>({...prev,[k]:val}))}/>:<input type={type} value={f[k]||""} onChange={set(k)} autoComplete="off" spellCheck={false}/>}</Field>;
 const checks=(list:string[],empty:string)=>list.length===0?<p role="note">{empty}</p>:
  <FormSection legend={screen==="M33-S07"?t.bgPerms:t.roles} columns={2}>
   {list.map(c=><CheckField key={c} lang={lang} label={c} checked={picked.includes(c)} onChange={()=>toggle(c)}/>)}</FormSection>;
 const subject=<StaffField lang={lang} label={t.subject} value={f.subject||""} onChange={value=>setF(old=>({...old,subject:value}))}/>;
 const dialog=dlg&&<div role="alertdialog" aria-labelledby="dlg" className={styles.confirm}>
  <p id="dlg">{dlg.kind==="verify"?(dlg.approve?t.confirmVerify:t.confirmReject):dlg.kind==="priv"?(dlg.approve?t.confirmApprove:t.confirmReject):
   dlg.kind==="session"?t.revokeTitle:dlg.kind==="bgrevoke"?t.confirmBgRevoke:(dlg.approve?t.accept:t.escalate)}</p>
  {(dlg.kind==="session"||(dlg.kind==="priv"&&!dlg.approve)||dlg.kind==="bgreview")&&
   <label className={styles.field}>{dlg.kind==="session"?t.reason:dlg.kind==="bgreview"?t.reviewNote:t.note2}
    <input value={text} maxLength={dlg.kind==="session"?500:1000} onChange={e=>setText(e.target.value)} autoFocus/></label>}
  <div className={v.actions}><button type="button" className={dlg.kind==="session"||dlg.kind==="bgrevoke"||(dlg.kind!=="bgreview"&&!dlg.approve)?v.danger:v.primary} autoFocus={dlg.kind!=="session"&&dlg.kind!=="bgreview"&&!(dlg.kind==="priv"&&!dlg.approve)} disabled={busy} onClick={()=>void runDlg()}><Check aria-hidden="true"/>{t.confirm}</button>
  <button type="button" className={v.secondary} onClick={()=>{setDlg(null);setText("");}}><X aria-hidden="true"/>{t.cancel}</button></div></div>;
 const table=(cols:[string,string][],data:Row[],act?:(r:Row)=>React.ReactNode,key="id")=>data.length===0?<p>{t.none}</p>:
  <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{cols.map(([k,l])=><th key={k} scope="col">{l}</th>)}{act&&<th scope="col"></th>}</tr></thead>
   <tbody>{data.map(r=><tr key={s(r[key])}>{cols.map(([k])=><td key={k}>{cell(k,r[k])}</td>)}{act&&<td><div className={v.actions}>{act(r)}</div></td>}</tr>)}</tbody></table></div>;
 const cell=(k:string,x:unknown)=>Array.isArray(x)?(x as string[]).join(", "):
  TIME_KEYS.has(k)&&s(x)?showTime(s(x)):
  STATE_KEYS.has(k)&&/^[A-Z][A-Z_]+$/.test(s(x))?stateWord(lang,x):
  PERSON_KEYS.has(k)&&s(x)?<><span className={v.who}>{t.staff}</span><small className={v.ref}>{t.ref} {s(x).slice(0,8)}</small></>:
  HASH_KEYS.has(k)&&s(x)?<small className={v.ref}>{t.hashRef} {s(x).slice(0,8)}</small>:s(x);
 const btn=(l:string,fn:()=>void,Icon:LucideIcon,primary=false)=><button type="button" className={primary?v.primary:v.secondary} disabled={busy} onClick={fn}><Icon aria-hidden="true"/>{l}</button>;
 return <section className={styles.root}>
  <header className={styles.head}>
   <div><h1 data-module-id="M33" data-screen-id={screen} data-shared-screen-id={screen==="M33-S07"?"G-S09":undefined}>{t.title}: {label[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}
    <select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>
  </header>
  <p className={styles.notice}>{t.note}</p>
  <nav className={styles.nav} aria-label={lang==="fr"?"Tâches de gestion des accès":"Access management tasks"}>
   {M33_NAV.map(n=><Link data-screen-id={n.id} key={n.id} href={screenPath(n.id)} aria-current={n.id===screen?"page":undefined}><NavIcon id={n.id}/>{n[lang]}</Link>)}
  </nav>
  <div role="status" aria-live="polite" className={styles.status}>{/^(m33_not_configured|grant_admin_not_configured|identity_not_configured)$/.test(notice)?"":notice}</div>
  {state==="loading"&&<p>{t.loading}</p>}
  {state==="signin"&&<p><a href={screenPath("G-S01")}><LogIn aria-hidden="true" className={"icon-md "+v.ico}/>{t.signIn}</a></p>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&(/^(m33_not_configured|grant_admin_not_configured|identity_not_configured)$/.test(notice)?<div role="alert"><RefusalState kind="setup"/><button type="button" className={v.secondary} onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>:<p role="alert">{t.failed} <button type="button" className={v.secondary} onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></p>)}
  {state==="ready"&&<>
   {screen==="M33-S01"&&<section className={styles.panel} aria-labelledby="h1"><h2 id="h1">{t.accounts}</h2>
    <Link href={screenPath("M33-S02")}><UserPlus aria-hidden="true" className={"icon-md "+v.ico}/>{t.open}</Link>
    {table([["subject_id",t.subject],["organization",t.org],["roles",t.roles],["status",t.status],["expires_at",t.expires],["submitted_by",t.submittedBy],["verified_by",t.verifiedBy]],rows,undefined,"account_id")}</section>}
   {screen==="M33-S02"&&<>
    <section className={styles.panel} aria-labelledby="h2"><h2 id="h2">{t.open}</h2>
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submitAccount();}}>
      <RequiredNote lang={lang}/>
      <FormSection legend={t.open} columns={2}>{field("subject",t.subject)}{field("org",t.org)}{field("evidence",t.evidence)}{field("contact",t.contact)}
       {field("employment",t.employment)}{field("expires",t.expiresAt,"datetime-local")}</FormSection>
      {checks(roleCatalog,t.rolesNone)}
      <FormActions primary={t.submitAccount} primaryClassName={v.primary} icon={<Send aria-hidden="true"/>} busy={busy}/></form></section>
    <section className={styles.panel} aria-labelledby="h2b"><h2 id="h2b">{t.pending}</h2>
     {table([["subject_id",t.subject],["organization",t.org],["status",t.status],["expires_at",t.expires],["submitted_by",t.submittedBy]],rows,
      r=>r.status==="PENDING_VERIFICATION"?<>{btn(t.verify,()=>setDlg({kind:"verify",id:s(r.account_id),approve:true}),Check,true)}
       {btn(t.reject,()=>setDlg({kind:"verify",id:s(r.account_id),approve:false}),X)}</>:null,"account_id")}
     {dialog}</section></>}
   {screen==="M33-S04"&&<>
    <section className={styles.panel} aria-labelledby="h4"><h2 id="h4">{t.requestPriv}</h2>
     {options.length===0?<p role="note">{t.noProcedures}</p>:
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submitPriv();}}>
      <RequiredNote lang={lang}/>
      <FormSection legend={t.requestPriv} columns={2}>{subject}
       <Field lang={lang} label={t.procedure} required><select value={f.proc||""} onChange={set("proc")}>
        <option value=""></option>{options.map(o=><option key={o} value={o}>{o}</option>)}</select></Field>
       {field("cred",t.credential)}{field("evidence",t.evidence)}{field("from",t.validFrom,"datetime-local")}{field("until",t.validUntil,"datetime-local")}</FormSection>
      <FormActions primary={t.requestPriv} primaryClassName={v.primary} icon={<Send aria-hidden="true"/>} busy={busy}/></form>}</section>
    <section className={styles.panel} aria-labelledby="h4b"><h2 id="h4b">{t.privileges}</h2>
     {table([["subject_id",t.subject],["procedure_code",t.procedure],["credential_ref",t.credential],["valid_from",t.validFrom],["valid_until",t.validUntil],["status",t.status],["decision_note",t.note2]],rows,
      r=>r.status==="PENDING"?<>{btn(t.approve,()=>setDlg({kind:"priv",id:s(r.privilege_id),approve:true}),Check,true)}
       {btn(t.reject,()=>setDlg({kind:"priv",id:s(r.privilege_id),approve:false}),X)}</>:null,"privilege_id")}
     {dialog}</section></>}
   {screen==="M33-S06"&&<section className={styles.panel} aria-labelledby="h6"><h2 id="h6">{t.sessions}</h2>
    {rows.length===0&&<p role="note">{t.sessionsEmpty}</p>}
    {rows.length>0&&table([["actor_id",t.actor],["authenticator",t.authenticator],["last_activity_at",t.lastActivity],["expires_at",t.expires],["status",t.status]],
     rows.map(r=>({...r,status:r.revoked_at?t.revoked+(r.revoke_reason?": "+s(r.revoke_reason):""):r.active?t.active:"—"})),
     r=>r.active&&!r.revoked_at?btn(t.revoke,()=>{setDlg({kind:"session",id:s(r.session_ref)});setText("");},Ban):null,"session_ref")}
    {dialog}</section>}
   {screen==="M33-S07"&&<>
    <section className={styles.panel} aria-labelledby="h7a"><h2 id="h7a">{t.bgRequest}</h2>
     {options.length===0?<p role="note">{t.bgNoEligible}</p>:
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submitBg();}}>
      <RequiredNote lang={lang}/>
      {checks(options,t.bgNoEligible)}
      <FormSection legend={t.bgRequest}>{field("reason",t.bgReason)}{field("res",t.bgResource,"text",false)}
       <CheckField lang={lang} label={t.bgAck} required checked={ack} onChange={setAck}/></FormSection>
      <FormActions primary={t.bgActivate} primaryClassName={v.danger} icon={<ShieldAlert aria-hidden="true"/>} busy={busy} disabled={!ack}/></form>}</section>
    <section className={styles.panel} aria-labelledby="h7b"><h2 id="h7b">{t.bgQueue}</h2>
     {table([["actor_id",t.actor],["permissions",t.bgPerms],["reason",t.bgReason],["granted_at",t.when],["expires_at",t.expires],
      ["review_deadline",t.deadline],["flag",t.status],["review_status",t.reviewStatus]],
      rows.map(r=>({...r,flag:[r.overdue?t.overdue:"",r.no_review_shift_configured?t.noShift:"",r.currently_active?t.activeNow:""].filter(Boolean).join(" · ")})),
      r=><>{r.currently_active&&!r.revoked_at?<>{btn(t.revokeBg,()=>setDlg({kind:"bgrevoke",id:s(r.grant_id)}),Ban)}</>:null}
       {r.review_status==="PENDING"&&!r.currently_active?<>{btn(t.accept,()=>{setDlg({kind:"bgreview",id:s(r.grant_id),approve:true});setText("");},Check,true)}
        {btn(t.escalate,()=>{setDlg({kind:"bgreview",id:s(r.grant_id),approve:false});setText("");},ShieldAlert)}</>:null}</>,"grant_id")}
     {dialog}</section></>}
   {screen==="M33-S07"&&<section className={styles.panel} aria-labelledby="bga"><h2 id="bga">{t.bgAudit}</h2>
    <p role="note">{t.bgAuditNote}</p>
    {bga.state==="loading"&&<p role="status">{t.bgAuditLoading}</p>}
    {bga.state==="forbidden"&&<p role="alert">{t.bgAuditForbidden}</p>}
    {bga.state==="error"&&<p role="alert">{t.bgAuditError}</p>}
    {bga.state==="ready"&&<>
     <p role={bga.chainOk?"status":"alert"}>{bga.chainOk?t.chainOk:t.chainBroken+bga.firstBad} — {bga.len} {t.chainLen}</p>
     {bga.entries.length===0?<p role="note">{t.bgAuditEmpty}</p>:
      table([["seq",t.seq],["kind",t.kind],["grant_id",t.grantRef],["actor_ref",t.actor],["by_ref",t.by],["occurred_at",t.when],
       ["entry_hash",t.entry],["link",t.linkOk],["hash",t.hashOk]],
       bga.entries.map(a=>({...a,grant_id:s(a.grant_id).slice(0,8),entry_hash:s(a.entry_hash),
        link:a.link_ok?t.pass:t.fail,hash:a.hash_ok?t.pass:t.fail})),undefined,"seq")}</>}</section>}
   {screen!=="M33-S07"&&<section className={styles.panel} aria-labelledby="au"><h2 id="au">{t.audit}</h2>
    {table([["seq",t.seq],["kind",t.kind],["actor_id",t.actor],["occurred_at",t.when],["entry_hash",t.entry]],
     audit,undefined,"seq")}</section>}
  </>}
 </section>;
}
