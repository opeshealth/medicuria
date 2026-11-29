"use client";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {call,uuid,type RequestRow,type GrantRow,type AuditRow} from "../../lib/m33/client";
import {M33_NAV} from "./ScreensWorkbench";
import styles from "../../app/workforce/access-admin/access-admin.module.css";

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
  requests:"Permission requests",newRequest:"New permission request",actor:"Staff member (UUID)",
  perms:"Permissions (comma separated codes)",from:"Shift start",until:"Shift end",valid:"Valid until",
  submit:"Submit request",status:"Status",requestedBy:"Requested by",approve:"Approve",reject:"Reject",
  confirmApprove:"Confirm approval. You must not be the requester or the grantee.",
  confirmReject:"Confirm rejection.",confirm:"Confirm",cancel:"Cancel",
  grants:"Current grants",revoke:"Revoke",revokeTitle:"Revoke access immediately",reason:"Reason (5-500 characters)",
  confirmRevoke:"Revoke now",revoked:"Revoked",active:"Active",audit:"Audit trail (hash-chained)",
  seq:"Seq",kind:"Event",entry:"Entry hash",prev:"Previous hash",when:"When",ok:"Action accepted.",
  invalid:"Check UUIDs, permission codes and that the dates are ordered.",error:"Rejected: ",
  note:"Identity and facility scope come from your verified session. Authority is enforced by the database."},
 fr:{title:"Administration des accès du personnel",language:"Langue",refresh:"Actualiser",loading:"Chargement…",
  signIn:"Connexion avec l'identité hospitalière",forbidden:"Vous n'êtes pas autorisé pour cette action ou ce périmètre.",
  failed:"Le service d'administration est indisponible ou a renvoyé une erreur.",none:"Aucun enregistrement.",
  requests:"Demandes de permissions",newRequest:"Nouvelle demande de permissions",actor:"Membre du personnel (UUID)",
  perms:"Permissions (codes séparés par des virgules)",from:"Début de quart",until:"Fin de quart",valid:"Valide jusqu'au",
  submit:"Soumettre la demande",status:"Statut",requestedBy:"Demandé par",approve:"Approuver",reject:"Rejeter",
  confirmApprove:"Confirmer l'approbation. Vous ne pouvez être ni le demandeur ni le bénéficiaire.",
  confirmReject:"Confirmer le rejet.",confirm:"Confirmer",cancel:"Annuler",
  grants:"Droits actuels",revoke:"Révoquer",revokeTitle:"Révoquer l'accès immédiatement",reason:"Motif (5 à 500 caractères)",
  confirmRevoke:"Révoquer maintenant",revoked:"Révoqué",active:"Actif",audit:"Piste d'audit (chaînée par empreintes)",
  seq:"N°",kind:"Événement",entry:"Empreinte",prev:"Empreinte précédente",when:"Date",ok:"Action acceptée.",
  invalid:"Vérifiez les UUID, les codes de permission et l'ordre des dates.",error:"Rejeté : ",
  note:"L'identité et l'établissement proviennent de votre session vérifiée. Les autorisations sont appliquées par la base de données."}
} as const;
const ERR_FR:Record<string,string>={authority_denied:"autorisation refusée",maker_checker_violation:"séparation des tâches",
 self_grant_forbidden:"auto-attribution interdite",unknown_permission:"permission inconnue",invalid_transition:"transition invalide",
 request_expired:"demande expirée",scope_denied:"périmètre refusé"};
export function GrantAdminWorkbench({screen}:{screen:Screen}){
 const [lang,setLang]=useShellLanguage();
 const t=T[lang];
 const [state,setState]=useState<State>("loading");
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [requests,setRequests]=useState<RequestRow[]>([]);
 const [grants,setGrants]=useState<GrantRow[]>([]);
 const [audit,setAudit]=useState<AuditRow[]>([]);
 const [f,setF]=useState({actor:"",perms:"",from:"",until:"",valid:""});
 const [deciding,setDeciding]=useState<{id:string;approve:boolean}|null>(null);
 const [revoking,setRevoking]=useState<string|null>(null);
 const [reason,setReason]=useState("");
 const explain=(code:string)=>t.error+(lang==="fr"?ERR_FR[code]??code:code).replaceAll("_"," ");
 const refresh=useCallback(async()=>{
  setState("loading");
  const reqs=screen==="M33-S03"?[call<{items:RequestRow[]}>("GET","requests")]:[];
  const rest=screen==="M33-S05"?[call<{items:GrantRow[]}>("GET","grants"),call<{items:AuditRow[]}>("GET","audit")]:[];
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
 return <main className={styles.root}>
  <header className={styles.head}>
   <div><h1 data-module-id="M33" data-screen-id={screen}>{t.title}: {label[lang]}</h1></div>
   <label className={styles.lang}>{t.language}
    <select value={lang} onChange={e=>setLang(e.target.value as Locale)}>
     <option value="en">English</option><option value="fr">Français</option></select></label>
  </header>
  <p className={styles.notice}>{t.note}</p>
  <nav className={styles.nav} aria-label={lang==="fr"?"Tâches de gestion des accès":"Access management tasks"}>
   {screens.map(s=><Link data-screen-id={s.id} key={s.id} href={"/workforce/access-admin/"+s.id}
    aria-current={s.id===screen?"page":undefined}>{s[lang]}</Link>)}
  </nav>
  <div role="status" aria-live="polite" className={styles.status}>{/^(m33_not_configured|grant_admin_not_configured|identity_not_configured)$/.test(notice)?"":notice}</div>
  {state==="loading"&&<p>{t.loading}</p>}
  {state==="signin"&&<p><a href="/workforce/clinical/G-S01">{t.signIn}</a></p>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&(/^(m33_not_configured|grant_admin_not_configured|identity_not_configured)$/.test(notice)?<div role="alert"><RefusalState kind="setup"/><button type="button" onClick={()=>void refresh()}>{t.refresh}</button></div>:<p role="alert">{t.failed} <button type="button" onClick={()=>void refresh()}>{t.refresh}</button></p>)}
  {state==="ready"&&screen==="M33-S03"&&<>
   <section className={styles.panel} aria-labelledby="newreq"><h2 id="newreq">{t.newRequest}</h2>
    <form onSubmit={e=>{e.preventDefault();void submit();}}>
     <div className={styles.fields}>
      <label className={styles.field}>{t.actor}<input value={f.actor} onChange={e=>setF({...f,actor:e.target.value})} autoComplete="off" spellCheck={false}/></label>
      <label className={styles.field}>{t.perms}<input value={f.perms} onChange={e=>setF({...f,perms:e.target.value})} autoComplete="off" spellCheck={false}/></label>
      <label className={styles.field}>{t.from}<input type="datetime-local" value={f.from} onChange={e=>setF({...f,from:e.target.value})}/></label>
      <label className={styles.field}>{t.until}<input type="datetime-local" value={f.until} onChange={e=>setF({...f,until:e.target.value})}/></label>
      <label className={styles.field}>{t.valid}<input type="datetime-local" value={f.valid} onChange={e=>setF({...f,valid:e.target.value})}/></label>
     </div>
     <button type="submit" disabled={busy}>{t.submit}</button>
    </form></section>
   <section className={styles.panel} aria-labelledby="reqs"><h2 id="reqs">{t.requests}</h2>
    {requests.length===0?<p>{t.none}</p>:
     <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr><th scope="col">{t.actor}</th><th scope="col">{t.perms}</th><th scope="col">{t.from}</th>
       <th scope="col">{t.until}</th><th scope="col">{t.requestedBy}</th><th scope="col">{t.status}</th><th scope="col"></th></tr></thead>
      <tbody>{requests.map(r=><tr key={r.request_id}>
       <td>{r.actor_id}</td><td>{r.permissions.join(", ")}</td><td>{r.shift_from}</td><td>{r.shift_until}</td>
       <td>{r.requested_by}</td><td>{r.status}</td>
       <td>{r.status==="PENDING"&&<>
        <button type="button" disabled={busy} onClick={()=>setDeciding({id:r.request_id,approve:true})}>{t.approve}</button>{" "}
        <button type="button" disabled={busy} onClick={()=>setDeciding({id:r.request_id,approve:false})}>{t.reject}</button></>}</td>
      </tr>)}</tbody></table></div>}
    {deciding&&<div role="alertdialog" aria-labelledby="dlg" className={styles.confirm}>
     <p id="dlg">{deciding.approve?t.confirmApprove:t.confirmReject}</p>
     <button type="button" autoFocus disabled={busy} onClick={()=>void decide()}>{t.confirm}</button>{" "}
     <button type="button" onClick={()=>setDeciding(null)}>{t.cancel}</button></div>}
   </section></>}
  {state==="ready"&&screen==="M33-S05"&&<>
   <section className={styles.panel} aria-labelledby="gr"><h2 id="gr">{t.grants}</h2>
    {grants.length===0?<p>{t.none}</p>:
     <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr><th scope="col">{t.actor}</th><th scope="col">{t.perms}</th><th scope="col">{t.until}</th>
       <th scope="col">{t.status}</th><th scope="col"></th></tr></thead>
      <tbody>{grants.map(g=><tr key={g.actor_id}>
       <td>{g.actor_id}</td><td>{g.permissions.join(", ")}</td><td>{g.shift_until}</td>
       <td>{g.active?t.active:t.revoked+(g.revocation_reason?": "+g.revocation_reason:"")}</td>
       <td>{g.active&&<button type="button" disabled={busy} onClick={()=>{setRevoking(g.actor_id);setReason("");}}>{t.revoke}</button>}</td>
      </tr>)}</tbody></table></div>}
    {revoking&&<div role="alertdialog" aria-labelledby="rv" className={styles.confirm}>
     <h3 id="rv">{t.revokeTitle}</h3><p>{revoking}</p>
     <label className={styles.field}>{t.reason}<input value={reason} maxLength={500} onChange={e=>setReason(e.target.value)} autoFocus/></label>
     <button type="button" disabled={busy||reason.trim().length<5} onClick={()=>void doRevoke()}>{t.confirmRevoke}</button>{" "}
     <button type="button" onClick={()=>setRevoking(null)}>{t.cancel}</button></div>}
   </section>
   <section className={styles.panel} aria-labelledby="au"><h2 id="au">{t.audit}</h2>
    {audit.length===0?<p>{t.none}</p>:
     <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr><th scope="col">{t.seq}</th><th scope="col">{t.kind}</th><th scope="col">{t.actor}</th><th scope="col">{t.when}</th>
       <th scope="col">{t.entry}</th><th scope="col">{t.prev}</th></tr></thead>
      <tbody>{audit.map(a=><tr key={a.seq}><td>{a.seq}</td><td>{a.kind}</td><td>{a.actor_id}</td><td>{a.occurred_at}</td>
       <td><code>{a.entry_hash.slice(0,16)}…</code></td><td><code>{a.prev_hash.slice(0,16)}…</code></td></tr>)}</tbody></table></div>}
   </section></>}
 </main>;
}
