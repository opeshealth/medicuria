"use client";
import {DateInput} from "../ui/DateInput";
import {Activity,BadgeCheck,IdCard,KeyRound,LayoutGrid,PenLine,Plus,Save,Send,Settings,ShieldCheck,Trash2} from "lucide-react";
import nextDynamic from "next/dynamic";
import {useCallback,useEffect,useState} from "react";
import type {FormEvent,ReactNode} from "react";
import {Badge,Panel,StateMessage,TabList,TabPanel} from "../dashboards/kit";
import type {TabItem} from "../dashboards/kit";
import {Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {call,hasActiveLicence} from "../../lib/hr/client";
import type {Result} from "../../lib/hr/client";
import {hireDateText} from "../../lib/hr/hire-date";
import {facilityToday} from "../../lib/facility-profile";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {COPY,CredentialBadge,day,errorText,expired,Facts,KIND_LABEL,label,LoadFailure,NotYet,StatusBadge} from "./profile-ui";
import type {Contacts,Credential,Employment,Lang} from "./profile-ui";
import {MyLeaveRecord} from "./MyLeaveRecord";
import {MyPay} from "./MyPay";
import type {Pay} from "./MyPay";
import {MySchedule} from "./MySchedule";
import {OwnStaffId} from "./OwnStaffId";
import {ProfileReviews} from "./ProfileReviews";
import {StaffIdCard} from "./StaffIdCard";
import {useSubmit} from "./use-submit";
import styles from "./profile.module.css";

// The existing browser-only preferences screen, reused as it is (one preferences form in the app).
const StaffPreferences=nextDynamic(()=>import("../../app/workforce/clinical/StaffPreferences"));

export type LinkState={id:string;staffNumber:string;status:string;decisionNote?:string|null}|null;
type Mine={linked:boolean;linkRequest?:LinkState;
 employment?:Employment;profile?:Contacts|null;credentials?:Credential[];pay?:Pay};

const page={en:{title:"My profile",intro:"Your own staff record. Only you can edit it here.",
  notLinked:"Your account is not yet linked to a staff record. Enter the staff ID human resources gave you. A second person checks the request before anything is shown.",
  staffNumber:"Staff ID",request:"Request the link",pending:"Link request waiting for human resources. Give them this request code in person:",refused:"Your last link request was refused."},
 fr:{title:"Mon profil",intro:"Votre propre dossier du personnel. Vous seul pouvez le modifier ici.",
  notLinked:"Votre compte n’est pas encore associé à un dossier du personnel. Saisissez le matricule remis par les ressources humaines. Une seconde personne vérifie la demande avant tout affichage.",
  staffNumber:"Matricule",request:"Demander l’association",pending:"Demande en attente auprès des ressources humaines. Communiquez-leur ce code de demande en personne :",refused:"Votre dernière demande d’association a été refusée."}};

type Tab="overview"|"card"|"schedule"|"leave"|"pay"|"licence"|"privileges"|"signature"|"activity"|"preferences"|"security";
const TABS:Record<Lang,Record<Tab,string>>={
 en:{overview:"Overview",card:"Staff ID card",schedule:"Schedule",leave:"Leave",pay:"My pay",licence:"Licence and qualifications",privileges:"Privileges",
  signature:"Signature and stamp",activity:"Activity",preferences:"Preferences",security:"Security"},
 fr:{overview:"Vue d’ensemble",card:"Carte professionnelle",schedule:"Planning",leave:"Congés",pay:"Ma paie",licence:"Autorisation et diplômes",privileges:"Privilèges",
  signature:"Signature et cachet",activity:"Activité",preferences:"Préférences",security:"Sécurité"}};
const TAB_ORDER:Tab[]=["overview","card","schedule","leave","pay","licence","privileges","signature","activity","preferences","security"];

const more={
 en:{tabs:"Parts of my profile",record:"Staff record",licenceActive:"Licence active",personal:"Personal particulars",appointment:"Appointment",
  surname:"Surname",otherNames:"Other names",telephone:"Telephone",homeAddress:"Home address",onFile:"On file",notRecorded:"Not recorded",
  room:"Consultation points",licenceSummary:"Licence and qualifications",editContacts:"My contact details",
  privilegesTitle:"What you are allowed to do",privilegesMissing:"The list of what your jobs allow you to do (prescribe, sign notes, order tests, admit and discharge…) is not available here yet. Your hospital administrator sets it.",
  signatureTitle:"Signature",stampTitle:"Professional stamp",signatureMissing:"Storing your signature image for printed documents is not available yet.",
  stampMissing:"Storing your professional stamp image is not available yet.",
  activityTitle:"My recent activity",activityMissing:"A list of your own recent actions is not available here yet.",
  prefsMore:"Start page and result notifications",prefsMissing:"Choosing your start page and whether you are told of all results or critical results only is not available yet: these choices need to be kept with your account, not only in this browser.",
  securityTitle:"Security",signinMethod:"Sign-in",signinValue:"Staff ID and PIN",sessionsMissing:"Your last sign-in time and the devices signed in with your account are not available here yet."},
 fr:{tabs:"Parties de mon profil",record:"Dossier du personnel",licenceActive:"Autorisation valide",personal:"État civil",appointment:"Affectation",
  surname:"Nom",otherNames:"Prénoms",telephone:"Téléphone",homeAddress:"Adresse du domicile",onFile:"Enregistré",notRecorded:"Non renseigné",
  room:"Lieux de consultation",licenceSummary:"Autorisation et diplômes",editContacts:"Mes coordonnées",
  privilegesTitle:"Ce que vous êtes autorisé à faire",privilegesMissing:"La liste de ce que vos emplois vous permettent (prescrire, signer des notes, demander des examens, admettre et faire sortir…) n’est pas encore disponible ici. L’administrateur de l’hôpital la définit.",
  signatureTitle:"Signature",stampTitle:"Cachet professionnel",signatureMissing:"L’enregistrement de l’image de votre signature pour les documents imprimés n’est pas encore disponible.",
  stampMissing:"L’enregistrement de l’image de votre cachet professionnel n’est pas encore disponible.",
  activityTitle:"Mon activité récente",activityMissing:"La liste de vos propres actions récentes n’est pas encore disponible ici.",
  prefsMore:"Page d’accueil et notifications de résultats",prefsMissing:"Le choix de votre page d’accueil et des résultats signalés (tous ou critiques seulement) n’est pas encore disponible : ces choix doivent être conservés avec votre compte, pas seulement dans ce navigateur.",
  securityTitle:"Sécurité",signinMethod:"Connexion",signinValue:"Matricule et code PIN",sessionsMissing:"L’heure de votre dernière connexion et les appareils connectés avec votre compte ne sont pas encore disponibles ici."}};

export function MyProfile(){
 const [lang]=useShellLanguage();
 const t=COPY[lang],p=page[lang];
 const [state,setState]=useState<Result<Mine>|null>(null);
 const [tick,setTick]=useState(0);
 const [notice,setNotice]=useState("");
 const [tab,setTab]=useState<Tab>("overview");
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{
  const control=new AbortController();
  void call<Mine>("GET","me/profile",{signal:control.signal}).then(r=>{if(!control.signal.aborted)setState(r);});
  return()=>control.abort();
 },[tick]);
 const done=(message:string)=>()=>{setNotice(message);reload();};
 const data=state?.ok?state.data:null;
 const tabs:TabItem<Tab>[]=TAB_ORDER.map(key=>({key,label:TABS[lang][key]}));
 const panel=(key:Tab,children:ReactNode)=><TabPanel idPrefix="my-profile" tabKey={key} active={tab===key}>{children}</TabPanel>;
 return <div className={styles.page}>
  <header className={styles.noPrint}><h1>{p.title}</h1><p>{p.intro}</p></header>
  {notice&&<p role="status">{notice}</p>}
  {!state&&<StateMessage kind="loading" message={t.loading}/>}
  {state&&!state.ok&&<LoadFailure failure={state} lang={lang} onRetry={()=>{setState(null);reload();}}/>}
  {data&&!data.linked&&<><OwnStaffId lang={lang}/><LinkRequest lang={lang} request={data.linkRequest??null} onDone={reload}/></>}
  {data?.linked&&data.employment&&<>
   <Identity lang={lang} employment={data.employment} credentials={data.credentials??[]}/>
   <div className={styles.noPrint}><TabList tabs={tabs} active={tab} onChange={setTab} label={more[lang].tabs} idPrefix="my-profile"/></div>
   {panel("overview",<Overview lang={lang} data={data} employment={data.employment} onSaved={done(t.saved)}/>)}
   {panel("card",<StaffIdCard lang={lang} employment={data.employment} profile={data.profile??null}/>)}
   {panel("schedule",<MySchedule lang={lang}/>)}
   {panel("leave",<MyLeaveRecord lang={lang}/>)}
   {panel("pay",<MyPay lang={lang} pay={data.pay}/>)}
   {panel("licence",<Credentials lang={lang} items={data.credentials??[]} onDone={done}/>)}
   {panel("privileges",<Panel title={more[lang].privilegesTitle} icon={ShieldCheck}><NotYet lang={lang} what={more[lang].privilegesMissing}/></Panel>)}
   {panel("signature",<div className={styles.grid}>
    <Panel title={more[lang].signatureTitle} icon={PenLine}><NotYet lang={lang} what={more[lang].signatureMissing}/></Panel>
    <Panel title={more[lang].stampTitle} icon={BadgeCheck}><NotYet lang={lang} what={more[lang].stampMissing}/></Panel></div>)}
   {panel("activity",<Panel title={more[lang].activityTitle} icon={Activity}><NotYet lang={lang} what={more[lang].activityMissing}/></Panel>)}
   {panel("preferences",<><StaffPreferences/>
    <Panel title={more[lang].prefsMore} icon={Settings}><NotYet lang={lang} what={more[lang].prefsMissing}/></Panel></>)}
   {panel("security",<Panel title={more[lang].securityTitle} icon={KeyRound} description={t.signinNote}>
    <Facts rows={[[more[lang].signinMethod,more[lang].signinValue]]}/>
    {data.employment.staffId&&<p><a className="button-secondary" href="/staff-signin/change-pin"><KeyRound aria-hidden="true"/>{t.changePin}</a> <a className="button-secondary" href="/workforce/my-profile?view=workspace"><LayoutGrid aria-hidden="true"/>{t.changeWorkspace}</a></p>}
    <NotYet lang={lang} what={more[lang].sessionsMissing}/>
   </Panel>)}
  </>}
  <div className={styles.noPrint}><ProfileReviews lang={lang}/></div>
 </div>;
}

/** The record heading shared by every tab: who this is, and the state of their employment and licence. */
function Identity({lang,employment,credentials}:{lang:Lang;employment:Employment;credentials:Credential[]}){
 const m=more[lang];
 const role=[employment.positionTitle,employment.departmentName].filter(Boolean).join(" · ");
 return <section className={styles.identity+" "+styles.noPrint} aria-label={m.record}>
  <IdCard aria-hidden="true" className="icon-md"/>
  <div>
   <p className={styles.quiet}>{m.record}</p>
   <p className={styles.name}>{employment.givenName} {employment.familyName}</p>
   {role&&<p>{role}</p>}
   <div className={styles.head}>
    <span className={styles.staffId}>{COPY[lang].staffNumber}: {employment.staffId??employment.staffNumber}</span>
    <Badge tone={employment.status==="ACTIVE"?"good":"warning"}>{label(employment.status,lang)}</Badge>
    {hasActiveLicence(credentials,facilityToday())&&<Badge tone="good" icon={BadgeCheck}>{m.licenceActive}</Badge>}
   </div>
  </div>
 </section>;
}

function Overview({lang,data,employment,onSaved}:{lang:Lang;data:Mine;employment:Employment;onSaved:()=>void}){
 const t=COPY[lang],m=more[lang];
 const c=data.profile??null;
 const has=(...v:(string|null|undefined)[])=>v.some(Boolean)?m.onFile:m.notRecorded;
 const items=(data.credentials??[]).filter(x=>x.status!=="WITHDRAWN");
 return <>
  <div className={styles.grid}>
   <Panel title={m.personal} icon={IdCard}>
    <Facts rows={[[t.staffNumber,employment.staffId??employment.staffNumber],[m.surname,employment.familyName],[m.otherNames,employment.givenName],
     [t.preferredName,c?.preferredName],[m.telephone,has(c?.workPhone,c?.personalPhone)],[m.homeAddress,has(c?.addressLine,c?.city)],
     [t.emergency,has(c?.emergencyName,c?.emergencyPhone)],[t.languages,(c?.languages??[]).join(", ")]]}/>
   </Panel>
   <Panel title={m.appointment} icon={LayoutGrid} description={t.changeHr}>
    <Facts rows={[[t.position,employment.positionTitle],[t.department,employment.departmentName],[t.status,label(employment.status,lang)],[t.hired,hireDateText(employment,lang==="fr",day)],
     ...(employment.staffId&&employment.staffNumber!==employment.staffId?[[t.oldNumber,employment.staffNumber] as [string,string]]:[]),
     [m.room,(c?.consultationPoints??[]).join(", ")]]}/>
   </Panel>
   <Panel title={m.licenceSummary} icon={BadgeCheck}>
    {items.length===0?<p>{t.noCredentials}</p>:<ul className={styles.list}>{items.map(x=><li key={x.id} className={styles.head}>
     <strong>{x.title}</strong><StatusBadge status={x.status} lang={lang}/>{expired(x)&&<StatusBadge status={t.expired} lang={lang}/>}
     <span className={styles.quiet}>{t.expiresOn}: {day(x.expiresOn)}</span></li>)}</ul>}
   </Panel>
  </div>
  <Panel title={m.editContacts} icon={PenLine}>
   {/* keyed by version: a reload after saving shows what the service stored */}
   <ContactsForm key={c?.version??0} lang={lang} profile={c} onDone={onSaved}/>
  </Panel>
 </>;
}

/** Asking for the link of the own sign-in to the staff file. Exported for the drawn doctor profile (same form, same service). */
export function LinkRequest({lang,request,onDone}:{lang:Lang;request:Mine["linkRequest"];onDone:()=>void}){
 const p=page[lang];
 const [number,setNumber]=useState("");
 const [missing,setMissing]=useState(false);
 const {busy,failure,send}=useSubmit();
 if(request?.status==="REQUESTED")return <StateMessage kind="unavailable" message={p.pending+" "+request.id.slice(0,8).toUpperCase()+" ("+request.staffNumber+")"}/>;
 function submit(e:FormEvent){
  e.preventDefault();
  if(!number.trim()){setMissing(true);return;}
  setMissing(false);void send("me/account-link",{staffNumber:number.trim().toUpperCase()},onDone);
 }
 return <form className="form-stack" noValidate onSubmit={submit}>
  <p>{p.notLinked}</p>
  {request?.status==="REJECTED"&&<p role="status">{p.refused} {request.decisionNote??""}</p>}
  <RequiredNote lang={lang}/>
  <FormSection legend={p.request}>
   <Field label={p.staffNumber} lang={lang} required error={missing?COPY[lang].required:null}><input value={number} maxLength={32} autoComplete="off" onChange={e=>setNumber(e.target.value)}/></Field>
  </FormSection>
  <FormError message={failure?errorText(failure,lang):null}/>
  <FormActions primary={p.request} icon={<Send aria-hidden="true" className="icon-md"/>} busy={busy}/>
 </form>;
}

const TEXT_KEYS=["preferredName","workPhone","personalPhone","workEmail","personalEmail","addressLine","city","region","country","emergencyName","emergencyRelationship","emergencyPhone"] as const;
type TextKey=typeof TEXT_KEYS[number];
const split=(v:string)=>v.split(",").map(x=>x.trim()).filter(Boolean);

// total-doctor-pages: exported for the drawn doctor profile (same form, same service).
export function ContactsForm({lang,profile,onDone}:{lang:Lang;profile:Contacts|null;onDone:()=>void}){
 const t=COPY[lang];
 const [values,setValues]=useState<Record<TextKey,string>>(()=>Object.fromEntries(TEXT_KEYS.map(k=>[k,profile?.[k]??""])) as Record<TextKey,string>);
 const [languages,setLanguages]=useState((profile?.languages??[]).join(", "));
 const [points,setPoints]=useState((profile?.consultationPoints??[]).join(", "));
 const {busy,failure,send}=useSubmit();
 const input=(k:TextKey,text:string,max:number,type="text",autoComplete="off"):ReactNode=><Field label={text} lang={lang}>
  <DateInput type={type} maxLength={max} autoComplete={autoComplete} value={values[k]} onChange={e=>setValues(v=>({...v,[k]:e.target.value}))}/></Field>;
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void send("me/profile",{expectedVersion:profile?.version??0,...values,languages:split(languages),consultationPoints:split(points)},onDone);}}>
  <FormSection legend={t.contacts} columns={2}>
   {input("preferredName",t.preferredName,120)}
   {input("workPhone",t.workPhone,30,"tel")}{input("personalPhone",t.personalPhone,30,"tel","tel")}
   {input("workEmail",t.workEmail,160,"email")}{input("personalEmail",t.personalEmail,160,"email","email")}
  </FormSection>
  <FormSection legend={t.address} columns={2}>
   {input("addressLine",t.addressLine,200,"text","street-address")}{input("city",t.city,80)}{input("region",t.region,80)}{input("country",t.country,80)}
  </FormSection>
  <FormSection legend={t.emergency} columns={2}>
   {input("emergencyName",t.emergencyName,120)}{input("emergencyRelationship",t.relationship,60)}{input("emergencyPhone",t.emergencyPhone,30,"tel")}
  </FormSection>
  <FormSection legend={t.practice} columns={2}>
   <Field label={t.languages} lang={lang} hint={t.languagesHint}><input value={languages} maxLength={400} onChange={e=>setLanguages(e.target.value)}/></Field>
   <Field label={t.points} lang={lang} hint={t.pointsHint}><input value={points} maxLength={1200} onChange={e=>setPoints(e.target.value)}/></Field>
  </FormSection>
  <FormError message={failure?errorText(failure,lang):null}/>
  <FormActions primary={t.save} busyLabel={t.saving} busy={busy} icon={<Save aria-hidden="true" className="icon-md"/>}/>
 </form>;
}

const EMPTY={kind:"LICENCE",title:"",number:"",issuer:"",issuedOn:"",expiresOn:"",documentRef:""};
// total-doctor-pages: exported for the drawn doctor profile (same form, same service).
export function Credentials({lang,items,onDone}:{lang:Lang;items:Credential[];onDone:(message:string)=>()=>void}){
 const t=COPY[lang];
 const [draft,setDraft]=useState(EMPTY);
 const [checked,setChecked]=useState(false);
 const add=useSubmit(),withdraw=useSubmit();
 const needsNumber=draft.kind==="LICENCE"||draft.kind==="REGISTRATION",needsIssuer=draft.kind!=="SPECIALITY";
 const need=(required:boolean,v:string)=>checked&&required&&!v.trim()?t.required:null;
 const set=(k:keyof typeof EMPTY)=>(e:{target:{value:string}})=>setDraft(d=>({...d,[k]:e.target.value}));
 function submit(e:FormEvent){
  e.preventDefault();setChecked(true);
  if(!draft.title.trim()||needsNumber&&!draft.number.trim()||needsIssuer&&!draft.issuer.trim())return;
  void add.send("me/credentials",{...draft,issuedOn:draft.issuedOn||null,expiresOn:draft.expiresOn||null},()=>{setDraft(EMPTY);setChecked(false);onDone(t.added)();});
 }
 return <>
  <Panel title={t.credentials} description={t.credentialsNote}>
   {items.length===0?<p>{t.noCredentials}</p>:<ul className={styles.list}>{items.map(c=><li key={c.id} className={styles.item}>
    <div className={styles.head}><strong>{c.title}</strong><CredentialBadge c={c} lang={lang}/>{expired(c)&&<StatusBadge status={t.expired} lang={lang}/>}</div>
    <Facts rows={[[t.kind,KIND_LABEL[c.kind]?.[lang]],[t.number,c.number],[t.issuer,c.issuer],[t.issuedOn,day(c.issuedOn)],[t.expiresOn,day(c.expiresOn)],[t.documentRef,c.documentRef]]}/>
    {c.decisionNote&&<p>{t.note}: {c.decisionNote}</p>}
    {c.status!=="WITHDRAWN"&&<div className={styles.actions}><button type="button" className={styles.secondary} disabled={withdraw.busy}
     onClick={()=>void withdraw.send("me/credentials/"+c.id+"/withdraw",{expectedVersion:c.version},onDone(""))}><Trash2 aria-hidden="true" className="icon-md"/>{t.withdraw}</button></div>}
   </li>)}</ul>}
   <FormError message={withdraw.failure?errorText(withdraw.failure,lang):null}/>
  </Panel>
  <form className="form-stack" noValidate onSubmit={submit}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.addCredential} columns={2}>
    <Field label={t.kind} lang={lang} required><select value={draft.kind} onChange={set("kind")}>{Object.entries(KIND_LABEL).map(([k,v])=><option key={k} value={k}>{v[lang]}</option>)}</select></Field>
    <Field label={t.title} lang={lang} required error={need(true,draft.title)}><input value={draft.title} maxLength={160} onChange={set("title")}/></Field>
    <Field label={t.number} lang={lang} required={needsNumber} error={need(needsNumber,draft.number)}><input value={draft.number} maxLength={80} onChange={set("number")}/></Field>
    <Field label={t.issuer} lang={lang} required={needsIssuer} error={need(needsIssuer,draft.issuer)}><input value={draft.issuer} maxLength={160} onChange={set("issuer")}/></Field>
    <Field label={t.issuedOn} lang={lang}><DateInput type="date" value={draft.issuedOn} onChange={set("issuedOn")}/></Field>
    <Field label={t.expiresOn} lang={lang}><DateInput type="date" value={draft.expiresOn} min={draft.issuedOn||undefined} onChange={set("expiresOn")}/></Field>
    <Field label={t.documentRef} lang={lang}><input value={draft.documentRef} maxLength={120} onChange={set("documentRef")}/></Field>
   </FormSection>
   <FormError message={add.failure?errorText(add.failure,lang):null}/>
   <FormActions primary={t.addCredential} busy={add.busy} icon={<Plus aria-hidden="true" className="icon-md"/>}/>
  </form>
 </>;
}
