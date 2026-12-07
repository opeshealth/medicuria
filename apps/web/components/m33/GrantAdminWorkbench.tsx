"use client";
import {Ban,Check,Download,LogIn,Pencil,Plus,RefreshCw,Save,Send,X} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {call,uuid,type RequestRow,type GrantRow,type AuditRow,type ProfileRow} from "../../lib/m33/client";
import {stateWord} from "../reliability/state-words";
import {UnreadList} from "../app-shell/ListRead";
import {CheckField,FacilityDateTimeInput,Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit";
import actions from "../shared-pickers/actions.module.css";
import {StaffField} from "./StaffField";
import {showTime} from "../../lib/facility-profile";
import {M33_NAV,NavIcon} from "./ScreensWorkbench";
import styles from "../../app/workforce/access-admin/access-admin.module.css";
import v from "./v24.module.css";

export type Screen="M33-S03"|"M33-S05";
type Locale="en"|"fr";
type State="loading"|"ready"|"signin"|"forbidden"|"error";
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M33-S03",en:"Role and permission requests",fr:"Demandes de rôles et permissions"},
 {id:"M33-S05",en:"Access reviews, revocation and audit",fr:"Revues d'accès, révocation et audit"}
];
const T={
 en:{title:"Workforce access administration",language:"Language",refresh:"Refresh",loading:"Loading…",
  signIn:"Sign in with hospital identity",forbidden:"You are not authorized for this action or scope.",
  failed:"The administration service is unavailable or returned an error.",none:"No records.",
  requests:"Permission requests",newRequest:"New permission request",actor:"Staff member",
  perms:"Permissions (comma separated codes)",profile:"Hospital role profile",noProfile:"No profile (enter permissions)",
  manage:"Role profiles of this facility",install:"Add the standard profiles",editProfile:"Edit",newProfile:"New profile",saveProfile:"Save profile",code:"Code (capital letters, digits, _)",
  nameEn:"English name",nameFr:"French name",category:"Category",services:"Services (comma separated)",inUse:"In use",off:"Switched off",version:"Version",
  manageNote:"Only an administrator with approval authority can change a profile. A change applies to new requests; access already granted stays as approved.",
  profileNote:"A profile fills in the permissions of a standard hospital role. It grants nothing until another administrator approves. Administrator profiles carry no clinical access.",
  audiences:"Services the person signs in to: ",categories:{CLINICAL:"Clinical",OPERATIONS:"Operations",ADMINISTRATION:"Administration"},from:"Shift start",until:"Shift end",valid:"Valid until",
  submit:"Submit request",status:"Status",requestedBy:"Requested by",approve:"Approve",reject:"Reject",
  confirmApprove:"Confirm approval. You must not be the requester or the grantee.",
  confirmReject:"Confirm rejection.",confirm:"Confirm",cancel:"Cancel",
  grants:"Current grants",revoke:"Revoke",revokeTitle:"Revoke access immediately",reason:"Reason (5-500 characters)",
  confirmRevoke:"Revoke now",revoked:"Revoked",active:"Active",audit:"Audit trail (hash-chained)",
  seq:"Seq",kind:"Event",entry:"Entry hash",prev:"Previous hash",when:"When",ok:"Action accepted.",
  invalid:"Check IDs, permission codes and that the dates are ordered.",error:"Rejected: ",
  note:"Identity and facility scope come from your verified session. Authority is enforced by the database.",staff:"Staff member",ref:"Reference",hashRef:"Record check"},
 fr:{title:"Administration des accès du personnel",language:"Langue",refresh:"Actualiser",loading:"Chargement…",
  signIn:"Connexion avec l'identité hospitalière",forbidden:"Vous n'êtes pas autorisé pour cette action ou ce périmètre.",
  failed:"Le service d'administration est indisponible ou a renvoyé une erreur.",none:"Aucun enregistrement.",
  requests:"Demandes de permissions",newRequest:"Nouvelle demande de permissions",actor:"Membre du personnel",
  perms:"Permissions (codes séparés par des virgules)",profile:"Profil de rôle hospitalier",noProfile:"Aucun profil (saisir les permissions)",
  manage:"Profils de rôle de cet établissement",install:"Ajouter les profils standard",editProfile:"Modifier",newProfile:"Nouveau profil",saveProfile:"Enregistrer le profil",code:"Code (majuscules, chiffres, _)",
  nameEn:"Nom anglais",nameFr:"Nom français",category:"Catégorie",services:"Services (séparés par des virgules)",inUse:"Utilisé",off:"Désactivé",version:"Version",
  manageNote:"Seul un administrateur habilité à approuver peut modifier un profil. Une modification s'applique aux nouvelles demandes ; les accès déjà accordés restent tels qu'approuvés.",
  profileNote:"Un profil remplit les permissions d'un rôle hospitalier standard. Il n'accorde rien avant l'approbation d'un autre administrateur. Les profils d'administration ne donnent aucun accès clinique.",
  audiences:"Services auxquels la personne se connecte : ",categories:{CLINICAL:"Clinique",OPERATIONS:"Opérations",ADMINISTRATION:"Administration"},from:"Début de quart",until:"Fin de quart",valid:"Valide jusqu'au",
  submit:"Soumettre la demande",status:"Statut",requestedBy:"Demandé par",approve:"Approuver",reject:"Rejeter",
  confirmApprove:"Confirmer l'approbation. Vous ne pouvez être ni le demandeur ni le bénéficiaire.",
  confirmReject:"Confirmer le rejet.",confirm:"Confirmer",cancel:"Annuler",
  grants:"Droits actuels",revoke:"Révoquer",revokeTitle:"Révoquer l'accès immédiatement",reason:"Motif (5 à 500 caractères)",
  confirmRevoke:"Révoquer maintenant",revoked:"Révoqué",active:"Actif",audit:"Piste d'audit (chaînée par empreintes)",
  seq:"N°",kind:"Événement",entry:"Empreinte",prev:"Empreinte précédente",when:"Date",ok:"Action acceptée.",
  invalid:"Vérifiez les identifiants, les codes de permission et l'ordre des dates.",error:"Rejeté : ",
  note:"L'identité et l'établissement proviennent de votre session vérifiée. Les autorisations sont appliquées par la base de données.",staff:"Membre du personnel",ref:"Référence",hashRef:"Contrôle"}
} as const;
const ERR_FR:Record<string,string>={authority_denied:"autorisation refusée",maker_checker_violation:"séparation des tâches",
 self_grant_forbidden:"auto-attribution interdite",unknown_permission:"permission inconnue",invalid_transition:"transition invalide",
 request_expired:"demande expirée",stale_version:"le profil a changé entre-temps, actualisez",administration_no_clinical:"un profil d'administration ne peut pas contenir d'accès clinique",invalid_request:"données non valides",scope_denied:"périmètre refusé"};
// Display only: a person is shown as "Staff member" with a short reference, never the full identifier.
function Who({id,t}:{id:string;t:{staff:string;ref:string}}){
 return <><span className={v.who}>{t.staff}</span><small className={v.ref}>{t.ref} {id.slice(0,8)}</small></>;
}
export function GrantAdminWorkbench({screen}:{screen:Screen}){
 const [lang,setLang]=useShellLanguage();
 const t=T[lang];
 const [state,setState]=useState<State>("loading");
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [requests,setRequests]=useState<RequestRow[]>([]);
 const [grants,setGrants]=useState<GrantRow[]>([]);
 const [audit,setAudit]=useState<AuditRow[]>([]);
 const [profiles,setProfiles]=useState<ProfileRow[]>([]);
 const [profile,setProfile]=useState("");
 const [profilesFailure,setProfilesFailure]=useState<{status:number;code:string}|null>(null);
 const [edit,setEdit]=useState<{code:string;expectedVersion:number;category:ProfileRow["category"];nameEn:string;nameFr:string;audiences:string;permissions:string;active:boolean}|null>(null);
 const [f,setF]=useState({actor:"",perms:"",from:"",until:"",valid:""});
 const [deciding,setDeciding]=useState<{id:string;approve:boolean}|null>(null);
 const [revoking,setRevoking]=useState<string|null>(null);
 const [reason,setReason]=useState("");
 const explain=(code:string)=>t.error+(lang==="fr"?ERR_FR[code]??code:code).replaceAll("_"," ");
 const refresh=useCallback(async()=>{
  setState("loading");
  const reqs=screen==="M33-S03"?[call<{items:RequestRow[]}>("GET","requests")]:[];
  const rest=screen==="M33-S05"?[call<{items:GrantRow[]}>("GET","grants"),call<{items:AuditRow[]}>("GET","audit")]:[];
  // A hospital that has not installed the profiles can still type the permissions.
  if(screen==="M33-S03"){const p=await call<{items:ProfileRow[]}>("GET","profiles");setProfiles(p.ok?p.data.items:[]);setProfilesFailure(p.ok?null:{status:p.status,code:p.code});}
  const results=await Promise.all([...reqs,...rest]);
  const bad=results.find(r=>!r.ok);
  if(bad&&!bad.ok){setState(bad.status===401?"signin":bad.status===403?"forbidden":"error");setNotice(bad.code);return;}
  if(screen==="M33-S03"){const r=results[0];if(r.ok)setRequests((r.data as {items:RequestRow[]}).items);}
  else{
   const g=results[0],a=results[1];
   if(g.ok)setGrants((g.data as {items:GrantRow[]}).items);
   if(a.ok)setAudit((a.data as {items:AuditRow[]}).items);
  }
  setState("ready");
 },[screen]);
 useEffect(()=>{void refresh();},[refresh]);
 const submit=async()=>{
  const permissions=f.perms.split(",").map(x=>x.trim()).filter(Boolean);
  const ok=uuid.test(f.actor)&&permissions.length>0&&f.from&&f.until&&f.valid&&
   Date.parse(f.until)>Date.parse(f.from)&&Date.parse(f.valid)>Date.parse(f.from);
  if(!ok){setNotice(t.invalid);return;}
  setBusy(true);setNotice("");
  try{
   const r=await call("POST","requests",{body:{actorId:f.actor,permissions,
    shiftFrom:new Date(f.from).toISOString(),shiftUntil:new Date(f.until).toISOString(),validUntil:new Date(f.valid).toISOString()}});
   if(!r.ok){setNotice(explain(r.code));return;}
   setNotice(t.ok);await refresh();
  }finally{setBusy(false);}
 };
 const send=async(path:string,body:unknown)=>{
  setBusy(true);setNotice("");
  try{
   const r=await call("POST",path,{body});
   if(!r.ok){setNotice(explain(r.code));return;}
   setEdit(null);setNotice(t.ok);await refresh();
  }finally{setBusy(false);}
 };
 const split=(v:string)=>v.split(",").map(x=>x.trim()).filter(Boolean);
 const decide=async()=>{
  if(!deciding)return;
  setBusy(true);setNotice("");
  try{
   const r=await call("POST","requests/"+deciding.id+"/decision",{body:{decision:deciding.approve?"approve":"reject"}});
   if(!r.ok){setNotice(explain(r.code));return;}
   setDeciding(null);setNotice(t.ok);await refresh();
  }finally{setBusy(false);}
 };
 const doRevoke=async()=>{
  if(!revoking)return;
  if(reason.trim().length<5||reason.length>500){setNotice(t.invalid);return;}
  setBusy(true);setNotice("");
  try{
   const r=await call("POST","grants/revoke",{body:{actorId:revoking,reason}});
   if(!r.ok){setNotice(explain(r.code));return;}
   setRevoking(null);setReason("");setNotice(t.ok);await refresh();
  }finally{setBusy(false);}
 };
 const label=screens.find(s=>s.id===screen)!;
 return <section className={styles.root}>
  <header className={styles.head}>
   <div><h1 data-module-id="M33" data-screen-id={screen}>{t.title}: {label[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}
    <select value={lang} onChange={e=>setLang(e.target.value as Locale)}>
     <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>
  </header>
  <p className={styles.notice}>{t.note}</p>
  <nav className={styles.nav} aria-label={lang==="fr"?"Tâches de gestion des accès":"Access management tasks"}>
   {M33_NAV.map(s=><Link data-screen-id={s.id} key={s.id} href={screenPath(s.id)}
    aria-current={s.id===screen?"page":undefined}><NavIcon id={s.id}/>{s[lang]}</Link>)}
  </nav>
  <div role="status" aria-live="polite" className={styles.status}>{/^(m33_not_configured|grant_admin_not_configured|identity_not_configured)$/.test(notice)?"":notice}</div>
  {state==="loading"&&<p>{t.loading}</p>}
  {state==="signin"&&<p><a href={screenPath("G-S01")}><LogIn aria-hidden="true" className={"icon-md "+v.ico}/>{t.signIn}</a></p>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&(/^(m33_not_configured|grant_admin_not_configured|identity_not_configured)$/.test(notice)?<div role="alert"><RefusalState kind="setup"/><button type="button" className={v.secondary} onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>:<p role="alert">{t.failed} <button type="button" className={v.secondary} onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></p>)}
  {state==="ready"&&screen==="M33-S03"&&<>
   <section className={styles.panel} aria-labelledby="newreq"><h2 id="newreq">{t.newRequest}</h2>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.newRequest} columns={2}>
      <StaffField lang={lang} label={t.actor} value={f.actor} onChange={actor=>setF(old=>({...old,actor}))}/>
      {profiles.some(p=>p.active&&p.usable)&&<Field lang={lang} label={t.profile}>
       <select value={profile} aria-describedby="profile-note" onChange={e=>{const p=profiles.find(x=>x.profile_code===e.target.value);
        setProfile(p?.profile_code??"");setF({...f,perms:p?p.permissions.join(", "):""});}}>
        <option value="">{t.noProfile}</option>
        {(["CLINICAL","OPERATIONS","ADMINISTRATION"] as const).map(c=><optgroup key={c} label={t.categories[c]}>
         {profiles.filter(p=>p.category===c&&p.active&&p.usable).map(p=><option key={p.profile_code} value={p.profile_code}>{lang==="fr"?p.name_fr:p.name_en}</option>)}</optgroup>)}
       </select></Field>}
      <Field lang={lang} label={t.perms} required wide><input value={f.perms} onChange={e=>setF({...f,perms:e.target.value})} autoComplete="off" spellCheck={false}/></Field>
      <FacilityDateTimeInput lang={lang} label={t.from} required value={f.from} onChange={v=>setF({...f,from:v})}/>
      <FacilityDateTimeInput lang={lang} label={t.until} required value={f.until} onChange={v=>setF({...f,until:v})}/>
      <FacilityDateTimeInput lang={lang} label={t.valid} required value={f.valid} onChange={v=>setF({...f,valid:v})}/>
     </FormSection>
     {profiles.length>0&&<p id="profile-note" className={styles.notice}>{t.profileNote}{profile&&<> {t.audiences}{profiles.find(p=>p.profile_code===profile)?.audiences.join(", ")}.</>}</p>}
     <FormActions primary={t.submit} primaryClassName={v.primary} icon={<Send aria-hidden="true"/>} busy={busy}/>
    </form></section>
   <section className={styles.panel} aria-labelledby="profs"><h2 id="profs">{t.manage}</h2><p className={styles.notice}>{t.manageNote}</p>
    <div className={v.actions}><button type="button" className={v.secondary} disabled={busy} onClick={()=>void send("profiles/standard",{})}><Download aria-hidden="true"/>{t.install}</button>
    <button type="button" className={v.secondary} disabled={busy} onClick={()=>setEdit({code:"",expectedVersion:0,category:"CLINICAL",nameEn:"",nameFr:"",audiences:"",permissions:"",active:true})}><Plus aria-hidden="true"/>{t.newProfile}</button></div>
    {profilesFailure&&<UnreadList failure={profilesFailure} reading={false}/>}
    {profiles.length>0&&<div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th scope="col">{t.profile}</th><th scope="col">{t.category}</th><th scope="col">{t.perms}</th><th scope="col">{t.version}</th><th scope="col">{t.status}</th><th scope="col"></th></tr></thead>
     <tbody>{profiles.map(p=><tr key={p.profile_code}><td>{lang==="fr"?p.name_fr:p.name_en}</td><td>{t.categories[p.category]}</td><td>{p.permissions.join(", ")}</td><td>{p.version}</td><td>{p.active&&p.usable?t.inUse:t.off}</td>
      <td><button type="button" className={v.secondary} disabled={busy} onClick={()=>setEdit({code:p.profile_code,expectedVersion:p.version,category:p.category,nameEn:p.name_en,nameFr:p.name_fr,audiences:p.audiences.join(", "),permissions:p.permissions.join(", "),active:p.active})}><Pencil aria-hidden="true"/>{t.editProfile}</button></td></tr>)}</tbody></table></div>}
    {edit&&<form className="form-stack" noValidate aria-label={t.saveProfile} onSubmit={e=>{e.preventDefault();void send("profiles",{...edit,audiences:split(edit.audiences),permissions:split(edit.permissions)});}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={edit.expectedVersion>0?t.editProfile:t.newProfile} columns={2}>
      <Field lang={lang} label={t.code} required><input value={edit.code} readOnly={edit.expectedVersion>0} maxLength={48} onChange={e=>setEdit({...edit,code:e.target.value})}/></Field>
      <Field lang={lang} label={t.category}><select value={edit.category} onChange={e=>setEdit({...edit,category:e.target.value as ProfileRow["category"]})}>
       {(["CLINICAL","OPERATIONS","ADMINISTRATION"] as const).map(c=><option key={c} value={c}>{t.categories[c]}</option>)}</select></Field>
      <Field lang={lang} label={t.nameEn} required><input value={edit.nameEn} maxLength={120} onChange={e=>setEdit({...edit,nameEn:e.target.value})}/></Field>
      <Field lang={lang} label={t.nameFr} required><input value={edit.nameFr} maxLength={120} onChange={e=>setEdit({...edit,nameFr:e.target.value})}/></Field>
      <Field lang={lang} label={t.services} wide><input value={edit.audiences} onChange={e=>setEdit({...edit,audiences:e.target.value})}/></Field>
      <Field lang={lang} label={t.perms} wide><input value={edit.permissions} onChange={e=>setEdit({...edit,permissions:e.target.value})}/></Field>
      <CheckField lang={lang} label={t.inUse} checked={edit.active} onChange={active=>setEdit({...edit,active})}/>
     </FormSection>
     <FormActions primary={t.saveProfile} primaryClassName={v.primary} icon={<Save aria-hidden="true"/>} busy={busy} secondary={<button type="button" className={actions.secondary} onClick={()=>setEdit(null)}><X aria-hidden="true"/>{t.cancel}</button>}/></form>}
   </section>
   <section className={styles.panel} aria-labelledby="reqs"><h2 id="reqs">{t.requests}</h2>
    {requests.length===0?<p>{t.none}</p>:
     <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr><th scope="col">{t.actor}</th><th scope="col">{t.perms}</th><th scope="col">{t.from}</th>
       <th scope="col">{t.until}</th><th scope="col">{t.requestedBy}</th><th scope="col">{t.status}</th><th scope="col"></th></tr></thead>
      <tbody>{requests.map(r=><tr key={r.request_id}>
       <td><Who id={r.actor_id} t={t}/></td><td>{r.permissions.join(", ")}</td><td>{showTime(r.shift_from)}</td><td>{showTime(r.shift_until)}</td>
       <td><Who id={r.requested_by} t={t}/></td><td>{stateWord(lang,r.status)}</td>
       <td>{r.status==="PENDING"&&<div className={v.actions}>
        <button type="button" className={v.primary} disabled={busy} onClick={()=>setDeciding({id:r.request_id,approve:true})}><Check aria-hidden="true"/>{t.approve}</button>
        <button type="button" className={v.secondary} disabled={busy} onClick={()=>setDeciding({id:r.request_id,approve:false})}><X aria-hidden="true"/>{t.reject}</button></div>}</td>
      </tr>)}</tbody></table></div>}
    {deciding&&<div role="alertdialog" aria-labelledby="dlg" className={styles.confirm}>
     <p id="dlg">{deciding.approve?t.confirmApprove:t.confirmReject}</p>
     <div className={v.actions}><button type="button" className={deciding.approve?v.primary:v.danger} autoFocus disabled={busy} onClick={()=>void decide()}><Check aria-hidden="true"/>{t.confirm}</button>
     <button type="button" className={v.secondary} onClick={()=>setDeciding(null)}><X aria-hidden="true"/>{t.cancel}</button></div></div>}
   </section></>}
  {state==="ready"&&screen==="M33-S05"&&<>
   <section className={styles.panel} aria-labelledby="gr"><h2 id="gr">{t.grants}</h2>
    {grants.length===0?<p>{t.none}</p>:
     <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr><th scope="col">{t.actor}</th><th scope="col">{t.perms}</th><th scope="col">{t.until}</th>
       <th scope="col">{t.status}</th><th scope="col"></th></tr></thead>
      <tbody>{grants.map(g=><tr key={g.actor_id}>
       <td><Who id={g.actor_id} t={t}/></td><td>{g.permissions.join(", ")}</td><td>{showTime(g.shift_until)}</td>
       <td>{g.active?t.active:t.revoked+(g.revocation_reason?": "+g.revocation_reason:"")}</td>
       <td>{g.active&&<button type="button" className={v.secondary} disabled={busy} onClick={()=>{setRevoking(g.actor_id);setReason("");}}><Ban aria-hidden="true"/>{t.revoke}</button>}</td>
      </tr>)}</tbody></table></div>}
    {revoking&&<div role="alertdialog" aria-labelledby="rv" className={styles.confirm}>
     <h3 id="rv">{t.revokeTitle}</h3><p><Who id={revoking} t={t}/></p>
     <label className={styles.field}>{t.reason}<input value={reason} maxLength={500} onChange={e=>setReason(e.target.value)} autoFocus/></label>
     <div className={v.actions}><button type="button" className={v.danger} disabled={busy||reason.trim().length<5} onClick={()=>void doRevoke()}><Ban aria-hidden="true"/>{t.confirmRevoke}</button>
     <button type="button" className={v.secondary} onClick={()=>setRevoking(null)}><X aria-hidden="true"/>{t.cancel}</button></div></div>}
   </section>
   <section className={styles.panel} aria-labelledby="au"><h2 id="au">{t.audit}</h2>
    {audit.length===0?<p>{t.none}</p>:
     <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr><th scope="col">{t.seq}</th><th scope="col">{t.kind}</th><th scope="col">{t.actor}</th><th scope="col">{t.when}</th>
       <th scope="col">{t.entry}</th><th scope="col">{t.prev}</th></tr></thead>
      <tbody>{audit.map(a=><tr key={a.seq}><td>{a.seq}</td><td>{stateWord(lang,a.kind)}</td><td><Who id={a.actor_id} t={t}/></td><td>{showTime(a.occurred_at)}</td>
       <td><small className={v.ref}>{t.hashRef} {a.entry_hash.slice(0,8)}</small></td><td><small className={v.ref}>{t.hashRef} {a.prev_hash.slice(0,8)}</small></td></tr>)}</tbody></table></div>}
   </section></>}
 </section>;
}
