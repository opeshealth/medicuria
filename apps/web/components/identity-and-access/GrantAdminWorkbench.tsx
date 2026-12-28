"use client";
/** Two administrator pages: requests for access rights with the job profiles behind them, and the rights in force with their history. The
   server decides who may approve or withdraw. */
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {Ban,Check,Download,Pencil,Plus,Save,Send,X} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useGrantSteps} from "./admin-it/use-work";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useCallback,useEffect,useState} from "react";
import {call,uuid,type RequestRow,type GrantRow,type AuditRow,type ProfileRow} from "../../lib/identity-and-access/client";
import {stateWord} from "../reliability/state-words";
import {UnreadList} from "../app-shell/ListRead";
import {facilityInputToIso,Badge,Button,CheckField,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,InFrontDialog,Panel,RequiredNote,TabPanel,WorklistTable,useConfirmDialog} from "../dashboards/kit";
import {StaffField} from "./StaffField";
import {showTime} from "../../lib/facility-profile";
import {AccessFrame,StatusBadge,refusal,useWho,useWorklist,type LoadState,type Notice} from "./AccessFrame";
import {pageOf} from "../../lib/list-output";
import {LIST_PAGE,permissionCount} from "../../lib/identity-and-access/admin-it/model";
import {Pages} from "./admin-it/ui";
import styles from "../../app/workforce/access-admin/access-admin.module.css";

export type Screen="M33-S03"|"M33-S05";
const T={
 en:{none:"No records.",noMatch:"No record matches this search.",
  lead03:"Ask for the permissions a member of staff needs for a shift. Another administrator approves before anything is granted.",
  lead05:"See who holds access now, withdraw it at once when needed, and read the history of every change.",
  requests:"Permission requests",newRequest:"New permission request",actor:"Staff member",
  reserved:"Confidential, in no job at the start: programmes:followup:read and programmes:followup:command (HIV and tuberculosis follow-up), m17:restricted_specialty (mental health). Give them only to a job that needs them. The person signs in again to receive them.",
  perms:"Permissions (separated by commas)",permsHeld:"Permissions",profile:"Hospital role profile",noProfile:"No profile (enter permissions)",
  manage:"Role profiles of this hospital",install:"Add the standard profiles",editProfile:"Edit",newProfile:"New profile",saveProfile:"Save profile",code:"Short name (capital letters, digits, _)",
  nameEn:"English name",nameFr:"French name",category:"Category",services:"Work areas (separated by commas)",inUse:"In use",off:"Switched off",
  manageNote:"Only an administrator with approval authority can change a profile. A change applies to new requests; access already granted stays as approved.",
  profileNote:"A profile fills in the permissions of a standard hospital role. It grants nothing until another administrator approves. Administrator profiles carry no clinical access.",
  audiences:"Work areas the person signs in to: ",categories:{CLINICAL:"Clinical",OPERATIONS:"Operations",ADMINISTRATION:"Administration"},from:"Shift start",until:"Shift end",valid:"Valid until",
  submit:"Submit request",status:"Status",requestedBy:"Requested by",approve:"Approve",reject:"Reject",actions:"Actions",
  confirmApprove:"Approve this request? You must not be the person who asked or the person who receives the access.",
  confirmReject:"Reject this request? Nothing is granted.",cancel:"Cancel",
  grants:"Current access",revoke:"Withdraw access",revokeTitle:"Withdraw access now",reason:"Reason (5 to 500 characters)",reasonShort:"Give a reason of at least 5 characters.",
  confirmRevoke:"Withdraw now",confirmRevokeText:"This person loses the access at once.",revoked:"Withdrawn",active:"Active",audit:"History of access changes",
  kind:"Change",when:"When",ok:"Done.",
  invalid:"Choose the member of staff, give at least one permission, and check that the dates are in order."},
 fr:{none:"Aucun enregistrement.",noMatch:"Aucun enregistrement ne correspond à cette recherche.",
  lead03:"Demandez les permissions dont un membre du personnel a besoin pour un quart. Un autre administrateur approuve avant tout octroi.",
  lead05:"Voyez qui détient un accès, retirez-le immédiatement si nécessaire et consultez l'historique de chaque changement.",
  requests:"Demandes de permissions",newRequest:"Nouvelle demande de permissions",actor:"Membre du personnel",
  reserved:"Confidentiels, dans aucun poste au départ : programmes:followup:read et programmes:followup:command (suivi VIH et tuberculose), m17:restricted_specialty (santé mentale). Ne les donnez qu’à un poste qui en a besoin. La personne se reconnecte pour les recevoir.",
  perms:"Permissions (séparées par des virgules)",permsHeld:"Permissions",profile:"Profil de rôle hospitalier",noProfile:"Aucun profil (saisir les permissions)",
  manage:"Profils de rôle de cet hôpital",install:"Ajouter les profils standard",editProfile:"Modifier",newProfile:"Nouveau profil",saveProfile:"Enregistrer le profil",code:"Nom court (majuscules, chiffres, _)",
  nameEn:"Nom anglais",nameFr:"Nom français",category:"Catégorie",services:"Secteurs de travail (séparés par des virgules)",inUse:"Utilisé",off:"Désactivé",
  manageNote:"Seul un administrateur habilité à approuver peut modifier un profil. Une modification s'applique aux nouvelles demandes ; les accès déjà accordés restent tels qu'approuvés.",
  profileNote:"Un profil remplit les permissions d'un rôle hospitalier standard. Il n'accorde rien avant l'approbation d'un autre administrateur. Les profils d'administration ne donnent aucun accès clinique.",
  audiences:"Secteurs auxquels la personne se connecte : ",categories:{CLINICAL:"Clinique",OPERATIONS:"Opérations",ADMINISTRATION:"Administration"},from:"Début de quart",until:"Fin de quart",valid:"Valide jusqu'au",
  submit:"Soumettre la demande",status:"Statut",requestedBy:"Demandé par",approve:"Approuver",reject:"Rejeter",actions:"Actions",
  confirmApprove:"Approuver cette demande ? Vous ne pouvez être ni la personne qui a demandé ni celle qui reçoit l'accès.",
  confirmReject:"Rejeter cette demande ? Rien n'est accordé.",cancel:"Annuler",
  grants:"Accès en cours",revoke:"Retirer l'accès",revokeTitle:"Retirer l'accès maintenant",reason:"Motif (5 à 500 caractères)",reasonShort:"Donnez un motif d'au moins 5 caractères.",
  confirmRevoke:"Retirer maintenant",confirmRevokeText:"Cette personne perd l'accès immédiatement.",revoked:"Retiré",active:"Actif",audit:"Historique des changements d'accès",
  kind:"Changement",when:"Date",ok:"Terminé.",
  invalid:"Choisissez le membre du personnel, indiquez au moins une permission et vérifiez l'ordre des dates."}
} as const;
type Edit={code:string;expectedVersion:number;category:ProfileRow["category"];nameEn:string;nameFr:string;audiences:string;permissions:string;active:boolean};

export function GrantAdminWorkbench({screen}:{screen:Screen}){
 const [lang,setLang]=useShellLanguage();
 const t=T[lang];
 const who=useWho(lang);
 const {ask,dialog}=useConfirmDialog(lang);
 const [state,setState]=useState<LoadState>("loading");
 const [code,setCode]=useState("");
 const [notice,setNotice]=useState<Notice>(null);
 const [formError,setFormError]=useState("");
 const [busy,setBusy]=useState(false);
 const [requests,setRequests]=useState<RequestRow[]>([]);
 const [grants,setGrants]=useState<GrantRow[]>([]);
 const [audit,setAudit]=useState<AuditRow[]>([]);
 const [profiles,setProfiles]=useState<ProfileRow[]>([]);
 const [profile,setProfile]=useState("");
 const [profilesFailure,setProfilesFailure]=useState<{status:number;code:string}|null>(null);
 const [edit,setEdit]=useState<Edit|null>(null);
 // Who approves access rights also keeps the job profiles; the database asks for the same step.
 const steps=useGrantSteps(),keeps=steps===null||!!steps?.includes("APPROVE");
 const [f,setF]=useState({actor:"",perms:"",from:"",until:"",valid:""});
 const [revoking,setRevoking]=useState<string|null>(null);
 const [reason,setReason]=useState("");
 /** Reads the lists. A quiet read (auto refresh, or after an action) keeps the rows and what the user typed on screen. */
 const refresh=useCallback(async(quiet=false)=>{
  if(!quiet)setState("loading");
  const reqs=screen==="M33-S03"?[call<{items:RequestRow[]}>("GET","requests")]:[];
  const rest=screen==="M33-S05"?[call<{items:GrantRow[]}>("GET","grants"),call<{items:AuditRow[]}>("GET","audit")]:[];
  // A hospital that has not installed the profiles can still type the permissions.
  if(screen==="M33-S03"){const p=await call<{items:ProfileRow[]}>("GET","profiles");setProfiles(p.ok?p.data.items:[]);setProfilesFailure(p.ok?null:{status:p.status,code:p.code});}
  const results=await Promise.all([...reqs,...rest]);
  const bad=results.find(r=>!r.ok);
  if(bad&&!bad.ok){setState(bad.status===401?stayOpen("ready","signin"):bad.status===403?"forbidden":"error");setCode(bad.code);return;}
  if(screen==="M33-S03"){const r=results[0];if(r.ok)setRequests((r.data as {items:RequestRow[]}).items);}
  else{
   const g=results[0],a=results[1];
   if(g.ok)setGrants((g.data as {items:GrantRow[]}).items);
   if(a.ok)setAudit((a.data as {items:AuditRow[]}).items);
  }
  setState("ready");
 },[screen]);
 useEffect(()=>{void refresh();},[refresh]);
 useAutoRefresh(()=>refresh(true),state==="ready"&&!busy);
 /** The form of a new access request: open in front of the list, from the button of the page head. */
 const [asking,setAsking]=useState(false);
 const submit=async()=>{
  const permissions=f.perms.split(",").map(x=>x.trim()).filter(Boolean);
  const ok=uuid.test(f.actor)&&permissions.length>0&&f.from&&f.until&&f.valid&&
   Date.parse(f.until)>Date.parse(f.from)&&Date.parse(f.valid)>Date.parse(f.from);
  if(!ok){setFormError(t.invalid);return;}
  setBusy(true);setNotice(null);setFormError("");
  try{
   const r=await call("POST","requests",{body:{actorId:f.actor,permissions,
    shiftFrom:new Date(facilityInputToIso(f.from)).toISOString(),shiftUntil:new Date(facilityInputToIso(f.until)).toISOString(),validUntil:new Date(facilityInputToIso(f.valid)).toISOString()}});
   if(!r.ok){setFormError(refusal(lang,r.code));return;}
   setAsking(false);setNotice({ok:true,text:t.ok});await refresh(true);
  }finally{setBusy(false);}
 };
 const decide=async(row:RequestRow,approve:boolean)=>{
  const name=who(row.actor_id);
  if(!(await ask({title:(approve?t.approve:t.reject)+": "+name,message:approve?t.confirmApprove:t.confirmReject,confirmLabel:approve?t.approve:t.reject,cancelLabel:t.cancel,tone:approve?"primary":"danger"})))return;
  setBusy(true);setNotice(null);
  try{
   const r=await call("POST","requests/"+row.request_id+"/decision",{body:{decision:approve?"approve":"reject"}});
   if(!r.ok){setNotice({ok:false,text:refusal(lang,r.code)});return;}
   setNotice({ok:true,text:t.ok});await refresh(true);
  }finally{setBusy(false);}
 };
 const send=async(path:string,body:unknown)=>{
  setBusy(true);setNotice(null);
  try{
   const r=await call("POST",path,{body});
   if(!r.ok){setNotice({ok:false,text:refusal(lang,r.code)});return;}
   setEdit(null);setNotice({ok:true,text:t.ok});await refresh(true);
  }finally{setBusy(false);}
 };
 const split=(v:string)=>v.split(",").map(x=>x.trim()).filter(Boolean);
 const doRevoke=async()=>{
  if(!revoking)return;
  if(reason.trim().length<5||reason.length>500){setFormError(t.reasonShort);return;}
  if(!(await ask({title:t.revokeTitle+": "+who(revoking),message:t.confirmRevokeText,confirmLabel:t.confirmRevoke,cancelLabel:t.cancel,tone:"danger"})))return;
  setBusy(true);setNotice(null);setFormError("");
  try{
   const r=await call("POST","grants/revoke",{body:{actorId:revoking,reason}});
   if(!r.ok){setFormError(refusal(lang,r.code));return;}
   setRevoking(null);setReason("");setNotice({ok:true,text:t.ok});await refresh(true);
  }finally{setBusy(false);}
 };
 const requestList=useWorklist(requests,r=>r.status,r=>who(r.actor_id)+" "+who(r.requested_by),lang,"req-status");
 const grantList=useWorklist(grants,g=>g.active?"ACTIVE":"REVOKED",g=>who(g.actor_id),lang,"grant-status");
 // The page once drew every grant with every permission name, and 200 lines of history, at once. Each list is now read a page at a time.
 const [grantPage,setGrantPage]=useState(0);const [auditPage,setAuditPage]=useState(0);
 const grantsAt=pageOf(grantList.shown,grantPage,LIST_PAGE),auditAt=pageOf(audit,auditPage,LIST_PAGE);
 const empty=(filtered:boolean)=>({kind:"empty" as const,message:filtered?t.noMatch:t.none});
 return <AccessFrame screen={screen} lang={lang} setLang={setLang} state={state} code={code} notice={notice} onRetry={()=>void refresh()} lead={screen==="M33-S03"?t.lead03:t.lead05}
  acts={screen==="M33-S03"?<button type="button" className="button-primary b" aria-haspopup="dialog" data-open-create="" onClick={()=>{setFormError("");setAsking(true);}}><Plus aria-hidden="true"/><span>{t.newRequest}</span></button>:undefined}>
  {dialog}
  {screen==="M33-S03"&&<>
   <Panel title={t.requests}>
    {requestList.controls}
    <TabPanel idPrefix="req-status" tabKey={requestList.active} active>
     <WorklistTable caption={t.requests} rows={requestList.shown} rowKey={r=>r.request_id} state={requestList.shown.length===0?empty(requestList.filtered):undefined} columns={[
      {key:"actor",label:t.actor,render:r=>who(r.actor_id)},
      {key:"perms",label:t.perms,render:r=>r.permissions.join(", ")},
      {key:"from",label:t.from,render:r=>showTime(r.shift_from)},
      {key:"until",label:t.until,render:r=>showTime(r.shift_until)},
      {key:"by",label:t.requestedBy,render:r=>who(r.requested_by)},
      {key:"status",label:t.status,render:r=><StatusBadge lang={lang} code={r.status}/>},
      {key:"actions",label:t.actions,render:r=>r.status==="PENDING"&&<div className={styles.actions}>
       <Button icon={Check} disabled={busy} onClick={()=>void decide(r,true)}>{t.approve}</Button>
       <Button icon={X} disabled={busy} onClick={()=>void decide(r,false)}>{t.reject}</Button></div>}
     ]}/>
    </TabPanel>
   </Panel>
   <InFrontDialog open={asking} onClose={()=>setAsking(false)} title={t.newRequest} icon={Plus} lang={lang} busy={busy}>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.newRequest} columns={2}>
      <StaffField lang={lang} label={t.actor} value={f.actor} onChange={actor=>setF(old=>({...old,actor}))}/>
      {profiles.some(p=>p.active&&p.usable)&&<Field lang={lang} label={t.profile} optional hint={t.profileNote+(profile?" "+t.audiences+(profiles.find(p=>p.profile_code===profile)?.audiences.join(", ")??"")+".":"")}>
       <select value={profile} onChange={e=>{const p=profiles.find(x=>x.profile_code===e.target.value);
        setProfile(p?.profile_code??"");setF({...f,perms:p?p.permissions.join(", "):""});}}>
        <option value="">{t.noProfile}</option>
        {(["CLINICAL","OPERATIONS","ADMINISTRATION"] as const).map(c=><optgroup key={c} label={t.categories[c]}>
         {profiles.filter(p=>p.category===c&&p.active&&p.usable).map(p=><option key={p.profile_code} value={p.profile_code}>{lang==="fr"?p.name_fr:p.name_en}</option>)}</optgroup>)}
       </select></Field>}
      <Field lang={lang} label={t.perms} required wide><input value={f.perms} onChange={e=>setF({...f,perms:e.target.value})} autoComplete="off" spellCheck={false}/></Field>
      <FacilityDateTimeInput lang={lang} label={t.from} required value={f.from} onChange={v=>setF({...f,from:v})}/>
      <FacilityDateTimeInput lang={lang} label={t.until} required value={f.until} onChange={v=>setF({...f,until:v})}/>
      <FacilityDateTimeInput lang={lang} label={t.valid} required value={f.valid} onChange={v=>setF({...f,valid:v})}/>
      <FormError message={edit?null:formError}/>
      <FormActions primary={t.submit} icon={<Send aria-hidden="true"/>} busy={busy}/>
     </FormSection>
    </form>
   </InFrontDialog>
   <Panel title={t.manage} description={t.manageNote}>
    {keeps&&<div className={styles.actions}>
     <Button icon={Download} disabled={busy} onClick={()=>void send("profiles/standard",{})}>{t.install}</Button>
     <Button icon={Plus} disabled={busy} onClick={()=>setEdit({code:"",expectedVersion:0,category:"CLINICAL",nameEn:"",nameFr:"",audiences:"",permissions:"",active:true})}>{t.newProfile}</Button>
    </div>}
    {profilesFailure&&<UnreadList failure={profilesFailure} reading={false}/>}
    {profiles.length>0&&<WorklistTable caption={t.manage} rows={profiles} rowKey={p=>p.profile_code} columns={[
     {key:"name",label:t.profile,render:p=>lang==="fr"?p.name_fr:p.name_en},
     {key:"category",label:t.category,render:p=>t.categories[p.category]},
     {key:"perms",label:t.perms,render:p=>p.permissions.join(", ")},
     {key:"status",label:t.status,render:p=><Badge tone={p.active&&p.usable?"good":undefined}>{p.active&&p.usable?t.inUse:t.off}</Badge>},
     ...(keeps?[{key:"actions",label:t.actions,render:(p:ProfileRow)=><Button icon={Pencil} disabled={busy} onClick={()=>setEdit({code:p.profile_code,expectedVersion:p.version,category:p.category,nameEn:p.name_en,nameFr:p.name_fr,audiences:p.audiences.join(", "),permissions:p.permissions.join(", "),active:p.active})}>{t.editProfile}</Button>}]:[])
    ]}/>}
    <InFrontDialog open={edit!==null} onClose={()=>setEdit(null)} title={edit&&edit.expectedVersion>0?t.editProfile:t.newProfile} icon={Pencil} lang={lang} busy={busy}>
    {edit&&<form className="form-stack" noValidate aria-label={t.saveProfile} onSubmit={e=>{e.preventDefault();void send("profiles",{...edit,audiences:split(edit.audiences),permissions:split(edit.permissions)});}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={edit.expectedVersion>0?t.editProfile+": "+(lang==="fr"?edit.nameFr:edit.nameEn):t.newProfile} columns={2}>
      <Field lang={lang} label={t.code} required><input value={edit.code} readOnly={edit.expectedVersion>0} maxLength={48} onChange={e=>setEdit({...edit,code:e.target.value})}/></Field>
      <Field lang={lang} label={t.category}><select value={edit.category} onChange={e=>setEdit({...edit,category:e.target.value as ProfileRow["category"]})}>
       {(["CLINICAL","OPERATIONS","ADMINISTRATION"] as const).map(c=><option key={c} value={c}>{t.categories[c]}</option>)}</select></Field>
      <Field lang={lang} label={t.nameEn} required><input value={edit.nameEn} maxLength={120} onChange={e=>setEdit({...edit,nameEn:e.target.value})}/></Field>
      <Field lang={lang} label={t.nameFr} required><input value={edit.nameFr} maxLength={120} onChange={e=>setEdit({...edit,nameFr:e.target.value})}/></Field>
      <Field lang={lang} label={t.services} optional wide><input value={edit.audiences} onChange={e=>setEdit({...edit,audiences:e.target.value})}/></Field>
      <Field lang={lang} label={t.perms} optional wide hint={t.reserved}><input value={edit.permissions} onChange={e=>setEdit({...edit,permissions:e.target.value})}/></Field>
      <CheckField lang={lang} label={t.inUse} checked={edit.active} onChange={active=>setEdit({...edit,active})}/>
      <FormActions primary={t.saveProfile} primaryClassName="button-secondary" icon={<Save aria-hidden="true"/>} busy={busy} secondary={<Button icon={X} onClick={()=>setEdit(null)}>{t.cancel}</Button>}/>
     </FormSection></form>}
    </InFrontDialog>
   </Panel></>}
  {screen==="M33-S05"&&<>
   <Panel title={t.grants}>
    {grantList.controls}
    <TabPanel idPrefix="grant-status" tabKey={grantList.active} active>
     <WorklistTable caption={t.grants} rows={grantsAt.rows} rowKey={g=>g.actor_id} state={grantList.shown.length===0?empty(grantList.filtered):undefined} columns={[
      {key:"actor",label:t.actor,render:g=>who(g.actor_id)},
      {key:"perms",label:t.permsHeld,render:g=><details><summary>{permissionCount(g.permissions.length)}</summary>{g.permissions.join(", ")}</details>},
      {key:"until",label:t.until,render:g=>showTime(g.shift_until)},
      {key:"status",label:t.status,render:g=><><Badge tone={g.active?"good":"urgent"}>{g.active?t.active:t.revoked}</Badge>{!g.active&&g.revocation_reason?" "+g.revocation_reason:""}</>},
      {key:"actions",label:t.actions,render:g=>g.active&&<Button icon={Ban} disabled={busy} onClick={()=>{setRevoking(g.actor_id);setReason("");setFormError("");}}>{t.revoke}</Button>}
     ]}/>
     <Pages at={grantsAt} total={grantList.shown.length} go={setGrantPage} lang={lang}/>
    </TabPanel>
    <InFrontDialog open={revoking!==null} onClose={()=>{setRevoking(null);setFormError("");}} title={t.revokeTitle} description={revoking?who(revoking):undefined} icon={Ban} size="simple" lang={lang} busy={busy}>
    {revoking&&<form className="form-stack" noValidate aria-label={t.revokeTitle} onSubmit={e=>{e.preventDefault();void doRevoke();}}>
     <Field lang={lang} label={t.reason} required error={formError||undefined}><input value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></Field>
     <FormActions primary={t.confirmRevoke} primaryClassName="button-danger" icon={<Ban aria-hidden="true"/>} busy={busy} secondary={<Button icon={X} onClick={()=>{setRevoking(null);setFormError("");}}>{t.cancel}</Button>}/>
    </form>}
    </InFrontDialog>
   </Panel>
   <Panel title={t.audit}>
    <WorklistTable caption={t.audit} rows={auditAt.rows} rowKey={a=>a.seq} state={audit.length===0?empty(false):undefined} columns={[
     {key:"when",label:t.when,render:a=>showTime(a.occurred_at)},
     {key:"kind",label:t.kind,render:a=>stateWord(lang,a.kind)},
     {key:"actor",label:t.actor,render:a=>who(a.actor_id)}
    ]}/>
    <Pages at={auditAt} total={audit.length} go={setAuditPage} lang={lang}/>
   </Panel></>}
 </AccessFrame>;
}
