"use client";
import {StaleBanner,isStale} from "../dashboards/kit/StaleBanner";
import {Building2,Lock,Plus,ShieldCheck,Trash2,UserCheck} from "lucide-react";
import {FacilityDateTimeInput,StaffPicker} from "../dashboards/kit/SafetyControls";
import {Field,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {InFrontDialog} from "../dashboards/kit";
import {HeadAction} from "../ui/PanelHead";
import {answerLostText,stateLabel} from "../../lib/clinical/server-message";
import {mayBeSaved} from "../../lib/answer-lost";
import {colleague,staffName,useStaffNames} from "../notes/use-staff-names";
import {showTime} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import {bff,csrfHeader,uuid} from "../../lib/clinical-bff";
import {clientIntents,requestIntent} from "../../lib/uuid";
import act from "../shared-pickers/actions.module.css";
import bb from "./bed-board.module.css";
import {WardSetupPanel} from "./WardSetupPanel";
import {PrintRowsButton} from "../drawn-support/PrintRowsButton";

/** M04-S04 ward creation, bed creation and ward privilege/float-pass management. Server stays authoritative for bed:manage. */
type Locale="en"|"fr";
type Phase="lost"|"idle"|"saving"|"done"|"revoked"|"exists"|"signin"|"denied"|"conflict"|"invalid"|"unavailable";
/** The rights the service accepts; a stand-in from another ward is one of these with an end time. The first is the default. */
const PRIVILEGES=["ADMIT","TRANSFER","DISCHARGE"] as const;

type StaffGrant={
 grantId:string;
 wardId:string;
 staffId:string;
 privilege:string;
 grantedAt:string;
 validUntil:string|null;
 revokedAt?:string|null;
 grantedBy:string;
};

const dict={
 en:{
  title:"Ward management and staff access",
  needWard:"Select a ward first.",
  code:"New bed code",
  room:"Room / Bay",
  needCode:"Enter a bed code.",
  create:"Create bed",addBed:"Add bed",giveAccess:"Give ward access",
  staff:"Staff member",
  staffHint:"Search by name or job.",
  newWard:"New ward",
  wardCode:"Ward code",
  wardName:"Ward name",
  wardNumber:"Ward number (optional)",
  wardFloor:"Floor / Level",
  wardWing:"Wing / Block",
  addWard:"Create ward",
  needWardFields:"Enter a ward code and a ward name.",
  codeHint:"Capital letters, digits, hyphen or underscore; 32 characters at most.",
  phCode:"e.g. A-109",phRoom:"e.g. Bay A or side room 3",phWardCode:"e.g. ORTH-1",phWardName:"e.g. Orthopaedics ward",
  until:"Access expires (optional — leave blank for permanent)",
  badUntil:"The end time must be in the future.",
  bedSection:"Add bed to selected ward",
  grantSection:"Give someone access to this ward",
  privilege:"What they may do",
  needStaff:"Choose a staff member from the list.",
  grant:"Grant ward access",
  grantHint:"Unless the hospital asks for named staff, everyone allowed to assign beds can already place patients in every ward. Revoking a right stops that person in this ward. Somebody else must grant yours.",
  registryTitle:"Staff with access to this ward",
  noGrants:"No access given by name for this ward yet.",
  permanent:"Permanent (home ward)",
  revoke:"Revoke",
  readOnlyNotice:"You can look only. The ward manager or the nursing supervisor adds wards and beds and gives access.",
  colStaff:"Staff member",
  colPrivilege:"Access",
  colExpiry:"Validity",
  colAction:"Action",
  idle:"No change submitted.",
  saving:"Submitting…",
  done:"Saved.",
  revoked:"Access to this ward removed.",
  exists:"This person already has this access. Nothing was changed.",
  signin:"Hospital sign-in required.",
  denied:"Your role cannot manage this ward.",
  conflict:"Refused: the record is in conflict with the current state.",
  invalid:"Check the entered values.",
  unavailable:"Ward service unavailable. Nothing was changed.",lost:answerLostText("en"),
  priv_ADMIT:"Admit patients",
  priv_TRANSFER:"Transfer beds",
  priv_DISCHARGE:"Authorize discharge",
 },
 fr:{
  title:"Gestion du service et accès du personnel",
  needWard:"Sélectionnez d'abord un service.",
  code:"Code du nouveau lit",
  room:"Chambre / Secteur",
  needCode:"Saisissez un code de lit.",
  create:"Créer le lit",addBed:"Ajouter un lit",giveAccess:"Donner l’accès au service",
  staff:"Membre du personnel",
  staffHint:"Cherchez par nom ou par fonction.",
  newWard:"Nouveau service",
  wardCode:"Code du service",
  wardName:"Nom du service",
  wardNumber:"Numéro du service (facultatif)",
  wardFloor:"Étage / Niveau",
  wardWing:"Aile / Bâtiment",
  addWard:"Créer le service",
  needWardFields:"Saisissez un code et un nom de service.",
  codeHint:"Majuscules, chiffres, trait d'union ou soulignement ; 32 caractères au plus.",
  phCode:"ex. A-109",phRoom:"ex. Box A ou chambre 3",phWardCode:"ex. ORTH-1",phWardName:"ex. Service d'orthopédie",
  until:"Fin d'accès (facultatif — laisser vide pour permanent)",
  badUntil:"La fin doit être dans le futur.",
  bedSection:"Ajouter un lit au service sélectionné",
  grantSection:"Donner accès à ce service",
  privilege:"Ce qui est permis",
  needStaff:"Choisissez un membre du personnel dans la liste.",
  grant:"Accorder l'accès",
  grantHint:"Sauf si l'hôpital exige du personnel désigné, toute personne autorisée à attribuer les lits peut déjà placer des patients dans chaque service. Révoquer un droit arrête cette personne dans ce service. Une autre personne doit accorder le vôtre.",
  registryTitle:"Personnel ayant accès à ce service",
  noGrants:"Aucun accès nominatif pour ce service.",
  permanent:"Permanent (service d'affectation)",
  revoke:"Révoquer",
  readOnlyNotice:"Lecture seule. Le responsable du service ou le cadre infirmier ajoute les services et les lits et donne les accès.",
  colStaff:"Personnel",
  colPrivilege:"Droit",
  colExpiry:"Validité",
  colAction:"Action",
  idle:"Aucune modification envoyée.",
  saving:"Envoi…",
  done:"Enregistré.",
  revoked:"Accès au service révoqué.",
  exists:"Ce droit est déjà accordé. Rien n'a été modifié.",
  signin:"Connexion hospitalière requise.",
  denied:"Votre rôle ne permet pas de gérer ce service.",
  conflict:"Refusé : l'enregistrement est en conflit avec l'état actuel.",
  invalid:"Vérifiez les valeurs saisies.",
  unavailable:"Service indisponible. Rien n'a été modifié.",lost:answerLostText("fr"),
  priv_ADMIT:"Admission patients",
  priv_TRANSFER:"Transfert de lits",
  priv_DISCHARGE:"Autorisation de sortie",
 },
} as const;

/** The create-ward body: code and name, plus the ward number, floor and wing only when typed. Exported for tests. */
export function newWardBody(v:{code:string;name:string;wardNumber:string;floor:string;wing:string}){
 const body:Record<string,string>={code:v.code,name:v.name.trim()};
 for(const k of ["wardNumber","floor","wing"] as const){const s=v[k].trim();if(s)body[k]=s;}
 return body;
}

const failure=(status:number):Phase=>status===401?"signin":status===403||status===404?"denied":status===409?"conflict":status===400||status===422?"invalid":"unavailable";

export function WardAdminPanel({lang,ward,wardName:chosenName,onCreated,onChanged,onManage}:{lang:Locale;ward:string;/** Name of the chosen ward, shown where a bed is added to it. */wardName?:string;/** Opens the ward that was just made. */onCreated?:(wardId:string)=>Promise<void>;onChanged:()=>Promise<void>;/** Told whether this person may change the ward, so a page can offer its shortcut. */onManage?:(may:boolean)=>void}){
 const t=dict[lang];
 const [code,setCode]=useState("");
 const [staff,setStaff]=useState(""),[privilege,setPrivilege]=useState<typeof PRIVILEGES[number]>(PRIVILEGES[0]);
 const people=useStaffNames();
 const [wardCode,setWardCode]=useState(""),[wardName,setWardName]=useState(""),[wardNumber,setWardNumber]=useState(""),[wardFloor,setWardFloor]=useState(""),[wardWing,setWardWing]=useState("");
 const [until,setUntil]=useState("");
 const [phase,setPhase]=useState<Phase>("idle"),[created,setCreated]=useState("");
 const [stale,setStale]=useState(false);
 const [grants,setGrants]=useState<StaffGrant[]>([]);
 const [canManage,setCanManage]=useState<boolean|null>(null);
 /** The form open in front of the panel: add a bed, give someone access to the ward, or a new ward. Opened from the head of the panel. */
 const [form,setForm]=useState<null|"bed"|"grant"|"ward">(null);
 const openForm=(next:"bed"|"grant"|"ward")=>{setPhase("idle");setStale(false);setForm(next);};

 const loadGrants=useCallback(async()=>{
  if(!ward){setGrants([]);return;}
  try{
   const r=await fetch("/api/clinical/adt/wards/"+ward+"/staff-grants",{method:"GET",credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
   if(r.ok){
    const data=await r.json() as {canManage?:boolean;grants?:StaffGrant[]};
    setCanManage(Boolean(data.canManage));onManage?.(Boolean(data.canManage));
    // The service also lists the rights that were taken away; they are history, not access.
    setGrants(Array.isArray(data.grants)?data.grants.filter(g=>!g.revokedAt):[]);
   }else if(r.status===403||r.status===404){
    setCanManage(false);onManage?.(false);
    setGrants([]);
   }
  }catch{/* keep prior state */}
 },[ward]);

 useEffect(()=>{void loadGrants();},[loadGrants]);
 /** SY-14: a 409 or 412 means the ward, bed or grant list moved on. Reload what is shown; a stale version gets the shared banner. */
 const refused=async(status:number,code?:string|null):Promise<Phase>=>{
  if(status===409||status===412){
   await Promise.all([onChanged(),loadGrants()]);
   if(isStale(status,code)){setStale(true);return "idle";}
  }
  // Sent, and no usable answer: "Nothing was changed" would be a guess. A right, a ward or a bed is not made twice by a second press.
  return mayBeSaved({status,code:code??""})?"lost":failure(status);
 };

 const busy=phase==="saving";
 const CODE=/^[A-Z0-9][A-Z0-9_-]{0,31}$/;
 const wardWhy=CODE.test(wardCode)&&wardName.trim()?"":t.needWardFields;
 const createWhy=!ward?t.needWard:CODE.test(code)?"":t.needCode;
 const grantWhy=!ward?t.needWard:!uuid.test(staff)?t.needStaff:until&&!(Date.parse(until)>Date.now())?t.badUntil:"";

 /** A person whose name is not in the staff list is said in words, never as a piece of an internal number. */
 const named=(id:string)=>!!colleague(people,id);
 const privLabel=(p:string)=>{
  const k=`priv_${p}` as keyof typeof t;
  return k in t?String(t[k]):stateLabel(p,lang);
 };

 /** Ward number, floor and wing are sent only when typed (V482): nothing is filled in for the hospital. The round frequency is not set
  *  here: it is proposed and confirmed by two people in the ward setup below. */
 const createWard=async()=>{
  if(busy||wardWhy)return;setPhase("saving");setStale(false);
  // One Idempotency-Key per intent (same inputs): a retry after a lost answer replays the creation instead of making a second ward.
  const body=newWardBody({code:wardCode,name:wardName,wardNumber,floor:wardFloor,wing:wardWing});
  const intent=requestIntent("POST","beds/ward",body);
  const r=await bff<{wardId:string}>("beds","POST","ward",{body,idempotencyKey:clientIntents.id(intent)});
  clientIntents.settle(intent,r.status);
  if(!r.ok){setPhase(await refused(r.status,r.error));return;}
  setWardCode("");setWardName("");setWardNumber("");setWardFloor("");setWardWing("");setPhase("done");setForm(null);await onChanged();
  // The new ward becomes the chosen one: the beds added next belong to it, not to the ward that was open before.
  if(typeof r.data?.wardId==="string")await onCreated?.(r.data.wardId);
 };

 const create=async()=>{
  if(busy||createWhy)return;setPhase("saving");setStale(false);
  const intent=requestIntent("POST","beds/bed/"+ward,{code});
  const r=await bff<{bedId:string}>("beds","POST","bed/"+ward,{body:{code},idempotencyKey:clientIntents.id(intent)});
  clientIntents.settle(intent,r.status);
  if(!r.ok){setPhase(await refused(r.status,r.error));return;}
  if(typeof r.data?.bedId!=="string"||!r.data.bedId){setPhase("lost");await onChanged();return;}
  setCreated(r.data.bedId);setCode("");setPhase("done");setForm(null);await onChanged();
 };

 const grant=async()=>{
  if(busy||grantWhy)return;setPhase("saving");setStale(false);
  try{
   const payload:Record<string,string>={staffId:staff.toLowerCase(),privilege};
   if(until)payload.validUntil=new Date(until).toISOString();
   const r=await fetch("/api/clinical/adt/wards/"+ward+"/staff-grants",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(payload)});
   const code=r.ok?null:await r.clone().json().then((b:{error?:unknown;code?:unknown})=>typeof b?.error==="string"?b.error:typeof b?.code==="string"?b.code:null).catch(()=>null);
   const nextPhase=r.status===200?"done":r.status===409&&!isStale(409,code)?"exists":await refused(r.status,code);
   setPhase(nextPhase);
   if(r.status===200){setStaff("");setUntil("");setForm(null);await loadGrants();}
  }catch{setPhase("lost");}
 };

 const revoke=async(grantId:string)=>{
  if(busy||!ward)return;setPhase("saving");setStale(false);
  try{
   const r=await fetch("/api/clinical/adt/wards/"+ward+"/staff-grants",{method:"DELETE",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({grantId})});
   // A grant someone else already revoked or changed: the list is reloaded and the banner says so.
   const code=r.ok?null:await r.clone().json().then((b:{error?:unknown;code?:unknown})=>typeof b?.error==="string"?b.error:typeof b?.code==="string"?b.code:null).catch(()=>null);
   setPhase(r.status===200?"revoked":await refused(r.status,r.status===409?code??"conflict":code));
   if(r.status===200)await loadGrants();
  }catch{setPhase("lost");}
 };

 /** What a refused or lost save says, inside the form that is open in front. */
 const said=<><StaleBanner lang={lang} show={stale}/>{phase!=="idle"&&phase!=="saving"&&phase!=="done"&&<p className="fnote" role="alert">{t[phase]}</p>}</>;
 return <section className={"cx-card "+bb.wardAdmin} aria-label={t.title}>
  <div className={bb.barHeader}>
   <h2><ShieldCheck size={18} aria-hidden="true" style={{verticalAlign:"text-bottom",marginInlineEnd:8}}/>{t.title}</h2>
   {/* The actions of the panel: in its head, above the list. Each form opens in front; none stands under the list. */}
   {canManage!==false&&<div className="button-row" data-head-actions="">
    <HeadAction primary hook="ward-add-bed" label={t.addBed} icon={Plus} onClick={()=>openForm("bed")}/>
    <HeadAction hook="ward-give-access" label={t.giveAccess} icon={UserCheck} onClick={()=>openForm("grant")}/>
    <HeadAction hook="ward-new" label={t.newWard} icon={Building2} onClick={()=>openForm("ward")}/>
   </div>}
  </div>

  {/* Active Ward Staff & Cross-Ward Float-Pass Registry (visible to authorized ward readers; revocable only by bed:manage) */}
  {/* Only who manages wards is given this list: for everybody else it is left out, never shown as empty. */}
  {ward&&canManage!==false&&<div className={bb.grantsBlock}>
   <h3 className={bb.subHeading}>{t.registryTitle}</h3>
   {grants.length>0&&<div className="button-row"><PrintRowsButton lang={lang} make={()=>({title:t.registryTitle,cols:[t.colStaff,t.colPrivilege,t.colExpiry],
    rows:grants.map(g=>[{text:named(g.staffId)?staffName(people,g.staffId,lang):lang==="fr"?"Nom non connu":"Name not known",strong:true},privLabel(g.privilege),g.validUntil?showTime(g.validUntil):t.permanent])})}/></div>}
   {!grants.length?<p className="fnote" role="status">{t.noGrants}</p>:<div className="cx-tb">
    <table className="list-rows">
     <thead>
      <tr>
       <th>{t.colStaff}</th>
       <th>{t.colPrivilege}</th>
       <th>{t.colExpiry}</th>
       {canManage&&<th>{t.colAction}</th>}
      </tr>
     </thead>
     <tbody>
      {grants.map(g=><tr key={g.grantId}>
       <td data-label={t.colStaff}><strong>{named(g.staffId)?staffName(people,g.staffId,lang):lang==="fr"?"Nom non connu":"Name not known"}</strong></td>
       <td data-label={t.colPrivilege}>{privLabel(g.privilege)}</td>
       <td data-label={t.colExpiry}>{g.validUntil?showTime(g.validUntil):t.permanent}</td>
       {canManage&&<td data-action="">
        <button type="button" className={act.secondary+" button "+bb.revokeBtn} disabled={busy} onClick={()=>void revoke(g.grantId)}>
         <Trash2 size={14} aria-hidden="true"/><span>{t.revoke}</span>
        </button>
       </td>}
      </tr>)}
     </tbody>
    </table>
   </div>}
  </div>}

  {canManage===false?<p className={bb.readOnlyGuard} role="note">
   <Lock size={16} aria-hidden="true"/>
   <span>{t.readOnlyNotice}</span>
  </p>:<>
   <InFrontDialog open={form==="grant"} onClose={()=>setForm(null)} title={t.grantSection} icon={UserCheck} lang={lang} busy={busy}>
   {form==="grant"&&said}
   <RequiredNote lang={lang}/>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void grant();}}>
    <FormSection legend={t.grantSection} columns={2}>
     <StaffPicker id="wa-staff" accountOnly label={t.staff} lang={lang} required hint={t.staffHint} value={staff} onChange={v=>setStaff(v.trim())}/>
     <Field label={t.privilege} lang={lang} required><select id="wa-priv" value={privilege} onChange={e=>setPrivilege(e.target.value as typeof PRIVILEGES[number])}>{PRIVILEGES.map(p=><option key={p} value={p}>{privLabel(p)}</option>)}</select></Field>
     <Field label={t.until} lang={lang}><FacilityDateTimeInput id="wa-until" lang={lang} value={until} onChange={setUntil}/></Field>
    </FormSection>
    <p className="fnote">{t.grantHint}</p>
    <div className="cx-row"><button className="button-primary" type="submit" disabled={busy||Boolean(grantWhy)} aria-describedby={grantWhy?"wa-grant-why":undefined}><UserCheck aria-hidden="true"/>{t.grant}</button></div>
    {grantWhy&&<small id="wa-grant-why">{grantWhy}</small>}
   </form>
   </InFrontDialog>

   <InFrontDialog open={form==="bed"} onClose={()=>setForm(null)} title={t.bedSection+(chosenName?": "+chosenName:"")} icon={Plus} lang={lang} busy={busy}>
   {form==="bed"&&said}
   <RequiredNote lang={lang}/>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void create();}}>
    <FormSection legend={t.bedSection+(chosenName?": "+chosenName:"")} columns={2}>
     <Field label={t.code} lang={lang} required hint={t.codeHint}><input id="wa-code" value={code} maxLength={32} spellCheck={false} autoComplete="off" onChange={e=>setCode(e.target.value.toUpperCase())} placeholder={t.phCode}/></Field>
    </FormSection>
    <div className="cx-row"><button className="button-primary" type="submit" disabled={busy||Boolean(createWhy)} aria-describedby={createWhy?"wa-create-why":undefined}><Plus aria-hidden="true"/>{t.create}</button></div>
    {createWhy&&<small id="wa-create-why">{createWhy}</small>}
   </form>
   </InFrontDialog>

   <InFrontDialog open={form==="ward"} onClose={()=>setForm(null)} title={t.newWard} icon={Building2} lang={lang} busy={busy}>
   {form==="ward"&&said}
   <RequiredNote lang={lang}/>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void createWard();}}>
    <FormSection legend={t.newWard} columns={2}>
     <Field label={t.wardCode} lang={lang} required hint={t.codeHint}><input id="wa-ward-code" value={wardCode} maxLength={32} spellCheck={false} autoComplete="off" onChange={e=>setWardCode(e.target.value.toUpperCase())} placeholder={t.phWardCode}/></Field>
     <Field label={t.wardName} lang={lang} required><input id="wa-ward-name" value={wardName} maxLength={120} autoComplete="off" onChange={e=>setWardName(e.target.value)} placeholder={t.phWardName}/></Field>
     <Field label={t.wardNumber} lang={lang}><input id="wa-ward-number" value={wardNumber} maxLength={16} autoComplete="off" onChange={e=>setWardNumber(e.target.value)}/></Field>
     <Field label={t.wardFloor} lang={lang}><input id="wa-ward-floor" value={wardFloor} maxLength={40} onChange={e=>setWardFloor(e.target.value)}/></Field>
     <Field label={t.wardWing} lang={lang}><input id="wa-ward-wing" value={wardWing} maxLength={60} onChange={e=>setWardWing(e.target.value)}/></Field>
    </FormSection>
    <div className="cx-row"><button className="button-primary" type="submit" disabled={busy||Boolean(wardWhy)} aria-describedby={wardWhy?"wa-ward-why":undefined}><Building2 aria-hidden="true"/>{t.addWard}</button></div>
    {wardWhy&&<small id="wa-ward-why">{wardWhy}</small>}
   </form>
   </InFrontDialog>
  </>}

  {ward&&<WardSetupPanel lang={lang} ward={ward} onChanged={onChanged}/>}
  <StaleBanner lang={lang} show={stale&&!form}/>
  <div role="status" aria-live="polite" data-ward-admin-status={phase}>{t[phase]}{created&&phase==="done"&&<span data-created-bed={created}/>}</div>
 </section>;
}
