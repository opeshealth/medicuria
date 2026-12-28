"use client";
/** Hospital settings, consultation points: the rooms and desks where patients queue, their staff, door place and QR poster. Calls the consultation
 * administration through lib/consultation/admin. The service refuses anybody who may not manage points. */
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import {clientIntents,requestIntent} from "../../lib/uuid";
import {Ban,Check,Plus,QrCode,RefreshCw,RotateCw,Save,UserMinus,UserPlus,X} from "lucide-react";
import {useCallback,useEffect,useRef,useState,type FormEvent,type ReactNode} from "react";
import qrcode from "qrcode-generator";
import {csrfHeader} from "../../lib/clinical-bff";
import {answerLostText} from "../../lib/clinical/server-message";
import {mayBeSaved} from "../../lib/answer-lost";
import {badField,checkInUrl,readPoints,request,POINTS_BASE,ROLES,STAFF_PATH,type Draft,type Point,type PointRole,type Points,type Practitioner} from "../../lib/consultation/admin";
import {assignPerson,staffCandidates,type Candidate,type RegisterEntry} from "../../lib/consultation/staff-candidates";
import {readAccounts} from "../../lib/identity-and-access/staff-accounts";
import {clinical,SigningError} from "../../lib/signing/client";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {CheckField,Field,FormActions,FormError,FormSection,InFrontDialog,InFrontDisclosure,RequiredNote,useInFrontClose} from "../dashboards/kit";
import actions from "../shared-pickers/actions.module.css";
import styles from "./consultation.module.css";
import {PointDoor,usePointPlace} from "./PointDoor";
import {PointPosters} from "./PointPosters";
import {departmentName} from "../../lib/service-names";

type Lang="en"|"fr";
const TEXT={
 en:{title:"Consultation points",intro:"Patients scan the QR code of a point to join its queue after they sign in. The code identifies the point only.",loading:"Loading consultation points",
  denied:"Your role cannot view consultation points.",failed:"Consultation points could not be loaded.",retry:"Try again",refresh:"Refresh",none:"No consultation point has been created.",readOnly:"Your role can view these points, not change them.",
  create:"New consultation point",edit:"Edit point",details:"Point details",code:"Code",codeHint:"2 to 40 capital letters, digits or underscores, starting with a letter. It cannot be changed later.",
  nameEn:"Name in English",nameFr:"Name in French",department:"Department",active:"Active (patients can be queued here)",inactive:"Inactive",isActive:"Active",
  add:"Create point",save:"Save changes",deactivate:"Deactivate",reactivate:"Reactivate",cancel:"Cancel",confirm:"Confirm",
  stopAsk:"Deactivate this point? New patients can no longer be queued here.",rotateAsk:"Replace the QR code? Every printed copy of the old code stops working.",removeAsk:"Remove this person from the point?",
  staff:"Assigned staff",noStaff:"Nobody is assigned yet.",role:"Role",person:"Staff member",choose:"Select",assign:"Assign",remove:"Remove",
  DOCTOR:"Doctor",NURSE:"Assisting nurse",TRIAGE_OFFICER:"Triage officer",
  staffDenied:"Your role cannot read the practitioner register, so staff cannot be assigned here.",staffFailed:"The practitioner register could not be loaded.",staffNone:"Nobody can be chosen yet: no approved account has a clinical job. Create the person's account, have it approved, then come back here.",
  staffNoneRegister:"The practitioner register is empty, and your role cannot see staff accounts. Ask the administrator to assign the first person here.",
  accountsFailed:"Staff accounts could not be read. Only people already in the practitioner register are listed.",openAccounts:"Open staff accounts",
  registerNote:"Assigning a person also writes their name and profession in the practitioner register. This is not a licence and gives no right: licences and authorisations are recorded separately.",openRegister:"Open licences and authorisations",
  selfRefused:"You cannot enter yourself in the practitioner register. Another person must do it.",notRegistered:"This person could not be entered in the practitioner register, so nobody was assigned. You can try again.",
  qr:"QR code",qrImage:"Check-in QR code",print:"Poster and door card",inactivePrint:"This point is inactive. Reactivate it before printing its poster and door card.",rotate:"Replace QR code",noQr:"The QR code is not available to your role.",noOrigin:"The web address of this system is not configured, so no QR code can be made.",
  noName:"The hospital name is not set in Hospital settings. The poster would print without it.",printFailed:"Printing did not start. Try again.",
  scan:"Scan to join the queue for this consultation point. You will be asked to sign in.",saved:"Saved.",
  badCode:"Check the code format.",badName:"Enter a name of 1 to 80 characters without < or >.",badDepartment:"Use at most 80 characters without < or >.",
  code_in_use:"Another point already uses this code.",stale_revision:"Another person changed this point. The latest values are shown; check them and try again.",forbidden:"Your role cannot do this.",error:"Not saved. You can try again."},
 fr:{title:"Points de consultation",intro:"Les patients scannent le code QR d’un point pour rejoindre sa file après s’être connectés. Le code désigne uniquement le point.",loading:"Chargement des points de consultation",
  denied:"Votre rôle ne permet pas de voir les points de consultation.",failed:"Les points de consultation n’ont pas pu être chargés.",retry:"Réessayer",refresh:"Actualiser",none:"Aucun point de consultation n’a été créé.",readOnly:"Votre rôle permet de voir ces points, pas de les modifier.",
  create:"Nouveau point de consultation",edit:"Modifier le point",details:"Détails du point",code:"Code",codeHint:"2 à 40 majuscules, chiffres ou tirets bas, en commençant par une lettre. Il ne pourra plus être modifié.",
  nameEn:"Nom en anglais",nameFr:"Nom en français",department:"Département",active:"Actif (des patients peuvent y être mis en file)",inactive:"Inactif",isActive:"Actif",
  add:"Créer le point",save:"Enregistrer",deactivate:"Désactiver",reactivate:"Réactiver",cancel:"Annuler",confirm:"Confirmer",
  stopAsk:"Désactiver ce point ? Aucun nouveau patient ne pourra y être mis en file.",rotateAsk:"Remplacer le code QR ? Toutes les copies imprimées de l’ancien code cessent de fonctionner.",removeAsk:"Retirer cette personne du point ?",
  staff:"Personnel affecté",noStaff:"Personne n’est encore affecté.",role:"Fonction",person:"Membre du personnel",choose:"Choisir",assign:"Affecter",remove:"Retirer",
  DOCTOR:"Médecin",NURSE:"Infirmier ou infirmière assistant(e)",TRIAGE_OFFICER:"Agent de triage",
  staffDenied:"Votre rôle ne permet pas de lire le registre des praticiens ; aucune affectation n’est possible ici.",staffFailed:"Le registre des praticiens n’a pas pu être chargé.",staffNone:"Personne ne peut encore être choisi : aucun compte approuvé n’a de poste clinique. Créez le compte de la personne, faites-le approuver, puis revenez ici.",
  staffNoneRegister:"Le registre des praticiens est vide et votre rôle ne permet pas de voir les comptes du personnel. Demandez à l’administrateur d’affecter ici la première personne.",
  accountsFailed:"Les comptes du personnel n’ont pas pu être lus. Seules les personnes déjà inscrites au registre des praticiens sont proposées.",openAccounts:"Ouvrir les comptes du personnel",
  registerNote:"L’affectation inscrit aussi le nom et la profession de la personne au registre des praticiens. Ce n’est pas une autorisation d’exercer et cela ne donne aucun droit : les diplômes et autorisations s’enregistrent à part.",openRegister:"Ouvrir les diplômes et autorisations",
  selfRefused:"Vous ne pouvez pas vous inscrire vous-même au registre des praticiens. Une autre personne doit le faire.",notRegistered:"Cette personne n’a pas pu être inscrite au registre des praticiens ; personne n’a été affecté. Vous pouvez réessayer.",
  qr:"Code QR",qrImage:"Code QR d’enregistrement",print:"Affiche et carte de porte",inactivePrint:"Ce point est inactif. Réactivez-le avant d’imprimer son affiche et sa carte de porte.",rotate:"Remplacer le code QR",noQr:"Le code QR n’est pas accessible à votre rôle.",noOrigin:"L’adresse web de ce système n’est pas configurée : aucun code QR ne peut être créé.",
  noName:"Le nom de l’hôpital n’est pas renseigné dans les paramètres. L’affiche serait imprimée sans lui.",printFailed:"L’impression n’a pas démarré. Réessayez.",
  scan:"Scannez pour rejoindre la file de ce point de consultation. Une connexion vous sera demandée.",saved:"Enregistré.",
  badCode:"Vérifiez le format du code.",badName:"Saisissez un nom de 1 à 80 caractères sans < ni >.",badDepartment:"80 caractères au maximum, sans < ni >.",
  code_in_use:"Un autre point utilise déjà ce code.",stale_revision:"Une autre personne a modifié ce point. Les valeurs à jour sont affichées ; vérifiez puis réessayez.",forbidden:"Votre rôle ne permet pas cette action.",error:"Non enregistré. Vous pouvez réessayer."}
} as const;
type T=(typeof TEXT)[Lang];
type Send=(path:string,body:unknown)=>Promise<string|null>;
const secondary=actions.secondary+" secondary";
type Staff={list:Candidate[];state:"loading"|"ready"|"denied"|"failed";/** The staff accounts beside the register: read, not this role's to read, or unreadable. */accounts:"ready"|"denied"|"failed"};
/** The register entry of a person who has none. The service keeps it once, audits it and refuses an entry for oneself. Gives the refusal code, or null. */
async function register(entry:RegisterEntry):Promise<string|null>{
 const intent=requestIntent("POST","register/new",entry);
 try{await clinical("register/new",{commandId:clientIntents.id(intent),...entry});clientIntents.settle(intent,201);return null;}
 catch(e){const status=e instanceof SigningError?e.status:0;clientIntents.settle(intent,status);return e instanceof SigningError&&status>0?e.message:"unavailable";}
}
// Used after a save only: without a usable answer it may be saved, and the same press repeats the same key.
const problem=(t:T,status:number,code:string)=>mayBeSaved({status,code})?answerLostText(t===TEXT.fr?"fr":"en"):code==="code_in_use"?t.code_in_use:code==="stale_revision"?t.stale_revision:status===401||status===403?t.forbidden:t.error;

/** M29-S01: the administrator creates consultation points, assigns their staff and prints their QR codes. */
export function ConsultationPoints({locale,departments=[]}:{locale:Lang;departments?:string[]}){
 const t=TEXT[locale];
 const [view,setView]=useState<Points|null>(null);
 const [failure,setFailure]=useState<"denied"|"failed"|null>(null);
 const [staff,setStaff]=useState<Staff>({list:[],state:"loading",accounts:"ready"});
 const [origin,setOrigin]=useState<string|null>(null);
 const load=useCallback(async()=>{
  const r=await request<Points>(POINTS_BASE+"/points");
  const read=r.ok?readPoints(r.data):null;
  if(read){setView(read);setFailure(null);}
  else{setView(null);setFailure(!r.ok&&(r.status===401||r.status===403)?"denied":"failed");}
 },[]);
 const canManage=view?.canManage===true;
 useEffect(()=>{void load();},[load]);
 // The people to choose from: the register, and approved accounts with a clinical job that are not in it yet.
 const loadStaff=useCallback(async(live:()=>boolean=()=>true)=>{
  const [r,a]=await Promise.all([request<{practitioners:Practitioner[]}>(STAFF_PATH),readAccounts()]);
  if(!live())return;
  const accounts=a.ok&&Array.isArray(a.data.accounts)?a.data.accounts:null;
  setStaff(r.ok&&Array.isArray(r.data.practitioners)?{list:staffCandidates(r.data.practitioners,accounts??[],locale),state:"ready",accounts:accounts?"ready":!a.ok&&(a.status===401||a.status===403)?"denied":"failed"}
   :{list:[],state:!r.ok&&(r.status===401||r.status===403)?"denied":"failed",accounts:"ready"});
 },[locale]);
 useEffect(()=>{if(!canManage)return;let live=true;void loadStaff(()=>live);return()=>{live=false;};},[canManage,loadStaff]);
 useEffect(()=>{if(!canManage)return;let live=true;void request<{origin:string}>("/api/consultation/web-origin").then(o=>{if(live)setOrigin(o.ok?o.data.origin:null);});return()=>{live=false;};},[canManage]);
 /** One change. The list is read again afterwards, so a stale revision shows the latest values. Gives the message, or null when done. */
 // One Idempotency-Key per intent (path + inputs): a retry after a lost or 5xx answer replays, so a point is never created twice.
 const send:Send=async(path,body)=>{
  const intent=requestIntent("POST",POINTS_BASE+path,body);
  const r=await request(POINTS_BASE+path,{body,headers:{...csrfHeader(),"Idempotency-Key":clientIntents.id(intent)}});
  clientIntents.settle(intent,r.ok?200:r.status);
  await load();
  return r.ok?null:problem(t,r.status,r.code);
 };
 return <section className={styles.panel} aria-labelledby="consultation-heading">
  <div className={styles.head}><h2 id="consultation-heading">{t.title}</h2>
   <button type="button" className={secondary} onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  <p>{t.intro}</p>
  <datalist id="consultation-departments">{departments.map(d=><option key={d} value={d}/>)}</datalist>
  {failure==="denied"&&<p role="alert">{t.denied}</p>}
  {failure==="failed"&&<p role="alert">{t.failed} <button type="button" className={secondary} onClick={()=>void load()}><RotateCw aria-hidden="true"/>{t.retry}</button></p>}
  {!failure&&!view&&<p role="status">{t.loading}…</p>}
  {view&&<>
   {!view.canManage&&<p>{t.readOnly}</p>}
   {view.canManage&&<InFrontDisclosure label={t.create} icon={Plus} variant="primary" title={t.create} lang={locale}><PointForm lang={locale} send={send}/></InFrontDisclosure>}
   {view.points.length===0?<p>{t.none}</p>:<ul className={styles.list}>{view.points.map(p=><li key={p.pointId} className={styles.card}>
    <PointCard point={p} lang={locale} canManage={view.canManage} send={send} staff={staff} onRegistered={loadStaff} origin={origin}/></li>)}</ul>}
  </>}
 </section>;
}

/** Creates or edits one point. The code is fixed once the point exists, because printed posters and queues use it. */
function PointForm({lang,send,point}:{lang:Lang;send:Send;point?:Point}){
 const t=TEXT[lang];
 const empty:Draft={code:"",nameEn:"",nameFr:"",department:""};
 const [d,setD]=useState<Draft>(point?{code:point.code,nameEn:point.nameEn,nameFr:point.nameFr,department:point.department}:empty);
 const [active,setActive]=useState(point?.active??true);
 const [bad,setBad]=useState<keyof Draft|null>(null);
 const [message,setMessage]=useState(""),[done,setDone]=useState(false),[busy,setBusy]=useState(false);
 const {close}=useInFrontClose();
 const set=(k:keyof Draft,v:string)=>{setD(o=>({...o,[k]:v}));setDone(false);};
 const submit=async(e:FormEvent)=>{
  e.preventDefault();
  const field=badField(d,!point);setBad(field);setMessage("");setDone(false);
  if(field||busy)return;
  setBusy(true);
  const names={nameEn:d.nameEn.trim(),nameFr:d.nameFr.trim(),department:d.department.trim()};
  const refused=await send(point?"/points/"+point.pointId:"/points",point?{expectedRevision:point.revision,...names,active}:{code:d.code,...names});
  setBusy(false);
  // Saved: close the dialog; the list behind it has been read again and shows the change.
  if(refused)setMessage(refused);else{setDone(true);if(!point)setD(empty);close();}
 };
 return <form className="form-stack" noValidate onSubmit={e=>void submit(e)}>
  <RequiredNote lang={lang}/>
  <FormSection legend={t.details} columns={2}>
   {!point&&<Field label={t.code} lang={lang} required hint={t.codeHint} error={bad==="code"?t.badCode:null}><input value={d.code} maxLength={40} autoComplete="off" onChange={e=>set("code",e.target.value.toUpperCase())}/></Field>}
   <Field label={t.department} lang={lang} error={bad==="department"?t.badDepartment:null}><input value={d.department} maxLength={80} list="consultation-departments" autoComplete="off" onChange={e=>set("department",e.target.value)}/></Field>
   <Field label={t.nameEn} lang={lang} required error={bad==="nameEn"?t.badName:null}><input value={d.nameEn} maxLength={80} autoComplete="off" onChange={e=>set("nameEn",e.target.value)}/></Field>
   <Field label={t.nameFr} lang={lang} required error={bad==="nameFr"?t.badName:null}><input value={d.nameFr} maxLength={80} autoComplete="off" onChange={e=>set("nameFr",e.target.value)}/></Field>
   {point&&<CheckField label={t.active} lang={lang} checked={active} onChange={v=>{setActive(v);setDone(false);}}/>}
  </FormSection>
  <FormError message={message}/>
  {done&&<p role="status">{t.saved}</p>}
  <FormActions primary={point?t.save:t.add} icon={point?<Save aria-hidden="true"/>:<Plus aria-hidden="true"/>} busy={busy}/>
 </form>;
}

type Ask={text:string;path:string;body:unknown};
/** One point with its staff, place, poster and QR code. The code can be renewed; the old poster then stops working. */
function PointCard({point:p,lang,canManage,send,staff,onRegistered,origin}:{point:Point;lang:Lang;canManage:boolean;send:Send;staff:Staff;onRegistered:()=>Promise<void>;origin:string|null}){
 const t=TEXT[lang];
 const [ask,setAsk]=useState<Ask|null>(null);
 const askCancel=useRef<HTMLButtonElement>(null);
 const [role,setRole]=useState<PointRole|"">(""),[person,setPerson]=useState("");
 const [message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const run=async(path:string,body:unknown)=>{
  if(busy)return;
  setBusy(true);setMessage("");
  const refused=await send(path,body);
  setBusy(false);setAsk(null);
  if(refused)setMessage(refused);else setPerson("");
 };
 const base="/points/"+p.pointId;
 const name=lang==="fr"?p.nameFr:p.nameEn;
 const picked=staff.list.find(s=>s.id===person);
 const assign=async(who:Candidate,as:PointRole)=>{
  if(busy)return;
  setBusy(true);setMessage("");
  let entry=true;   // false once the register refused: the message is then about the entry, not the room
  const refused=await assignPerson(who,async e=>{const code=await register(e);entry=!code||code==="conflict";return code;},()=>send(base+"/staff",{staffId:who.id,role:as,displayName:who.name}));
  if(!who.registered&&entry)await onRegistered();
  setBusy(false);
  if(!refused){setPerson("");return;}
  setMessage(entry?refused:refused==="self_record_refused"?t.selfRefused:refused==="permission_denied"||refused==="forbidden"?t.forbidden:t.notRegistered);
 };
 return <>
  <div className={styles.head}><h3>{name}</h3><span>{p.active?t.isActive:t.inactive}</span></div>
  <p>{[p.code,p.department,lang==="fr"?p.nameEn:p.nameFr].filter(Boolean).join(" · ")}</p>
  <h4>{t.staff}</h4>
  {p.staff.length===0?<p>{t.noStaff}</p>:<ul className={styles.staff}>{p.staff.map(s=><li key={s.role+s.staffId}>
   <span><strong>{s.displayName}</strong> · {t[s.role]??""}</span>
   {canManage&&<button type="button" className={secondary} disabled={busy} aria-label={t.remove+": "+s.displayName+", "+(t[s.role]??"")}
    onClick={()=>setAsk({text:t.removeAsk+" "+s.displayName,path:base+"/staff-removal",body:{staffId:s.staffId,role:s.role}})}><UserMinus aria-hidden="true"/>{t.remove}</button>}
  </li>)}</ul>}
  {canManage&&<>
   {staff.state==="denied"&&<p role="alert">{t.staffDenied}</p>}
   {staff.state==="failed"&&<p role="alert">{t.staffFailed}</p>}
   {staff.state==="ready"&&staff.list.length===0&&<p>{staff.accounts==="denied"?t.staffNoneRegister:staff.accounts==="failed"?t.accountsFailed:<>{t.staffNone} <Link href={screenPath("M33-S01")}>{t.openAccounts}</Link></>}</p>}
   {staff.state==="ready"&&staff.list.length>0&&<form noValidate className={styles.assign} onSubmit={e=>{e.preventDefault();if(role&&picked)void assign(picked,role);}}>
    <Field label={t.role} lang={lang} required><select value={role} onChange={e=>setRole(e.target.value as PointRole|"")}><option value="">{t.choose}</option>{ROLES.map(r=><option key={r} value={r}>{t[r]}</option>)}</select></Field>
    <Field label={t.person} lang={lang} required><select value={person} onChange={e=>setPerson(e.target.value)}><option value="">{t.choose}</option>{staff.list.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>
    <button type="submit" className={secondary} disabled={busy||!role||!picked}><UserPlus aria-hidden="true"/>{t.assign}</button>
   </form>}
   {staff.state==="ready"&&staff.list.length>0&&<>
    {staff.accounts==="failed"&&<p role="status">{t.accountsFailed}</p>}
    <p className="form-note">{t.registerNote}{staff.accounts!=="denied"&&<> <Link href={screenPath("M33-S04")}>{t.openRegister}</Link></>}</p></>}
   <QrBlock point={p} lang={lang} origin={origin} onRotate={()=>setAsk({text:t.rotateAsk,path:base+"/qr-token",body:{expectedRevision:p.revision}})}/>
   <PointDoor pointId={p.pointId} revision={p.revision} lang={lang} send={send}/>
   <InFrontDisclosure label={t.edit} icon={Save} title={t.edit+" · "+(lang==="fr"?p.nameFr:p.nameEn)} lang={lang}><PointForm key={p.revision} lang={lang} send={send} point={p}/></InFrontDisclosure>
   <div className={styles.actions}>
    <button type="button" className={secondary} disabled={busy} onClick={()=>{
     const body={expectedRevision:p.revision,nameEn:p.nameEn,nameFr:p.nameFr,department:p.department,active:!p.active};
     if(p.active)setAsk({text:t.stopAsk,path:base,body});else void run(base,body);
    }}>{p.active?<Ban aria-hidden="true"/>:<Check aria-hidden="true"/>}{p.active?t.deactivate:t.reactivate}</button>
   </div>
  </>}
  <InFrontDialog open={ask!==null} onClose={()=>setAsk(null)} title={t.confirm} size="simple" lang={lang} busy={busy} initialFocus={askCancel}
   footer={<><button ref={askCancel} type="button" className={secondary} disabled={busy} onClick={()=>setAsk(null)}><X aria-hidden="true"/>{t.cancel}</button>
    <button type="button" disabled={busy} onClick={()=>{if(ask)void run(ask.path,ask.body);}}><Check aria-hidden="true"/>{t.confirm}</button></>}>
   <p>{ask?.text}</p>
  </InFrontDialog>
  <FormError message={message}/>
 </>;
}

function QrBlock({point:p,lang,origin,onRotate}:{point:Point;lang:Lang;origin:string|null;onRotate:()=>void}){
 const t=TEXT[lang];
 const [open,setOpen]=useState(false);
 const place=usePointPlace(p.pointId,p.revision),door=place===undefined?undefined:place.door;
 const url=checkInUrl(origin,p.qrToken);
 let image="";
 if(open&&url){const qr=qrcode(0,"M");qr.addData(url);qr.make();image=qr.createDataURL(8,32);}
 if(!p.qrToken)return <p>{t.noQr}</p>;
 // The A4 wall poster and the door card replace the earlier single QR poster and keep everything it printed (hospital, address, both names,
 // department, QR, the scan line in both languages and the point code). A closed point prints nothing: its code would queue nobody.
 return <InFrontDisclosure label={t.print} icon={QrCode} title={t.qr+" · "+(lang==="fr"?p.nameFr:p.nameEn)} size="wide" lang={lang} initialFocus="close" onOpenChange={setOpen}>
  {open&&!url&&<p role="alert">{t.noOrigin}</p>}
  {image&&<>
   {p.active?<PointPosters point={{...p,departmentFr:departmentName(p.department,"fr")??undefined,block:place?.block,floor:place?.floor}} door={door} qrImage={image} lang={lang}/>:<p role="status">{t.inactivePrint}</p>}
   <div className={styles.actions}>
    <CloseFirst onClick={onRotate}><RotateCw aria-hidden="true"/>{t.rotate}</CloseFirst>
   </div>
  </>}
 </InFrontDisclosure>;
}

/** Closes the dialog it sits in before acting, so a follow-up confirmation never stacks on top of it (v2.2: no stacked modal). */
function CloseFirst({onClick,children}:{onClick:()=>void;children:ReactNode}){
 const {close}=useInFrontClose();
 return <button type="button" className={secondary} onClick={()=>{close();onClick();}}>{children}</button>;
}
