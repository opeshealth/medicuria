"use client";
/**
 * The doctor profile, as drawn (2-doctor.html, account menu "My profile", 13 Dec 2026): Change PIN, Lock screen, Sign out; the staff
 * record head (photo frame, MEDICAL STAFF RECORD, name, position · department, hospital, Staff ID, On duty, Licence active, the staff-ID
 * QR "Scan to verify", Mobile view, Sign out); the twelve tabs Overview, Staff ID card, Schedule, Leave, Employment contract, My pay,
 * Licence & qualifications, Privileges, Signature & stamp, Activity, Preferences, Security.
 *
 * Reads and commands are the existing ones of "My profile" (GET /api/hr/proxy/me/profile, the contact form, the credential form, the
 * schedule, leave and pay records, the PIN change page), today's shifts (me/workday) for "On duty", and the shell's own lock and sign-out
 * (asked through window events the shell listens to). What the staff record does not send is drawn with the reason; nothing is invented.
 * Staff ID card, Schedule, Leave, My pay and Licence are drawn in ProfileTabs.tsx with the same reads and commands.
 */
import {useCallback,useEffect,useMemo,useState,type ReactNode} from "react";
import qrcode from "qrcode-generator";
import {Contact,ArrowLeftRight,BadgeCheck,Banknote,CalendarDays,FileSignature,History,IdCard,KeyRound,LayoutDashboard,Lock,LogOut,Pencil,ShieldCheck,Smartphone,User,UserRound,Users} from "lucide-react";
import {call,hasActiveLicence,type Result} from "../../../../lib/hr/client";
import {facilityToday,useFacilityProfile} from "../../../../lib/facility-profile";
import {useShellLanguage} from "../../../../lib/app-shell/lang-sync";
import {ContactsForm} from "../../../profile/MyProfile";
import type {Pay} from "../../../profile/MyPay";
import {DrawnDocuments,DrawnIdCard,DrawnLeave,DrawnLicence,DrawnPay,DrawnSchedule} from "./ProfileTabs";
import {NotificationPrefs} from "./NotificationPrefs";
import {SignerKeys} from "./SignerKeys";
import {COPY,day,label,LoadFailure,type Contacts,type Credential,type Employment} from "../../../profile/profile-ui";
import {useJsonRead} from "../DrawnMore";
import {Btn,Drawer,Ic,Page,Pill,cx,type Lang} from "./Kit";
import p from "./profile.module.css";

type Mine={linked:boolean;employment?:Employment;profile?:Contacts|null;credentials?:Credential[];pay?:Pay};
type Tab="overview"|"card"|"schedule"|"leave"|"contract"|"pay"|"licence"|"privileges"|"signature"|"activity"|"contact"|"preferences"|"security";
const TAB_ICONS:Record<Tab,typeof User>={overview:LayoutDashboard,card:IdCard,schedule:CalendarDays,leave:LogOut,contract:Users,pay:Banknote,licence:Users,
 privileges:Users,signature:FileSignature,activity:History,contact:Contact,preferences:ArrowLeftRight,security:Users};
const TAB_ORDER:Tab[]=["overview","card","schedule","leave","contract","pay","licence","privileges","signature","activity","contact","preferences","security"];
const T={
 en:{tabs:{overview:"Overview",card:"Staff ID card",schedule:"Schedule",leave:"Leave",contract:"Employment contract",pay:"My pay",licence:"Licence & qualifications",
   contact:"Contact & emergency",
   privileges:"Privileges",signature:"Signature & stamp",activity:"Activity",preferences:"Language & notifications",security:"Security"} as Record<Tab,string>,
  parts:"Parts of my profile",changePin:"Change PIN",lock:"Lock screen",signOut:"Sign out",record:"MEDICAL STAFF RECORD",staffId:"Staff ID",onDuty:"On duty",
  licenceActive:"Licence active",verify:"Scan to verify",qr:"QR code with the staff ID",mobile:"Mobile view",
  mobileWhy:"Not connected yet: the phone app view of the profile is not built for the doctor.",
  personal:"Personal particulars",requestChange:"Request a change",surname:"Surname",otherNames:"Other names",sex:"Sex",dob:"Date of birth",nationality:"Nationality",
  idCard:"National identity card",telephone:"Telephone",address:"Home address",emergency:"Emergency contact",languages:"Languages",onFile:"On file",notRecorded:"Not recorded",
  appointment:"Appointment",position:"Position",department:"Department",grade:"Grade",employment:"Employment",joined:"Date joined",reportsTo:"Reports to",room:"Room",
  extension:"Extension",onCall:"On call",notSent:"Not sent by the staff record service.",licenceTitle:"Licence and qualifications",noCredentials:"No licence or qualification recorded.",
  expires:"Expires",contractTitle:"Employment contract",employer:"Employer",basis:"Pay basis",from:"Valid from",to:"Valid until",open:"Open-ended",noContract:"No contract is recorded for you.",
  status:"Status",privilegesWhy:"Not connected yet: the list of what your jobs allow (prescribe, sign notes, order tests, admit and discharge) has no read for staff.",
  signatureWhy:"Not connected yet: storing your signature and stamp images for printed documents has no service. Your digital signing key above signs documents.",activityWhy:"Not connected yet: a list of your own recent actions has no read for staff.",
  prefsTitle:"Preferences",language:"Language",startPage:"Start page",myWork:"My work",queue:"Patient queue",textSize:"Text size",standard:"Standard",large:"Large",
  notify:"Notify me of results",all:"All",critical:"Critical only",save:"Save",
  prefsWhy:"Not connected yet: the start page and text size must be kept with your account, and no service keeps them. Language changes at once; notification choices below are saved with your account.",
  securityTitle:"Security",signin:"Sign-in",signinValue:"Staff ID and PIN",sessionsWhy:"Not connected yet: your last sign-in and signed-in devices have no read.",
  notLinked:"Your account is not yet linked to a staff record. Human resources link it; My profile shows the request.",reading:"Reading your staff record…",
  editTitle:"My contact details",saved:"Saved."},
 fr:{tabs:{overview:"Vue d’ensemble",card:"Carte professionnelle",schedule:"Planning",leave:"Congés",contract:"Contrat de travail",pay:"Ma paie",licence:"Autorisation et diplômes",
   contact:"Contact et urgence",
   privileges:"Privilèges",signature:"Signature et cachet",activity:"Activité",preferences:"Langue et notifications",security:"Sécurité"} as Record<Tab,string>,
  parts:"Parties de mon profil",changePin:"Changer le code PIN",lock:"Verrouiller l’écran",signOut:"Se déconnecter",record:"DOSSIER DU PERSONNEL MÉDICAL",staffId:"Matricule",onDuty:"En service",
  licenceActive:"Autorisation valide",verify:"Scanner pour vérifier",qr:"Code QR contenant le matricule",mobile:"Vue mobile",
  mobileWhy:"Pas encore relié : la vue téléphone du profil n’est pas construite pour le médecin.",
  personal:"État civil",requestChange:"Demander une modification",surname:"Nom",otherNames:"Prénoms",sex:"Sexe",dob:"Date de naissance",nationality:"Nationalité",
  idCard:"Carte nationale d’identité",telephone:"Téléphone",address:"Adresse du domicile",emergency:"Personne à prévenir",languages:"Langues",onFile:"Enregistré",notRecorded:"Non renseigné",
  appointment:"Affectation",position:"Poste",department:"Service",grade:"Grade",employment:"Emploi",joined:"Date d’entrée",reportsTo:"Rend compte à",room:"Salle",
  extension:"Poste téléphonique",onCall:"Garde",notSent:"Non envoyé par le service du dossier du personnel.",licenceTitle:"Autorisation et diplômes",noCredentials:"Aucune autorisation ni diplôme enregistré.",
  expires:"Expire le",contractTitle:"Contrat de travail",employer:"Employeur",basis:"Base de paie",from:"Valable depuis",to:"Valable jusqu’au",open:"Durée indéterminée",noContract:"Aucun contrat n’est enregistré pour vous.",
  status:"Statut",privilegesWhy:"Pas encore relié : la liste de ce que vos emplois permettent (prescrire, signer des notes, demander des examens, admettre et faire sortir) n’a pas de lecture pour le personnel.",
  signatureWhy:"Pas encore relié : l’enregistrement des images de votre signature et de votre cachet n’a pas de service. Votre clé de signature numérique ci-dessus signe les documents.",activityWhy:"Pas encore relié : la liste de vos propres actions récentes n’a pas de lecture pour le personnel.",
  prefsTitle:"Préférences",language:"Langue",startPage:"Page d’accueil",myWork:"Mon travail",queue:"File des patients",textSize:"Taille du texte",standard:"Normale",large:"Grande",
  notify:"Me signaler les résultats",all:"Tous",critical:"Critiques seulement",save:"Enregistrer",
  prefsWhy:"Pas encore relié : la page d’accueil et la taille du texte doivent être gardées avec votre compte, et aucun service ne les garde. La langue change aussitôt ; les choix de notifications ci-dessous sont enregistrés avec votre compte.",
  securityTitle:"Sécurité",signin:"Connexion",signinValue:"Matricule et code PIN",sessionsWhy:"Pas encore relié : votre dernière connexion et les appareils connectés n’ont pas de lecture.",
  notLinked:"Votre compte n’est pas encore associé à un dossier du personnel. Les ressources humaines l’associent ; Mon profil montre la demande.",reading:"Lecture de votre dossier du personnel…",
  editTitle:"Mes coordonnées",saved:"Enregistré."}
} as const;
type W=(typeof T)[keyof typeof T];

const parseShifts=(body:unknown)=>{const v=body&&typeof body==="object"?(body as {shifts?:unknown}).shifts:null;return Array.isArray(v)?v.filter(x=>!!x&&typeof x==="object") as {startsAt?:unknown;endsAt?:unknown}[]:null;};
const ask=(name:string)=>window.dispatchEvent(new CustomEvent(name));

function Sheet({icon,title,id,actions,full,children}:{icon?:typeof User;title:string;id:string;actions?:ReactNode;full?:boolean;children:ReactNode}){
 return <section className={p.sheet+(full?" "+p.full:"")} aria-labelledby={id}>
  <div className={p.sheetHead}><h2 className={p.sheetTitle} id={id}>{icon&&<Ic icon={icon}/>}{title}</h2>{actions}</div>{children}</section>;
}
/** A fact the staff record does not send: a dash, and the reason for screen readers. */
function Facts({rows,t}:{rows:[string,ReactNode|null|undefined][];t:W}){
 return <dl className={p.facts}>{rows.map(([k,v])=><div key={k} className={p.pair}><dt>{k}</dt><dd>{v??<><span aria-hidden="true">—</span><span className={cx.why}>{t.notSent}</span></>}</dd></div>)}</dl>;
}
function Missing({why}:{why:string}){return <p className={p.note}>{why}</p>;}

export function DoctorProfile(){
 const [lang,setLang]=useShellLanguage();
 const L:Lang=lang==="fr"?"fr":"en";
 const t=T[L];
 const hospital=useFacilityProfile();
 const [state,setState]=useState<Result<Mine>|null>(null);
 const [tick,setTick]=useState(0);
 const [tab,setTab]=useState<Tab>("overview");
 /* 19 Dec: deep links (?tab=schedule, ?tab=card …) open that tab, as the menu and the brief expect. */
 useEffect(()=>{const q=new URLSearchParams(window.location.search).get("tab");const all:readonly Tab[]=["overview","card","schedule","leave","contract","pay","licence","privileges","signature","activity","contact","preferences","security"];
  const k=(q==="id-card"?"card":q) as Tab|null;if(k&&all.includes(k))setTab(k);},[]);
 const [editing,setEditing]=useState(false);
 const [asking,setAsking]=useState(false);
 const [notice,setNotice]=useState("");
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{const control=new AbortController();
  void call<Mine>("GET","me/profile",{signal:control.signal}).then(r=>{if(!control.signal.aborted)setState(r);});
  return()=>control.abort();},[tick]);
 const today=facilityToday();
 const shifts=useJsonRead("/api/hr/proxy/me/workday?date="+encodeURIComponent(today),parseShifts);
 const now=Date.now();
 const onDuty=(shifts.data??[]).some(s=>typeof s.startsAt==="string"&&Date.parse(s.startsAt)<=now&&(typeof s.endsAt!=="string"||Date.parse(s.endsAt)>now));
 const data=state?.ok?state.data:null;
 const emp=data?.linked?data.employment:undefined;
 const staffId=emp?(emp.staffId??emp.staffNumber):null;
 const qr=useMemo(()=>{if(!staffId)return null;const q=qrcode(0,"M");q.addData(staffId);q.make();return q.createDataURL(3,2);},[staffId]);
 const done=(message:string)=>()=>{setNotice(message);reload();};
 const c=data?.profile??null;
 const has=(...v:(string|null|undefined)[])=>v.some(Boolean)?t.onFile:t.notRecorded;
 const creds=(data?.credentials??[]).filter(x=>x.status!=="WITHDRAWN");
 const contract=data?.pay?.contract??null;
 const choose=(on:boolean,label:string,onClick?:()=>void,why?:string)=><button type="button" aria-pressed={on} onClick={onClick} disabled={!onClick} aria-describedby={why?"dp-prefs-why":undefined}>{label}</button>;

 const head=<>
  <div className={p.links} role="group" aria-label={t.parts}>
   <Btn icon={KeyRound} href="/staff-signin/change-pin">{t.changePin}</Btn>
   <Btn icon={Lock} onClick={()=>ask("medicuria:lock-request")}>{t.lock}</Btn>
   <Btn icon={LogOut} onClick={()=>ask("medicuria:sign-out-request")}>{t.signOut}</Btn>
  </div>
 </>;
 if(!state)return <Page data-drawn-doctor="profile">{head}<p role="status">{t.reading}</p></Page>;
 if(!state.ok)return <Page data-drawn-doctor="profile">{head}<LoadFailure failure={state} lang={L} onRetry={()=>{setState(null);reload();}}/></Page>;
 if(!emp)return <Page data-drawn-doctor="profile">{head}<p role="status">{t.notLinked}</p></Page>;
 const panel:Record<Tab,ReactNode>={
  overview:<div className={p.grid}>
   <Sheet icon={undefined} title={t.personal} id="dp-personal" actions={<Btn icon={Pencil} onClick={()=>setEditing(true)}>{t.requestChange}</Btn>}>
    <Facts t={t} rows={[[t.staffId,staffId],[t.surname,emp.familyName],[t.otherNames,emp.givenName],[t.sex,null],[t.dob,null],[t.nationality,null],[t.idCard,null],
     [t.telephone,has(c?.workPhone,c?.personalPhone)],[t.address,has(c?.addressLine,c?.city)],[t.emergency,has(c?.emergencyName,c?.emergencyPhone)],[t.languages,(c?.languages??[]).join(", ")||null]]}/>
   </Sheet>
   <Sheet icon={CalendarDays} title={t.appointment} id="dp-appointment">
    <Facts t={t} rows={[[t.position,emp.positionTitle],[t.department,emp.departmentName],[t.grade,null],[t.employment,label(emp.status,L)],[t.joined,day(emp.hireDate)],
     [t.reportsTo,null],[t.room,(c?.consultationPoints??[]).join(", ")||null],[t.extension,null],[t.onCall,null]]}/>
   </Sheet>
   <Sheet icon={BadgeCheck} title={t.licenceTitle} id="dp-licence-o" full>
    {creds.length===0?<p>{t.noCredentials}</p>:<Facts t={t} rows={creds.map(x=>[x.title,<>{label(x.status,L)} · {t.expires} {day(x.expiresOn)}</>] as [string,ReactNode])}/>}
   </Sheet>
  </div>,
  card:<DrawnIdCard lang={L} employment={emp} profile={c} credentials={data?.credentials??[]}/>,
  schedule:<DrawnSchedule lang={L} onLeave={()=>{setTab("leave");setAsking(true);}}/>,
  leave:<DrawnLeave lang={L} asking={asking} onAsk={setAsking}/>,
  contract:<div className={p.stack}><Sheet icon={Users} title={t.contractTitle} id="dp-contract">{contract?<Facts t={t} rows={[[t.employer,contract.employerCode],[t.basis,contract.payBasis],
   [t.from,day(contract.effectiveFrom)],[t.to,contract.effectiveTo?day(contract.effectiveTo):t.open],[t.status,label(emp.status,L)]]}/>:<p>{t.noContract}</p>}</Sheet><DrawnDocuments lang={L}/></div>,
  pay:<DrawnPay lang={L} pay={data?.pay}/>,
  licence:<DrawnLicence lang={L} items={data?.credentials??[]} onDone={done}/>,
  privileges:<Sheet icon={ShieldCheck} title={t.tabs.privileges} id="dp-privileges"><table className="list-rows"><caption><Missing why={t.privilegesWhy}/></caption>
   <thead><tr><th scope="col">{L==="fr"?"Autorisé à":"Allowed to"}</th><th scope="col">{t.status}</th></tr></thead><tbody><tr><td colSpan={2}>—</td></tr></tbody></table></Sheet>,
  signature:<Sheet icon={FileSignature} title={t.tabs.signature} id="dp-signature"><SignerKeys lang={L}/><Missing why={t.signatureWhy}/></Sheet>,
  activity:<Sheet icon={History} title={t.tabs.activity} id="dp-activity"><Missing why={t.activityWhy}/></Sheet>,
  contact:<div className={p.grid}>
   <Sheet icon={Contact} title={t.editTitle} id="dp-contact" actions={<Btn icon={Pencil} onClick={()=>setEditing(true)}>{t.requestChange}</Btn>}>
    <Facts t={t} rows={[[t.telephone,has(c?.workPhone,c?.personalPhone)],[t.address,has(c?.addressLine,c?.city)]]}/></Sheet>
   <Sheet icon={Contact} title={t.emergency} id="dp-emergency" actions={<Btn icon={Pencil} onClick={()=>setEditing(true)}>{t.requestChange}</Btn>}>
    <Facts t={t} rows={[[(L==="fr"?"Nom":"Name"),c?.emergencyName||null],[t.telephone,c?.emergencyPhone||null]]}/></Sheet>
  </div>,
  preferences:<Sheet icon={ArrowLeftRight} title={t.prefsTitle} id="dp-prefs">
   <div className={p.prefs}>
    <span id="dp-lang">{t.language}</span><div className={p.choice} role="group" aria-labelledby="dp-lang">{choose(L==="en","English",()=>setLang("en"))}{choose(L==="fr","Français",()=>setLang("fr"))}</div>
    <span id="dp-start">{t.startPage}</span><div className={p.choice} role="group" aria-labelledby="dp-start">{choose(false,t.myWork,undefined,t.prefsWhy)}{choose(false,t.queue,undefined,t.prefsWhy)}</div>
    <span id="dp-size">{t.textSize}</span><div className={p.choice} role="group" aria-labelledby="dp-size">{choose(false,t.standard,undefined,t.prefsWhy)}{choose(false,t.large,undefined,t.prefsWhy)}</div>
   </div>
   <p className={p.note} id="dp-prefs-why">{t.prefsWhy}</p>
   <div className={p.prefs}><span id="dp-notify">{t.notify}</span></div>
   <NotificationPrefs lang={L}/>
  </Sheet>,
  security:<Sheet icon={KeyRound} title={t.securityTitle} id="dp-security">
   <Facts t={t} rows={[[t.signin,t.signinValue]]}/>
   <p><Btn icon={KeyRound} href="/staff-signin/change-pin">{t.changePin}</Btn></p>
   <Missing why={t.sessionsWhy}/>
  </Sheet>};
 const move=(i:number)=>{const k=TAB_ORDER[(i+TAB_ORDER.length)%TAB_ORDER.length];setTab(k);document.getElementById("dp-tab-"+k)?.focus();};
 return <Page data-drawn-doctor="profile">
  {head}
  {notice&&<p role="status">{notice}</p>}
  <section className={p.record} aria-label={t.record}>
   <div className={p.photo} aria-hidden="true"><div><UserRound/></div></div>
   <div>
    <div className={p.kicker}>{t.record}</div>
    <h1 className={p.name}>{emp.givenName} {emp.familyName}</h1>
    <div className={p.role}>{[[emp.positionTitle,emp.departmentName].filter(Boolean).join(" · "),hospital.values.hospitalName].filter(Boolean).join(", ")}</div>
    <div className={p.ids}><b className={p.staffId}>{t.staffId}: {staffId}</b>{onDuty&&<Pill tone="ok">{t.onDuty}</Pill>}
     {hasActiveLicence(data?.credentials??[],today)&&<Pill tone="ok">{t.licenceActive}</Pill>}</div>
   </div>
   <span className={p.spring}/>
   {qr&&<span className={p.verify}><img src={qr} alt={t.qr+" "+staffId}/><small>{t.verify}</small></span>}
   <span className={p.links}><Btn icon={Smartphone} why={t.mobileWhy}>{t.mobile}</Btn><Btn icon={LogOut} onClick={()=>ask("medicuria:sign-out-request")}>{t.signOut}</Btn></span>
  </section>
  <div className={p.tabs} role="tablist" aria-label={t.parts}>
   {TAB_ORDER.map((k,i)=><button key={k} type="button" role="tab" id={"dp-tab-"+k} className={p.tab} aria-selected={tab===k} aria-controls="dp-panel" tabIndex={tab===k?0:-1}
    onClick={()=>setTab(k)} onKeyDown={e=>{if(e.key==="ArrowRight"){e.preventDefault();move(i+1);}else if(e.key==="ArrowLeft"){e.preventDefault();move(i-1);}
     else if(e.key==="Home"){e.preventDefault();move(0);}else if(e.key==="End"){e.preventDefault();move(TAB_ORDER.length-1);}}}><Ic icon={TAB_ICONS[k]}/>{t.tabs[k]}</button>)}
  </div>
  <div id="dp-panel" role="tabpanel" aria-labelledby={"dp-tab-"+tab}>{panel[tab]}</div>
  {editing&&<Drawer title={t.editTitle} onClose={()=>setEditing(false)} lang={L}>
   <ContactsForm key={c?.version??0} lang={L} profile={c} onDone={()=>{setEditing(false);done(COPY[L].saved)();}}/>
  </Drawer>}
 </Page>;
}
