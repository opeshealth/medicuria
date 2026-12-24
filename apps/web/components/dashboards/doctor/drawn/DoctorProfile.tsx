"use client";
/**
 * The doctor profile, as drawn (2-doctor.html, account menu "My profile", 13 Dec 2026): Change PIN, Lock screen, Sign out; the staff
 * record head (photo frame, MEDICAL STAFF RECORD, name, position · department, hospital, Staff ID, On duty, Licence active, the staff-ID
 * QR "Scan to verify", Mobile view, Sign out); the thirteen tabs of the shared profile drawing: Overview, Job & permissions, Qualifications,
 * Employment, Timetable, Attendance, Leave, Payslips, Training, Documents, Contact & emergency, Security, Preferences. The staff ID card is a
 * section of Overview, Signature & stamp of Documents, Activity of Security. Older links (?tab=card, ?tab=schedule ...) open the new place.
 *
 * Reads and commands are the existing ones of "My profile" (GET /api/hr/proxy/me/profile, the contact form, the credential form, the
 * schedule, leave and pay records, the PIN change page), today's shifts (me/workday) for "On duty", and the shell's own lock and sign-out
 * (asked through window events the shell listens to). What the staff record does not send is drawn with the reason; nothing is invented.
 * 19 Dec: Privileges reads the person's own capabilities (GET /api/clinical/my-capabilities); Activity reads the person's own recent actions
 * (GET /api/nursing/proxy/my-activity, V614); Signature & stamp shows the stamp printed under a signed document from the staff record;
 * Text size is kept with the workforce preferences and applied by the shell.
 * Staff ID card, Schedule, Leave, My pay and Licence are drawn in ProfileTabs.tsx with the same reads and commands.
 */
import {useCallback,useEffect,useMemo,useState,type ReactNode} from "react";
import qrcode from "qrcode-generator";
import {Contact,ArrowLeftRight,BadgeCheck,Banknote,Briefcase,CalendarDays,Clock,FileSignature,FileText,Folder,GraduationCap,History,KeyRound,LayoutDashboard,Lock,LogOut,Pencil,Plane,ShieldCheck,SlidersHorizontal,Smartphone,User,UserRound,Users} from "lucide-react";
import {call,hasActiveLicence,type Result} from "../../../../lib/hr/client";
import {hireDateText} from "../../../../lib/hr/hire-date";
import {facilityToday,useFacilityProfile} from "../../../../lib/facility-profile";
import {useShellLanguage} from "../../../../lib/app-shell/lang-sync";
import {ContactsForm} from "../../../profile/MyProfile";
import type {Pay} from "../../../profile/MyPay";
import {DrawnAttendance,DrawnDocuments,DrawnIdCard,DrawnLeave,DrawnLicence,DrawnPay,DrawnSchedule,DrawnTraining} from "./ProfileTabs";
import {NotificationPrefs} from "./NotificationPrefs";
import {SignerKeys} from "./SignerKeys";
import {COPY,day,label,LoadFailure,type Contacts,type Credential,type Employment} from "../../../profile/profile-ui";
import {useJsonRead} from "../DrawnMore";
import {OWN_ACTIVITY_URL,activityWords,parseOwnActivity} from "../../../../lib/clinical/own-activity";
import {decodePreferences,encodePreferences,PREFERENCE_KEY} from "../../../../lib/workforce-preferences.mjs";
import {showTime} from "../../../../lib/facility-profile";
import {Btn,Drawer,Ic,Page,Pill,cx,type Lang} from "./Kit";
import p from "./profile.module.css";
import {parseSignIns} from "../../../../lib/identity-and-access/sign-ins.mjs";
import {OwnStaffId} from "../../../profile/OwnStaffId";

type Mine={linked:boolean;employment?:Employment;profile?:Contacts|null;credentials?:Credential[];pay?:Pay};
type Tab="overview"|"job"|"qualifications"|"employment"|"timetable"|"attendance"|"leave"|"pay"|"training"|"documents"|"contact"|"security"|"preferences";
const TAB_ICONS:Record<Tab,typeof User>={overview:LayoutDashboard,job:Briefcase,qualifications:BadgeCheck,employment:FileText,timetable:CalendarDays,attendance:Clock,leave:Plane,
 pay:Banknote,training:GraduationCap,documents:Folder,contact:Contact,security:ShieldCheck,preferences:SlidersHorizontal};
const TAB_ORDER:Tab[]=["overview","job","qualifications","employment","timetable","attendance","leave","pay","training","documents","contact","security","preferences"];
/** The tab an older link opens now, and the section of it to bring into view. */
const OLD_TABS:Record<string,readonly [Tab,string?]>={"card":["overview","dp-idcard"],"id-card":["overview","dp-idcard"],"schedule":["timetable"],"shifts":["timetable"],"contract":["employment"],"licence":["qualifications"],
 "privileges":["job","dp-privileges"],"signature":["documents","dp-signature"],"activity":["security","dp-activity"],"payslips":["pay"]};
const T={
 en:{tabs:{overview:"Overview",job:"Job & permissions",qualifications:"Qualifications",employment:"Employment",timetable:"Timetable",attendance:"Attendance",leave:"Leave",
   pay:"Payslips",training:"Training",documents:"Documents",contact:"Contact & emergency",security:"Security",preferences:"Preferences"} as Record<Tab,string>,
  parts:"Parts of my profile",privTitle:"What I am allowed to do",sigTitle:"Signature & stamp",actTitle:"My activity",changePin:"Change PIN",lock:"Lock screen",signOut:"Sign out",record:"MEDICAL STAFF RECORD",staffId:"Staff ID",onDuty:"On duty",
  licenceActive:"Licence active",verify:"Scan to verify",qr:"QR code with the staff ID",mobile:"Mobile view",
  mobileWhy:"Not available yet: the phone app view of the profile is not available yet for the doctor.",
  personal:"Personal particulars",requestChange:"Request a change",surname:"Surname",otherNames:"Other names",sex:"Sex",dob:"Date of birth",nationality:"Nationality",
  idCard:"National identity card",telephone:"Telephone",address:"Home address",emergency:"Emergency contact",languages:"Languages",onFile:"On file",notRecorded:"Not recorded",
  appointment:"Appointment",position:"Position",department:"Department",grade:"Grade",employment:"Employment",joined:"Date joined",reportsTo:"Reports to",room:"Room",
  extension:"Extension",onCall:"On call",notSent:"Not sent by the staff record service.",licenceTitle:"Licence and qualifications",noCredentials:"No licence or qualification recorded.",
  expires:"Expires",contractTitle:"Employment contract",employer:"Employer",basis:"Pay basis",from:"Valid from",to:"Valid until",open:"Open-ended",noContract:"No contract is recorded for you.",
  status:"Status",privilegesWhy:"What your jobs allow you to do here, as the hospital granted it. Human resources and the administrator change it.",allowed:"Allowed",noPrivileges:"No permission could be read for you.",
  signatureWhy:"Printed under every document you sign with the key above: your name, position, staff ID and licence.",stampName:"Name",stampLicence:"Licence",
  activityWhy:"Your own recent actions, newest first. Nobody else's actions are shown.",when:"When",what:"What",noActivity:"No action recorded yet.",
  prefsTitle:"Preferences",language:"Language",startPage:"Start page",myWork:"My work",queue:"Patient queue",textSize:"Text size",standard:"Standard",large:"Large",
  notify:"Notify me of results",all:"All",critical:"Critical only",save:"Save",
  prefsWhy:"Language, text size and start page are kept on this device and apply at once (the start page from your next sign-in); notification choices below are saved with your account.",
  securityTitle:"Security",signin:"Sign-in",signinValue:"Staff ID and PIN",sessionsWhy:"Your last sign-ins and devices could not be read.",lastSignins:"Last sign-ins and devices",siWhen:"When",siDevice:"Device",siAddress:"Address",siResult:"Result",siOk:"Signed in",siRefused:"Refused",siNone:"No sign-in is recorded yet.",siReading:"Reading…",siCheck:"If you see a sign-in that was not you, change your PIN and tell IT.",
  notLinked:"Your account is not yet linked to a staff record. Human resources link it; My profile shows the request.",reading:"Reading your staff record…",
  editTitle:"My contact details",saved:"Saved."},
 fr:{tabs:{overview:"Aperçu",job:"Poste et droits",qualifications:"Qualifications",employment:"Emploi",timetable:"Horaires",attendance:"Présence",leave:"Congés",
   pay:"Bulletins",training:"Formation",documents:"Documents",contact:"Contact et urgence",security:"Sécurité",preferences:"Préférences"} as Record<Tab,string>,
  parts:"Parties de mon profil",privTitle:"Ce que je suis autorisé à faire",sigTitle:"Signature et cachet",actTitle:"Mon activité",changePin:"Changer le code PIN",lock:"Verrouiller l’écran",signOut:"Se déconnecter",record:"DOSSIER DU PERSONNEL MÉDICAL",staffId:"Matricule",onDuty:"En service",
  licenceActive:"Autorisation valide",verify:"Scanner pour vérifier",qr:"Code QR contenant le matricule",mobile:"Vue mobile",
  mobileWhy:"Pas encore disponible : la vue téléphone du profil n’est pas encore disponible pour le médecin.",
  personal:"État civil",requestChange:"Demander une modification",surname:"Nom",otherNames:"Prénoms",sex:"Sexe",dob:"Date de naissance",nationality:"Nationalité",
  idCard:"Carte nationale d’identité",telephone:"Téléphone",address:"Adresse du domicile",emergency:"Personne à prévenir",languages:"Langues",onFile:"Enregistré",notRecorded:"Non renseigné",
  appointment:"Affectation",position:"Poste",department:"Service",grade:"Grade",employment:"Emploi",joined:"Date d’entrée",reportsTo:"Rend compte à",room:"Salle",
  extension:"Poste téléphonique",onCall:"Garde",notSent:"Non envoyé par le service du dossier du personnel.",licenceTitle:"Autorisation et diplômes",noCredentials:"Aucune autorisation ni diplôme enregistré.",
  expires:"Expire le",contractTitle:"Contrat de travail",employer:"Employeur",basis:"Base de paie",from:"Valable depuis",to:"Valable jusqu’au",open:"Durée indéterminée",noContract:"Aucun contrat n’est enregistré pour vous.",
  status:"Statut",privilegesWhy:"Ce que vos emplois vous permettent de faire ici, tel que l’hôpital l’a accordé. Les ressources humaines et l’administrateur le modifient.",allowed:"Autorisé",noPrivileges:"Aucune autorisation n’a pu être lue pour vous.",
  signatureWhy:"Imprimé sous chaque document que vous signez avec la clé ci-dessus : votre nom, votre poste, votre matricule et votre autorisation d’exercer.",stampName:"Nom",stampLicence:"Autorisation",
  activityWhy:"Vos propres actions récentes, les plus récentes d’abord. Les actions des autres ne sont pas affichées.",when:"Quand",what:"Quoi",noActivity:"Aucune action enregistrée pour l’instant.",
  prefsTitle:"Préférences",language:"Langue",startPage:"Page d’accueil",myWork:"Mon travail",queue:"File d’attente",textSize:"Taille du texte",standard:"Normale",large:"Grande",
  notify:"Me signaler les résultats",all:"Tous",critical:"Critiques seulement",save:"Enregistrer",
  prefsWhy:"La langue, la taille du texte et la page d’accueil sont gardées sur cet appareil et s’appliquent aussitôt (la page d’accueil dès votre prochaine connexion) ; les choix de notifications ci-dessous sont enregistrés avec votre compte.",
  securityTitle:"Sécurité",signin:"Connexion",signinValue:"Matricule et code PIN",sessionsWhy:"Vos dernières connexions et appareils n’ont pas pu être lus.",lastSignins:"Dernières connexions et appareils",siWhen:"Quand",siDevice:"Appareil",siAddress:"Adresse",siResult:"Résultat",siOk:"Connecté",siRefused:"Refusé",siNone:"Aucune connexion n’est encore enregistrée.",siReading:"Lecture…",siCheck:"Si une connexion ne vient pas de vous, changez votre code PIN et prévenez l’informatique.",
  notLinked:"Votre compte n’est pas encore associé à un dossier du personnel. Les ressources humaines l’associent ; Mon profil montre la demande.",reading:"Lecture de votre dossier du personnel…",
  editTitle:"Mes coordonnées",saved:"Enregistré."}
} as const;
type W=(typeof T)[keyof typeof T];

const parseShifts=(body:unknown)=>{const v=body&&typeof body==="object"?(body as {shifts?:unknown}).shifts:null;return Array.isArray(v)?v.filter(x=>!!x&&typeof x==="object") as {startsAt?:unknown;endsAt?:unknown}[]:null;};
const ask=(name:string)=>window.dispatchEvent(new CustomEvent(name));
const parseCaps=(body:unknown)=>{const v=body&&typeof body==="object"?(body as {capabilities?:unknown}).capabilities:null;return Array.isArray(v)?v.filter((x):x is string=>typeof x==="string"):null;};
/** Plain words for the permissions a doctor's job commonly holds; any other is shown by its own name (never an invented meaning). */
const CAP_WORDS:Record<string,{en:string;fr:string}>={
 "medication:prescribe":{en:"Prescribe medicines",fr:"Prescrire des médicaments"},"lab:order":{en:"Order laboratory tests",fr:"Demander des examens de laboratoire"},
 "imaging:request":{en:"Request imaging",fr:"Demander de l’imagerie"},"bed:assign":{en:"Admit to a bed",fr:"Admettre dans un lit"},"bed:manage":{en:"Manage beds",fr:"Gérer les lits"},
 "triage:read":{en:"See the waiting board",fr:"Voir le tableau d’attente"},"triage:queue":{en:"Call patients from the queue",fr:"Appeler les patients de la file"},
 "patient:view":{en:"Open patient records",fr:"Ouvrir les dossiers des patients"},"patient:register":{en:"Register patients",fr:"Enregistrer des patients"},
 "lab:critical_ack":{en:"Acknowledge critical results",fr:"Prendre connaissance des résultats critiques"},"emergency:request":{en:"Ask for emergency access",fr:"Demander un accès d’urgence"},
 "appointment:request":{en:"Book appointments",fr:"Prendre des rendez-vous"},"facility:view":{en:"Work in this hospital",fr:"Travailler dans cet hôpital"},
 "maternity:write":{en:"Record maternity care",fr:"Enregistrer les soins de maternité"},"incident:report":{en:"Report incidents",fr:"Déclarer des incidents"},
};
function setTextSize(size:"standard"|"large"){
 try{const cur=decodePreferences(window.localStorage.getItem(PREFERENCE_KEY));window.localStorage.setItem(PREFERENCE_KEY,encodePreferences({...cur,textSize:size}));}catch{/* storage unavailable: this page only */}
 document.documentElement.dataset.medicuriaTextSize=size;
}

function Sheet({icon,title,id,actions,full,children}:{icon?:typeof User;title:string;id:string;actions?:ReactNode;full?:boolean;children:ReactNode}){
 return <section className={p.sheet+(full?" "+p.full:"")} aria-labelledby={id}>
  <div className={p.sheetHead}><h2 className={p.sheetTitle} id={id}>{icon&&<Ic icon={icon}/>}{title}</h2>{actions}</div>{children}</section>;
}
/** A fact the staff record does not send: a dash, and the reason for screen readers. */
function Facts({rows,t}:{rows:[string,ReactNode|null|undefined][];t:W}){
 return <dl className={p.facts}>{rows.map(([k,v])=><div key={k} className={p.pair}><dt>{k}</dt><dd>{v??<><span aria-hidden="true">—</span><span className={cx.why}>{t.notSent}</span></>}</dd></div>)}</dl>;
}
function Missing({why}:{why:string}){return <p className={p.note}>{why}</p>;}
/** The person's own last 30 sign-ins (GET /api/operations/auth/sign-ins; staff-signin V430), read only when the Security tab is open. */
function SignInHistory({t,active}:{t:{sessionsWhy:string;lastSignins:string;siWhen:string;siDevice:string;siAddress:string;siResult:string;siOk:string;siRefused:string;siNone:string;siReading:string;siCheck:string};active:boolean}){
 const read=useJsonRead(active?"/api/operations/auth/sign-ins":null,parseSignIns);
 if(read.phase==="reading"||read.phase==="off")return <p className={p.note}>{t.siReading}</p>;
 if(read.phase!=="ready"||!read.data)return <Missing why={t.sessionsWhy}/>;
 return <>
  <table className="list-rows"><caption className={p.note}>{t.lastSignins}</caption>
   <thead><tr><th scope="col">{t.siWhen}</th><th scope="col">{t.siDevice}</th><th scope="col">{t.siAddress}</th><th scope="col">{t.siResult}</th></tr></thead>
   <tbody>{read.data.length===0?<tr><td colSpan={4}>{t.siNone}</td></tr>:read.data.map((x,i)=><tr key={x.at+i}>
    <td className="tabular">{showTime(x.at)}</td><td>{x.device}</td><td className="tabular">{x.address??"—"}</td>
    <td><Pill tone={x.succeeded?"ok":"urg"}>{x.succeeded?t.siOk:t.siRefused}</Pill></td></tr>)}</tbody></table>
  <p className={p.note}>{t.siCheck}</p>
 </>;
}

export function DoctorProfile(){
 const [lang,setLang]=useShellLanguage();
 const L:Lang=lang==="fr"?"fr":"en";
 const t=T[L];
 const hospital=useFacilityProfile();
 const [state,setState]=useState<Result<Mine>|null>(null);
 const [tick,setTick]=useState(0);
 const [tab,setTab]=useState<Tab>("overview");
 /* 19 Dec: deep links (?tab=schedule, ?tab=card …) open that tab, as the menu and the brief expect. */
 useEffect(()=>{const q=new URLSearchParams(window.location.search).get("tab");if(!q)return;
  const old=OLD_TABS[q],k=old?.[0]??TAB_ORDER.find(x=>x===q);if(!k)return;setTab(k);if(old?.[1])setSection(old[1]);},[]);
 /* The section an older link asked for: brought into view once its tab is drawn. */
 const [section,setSection]=useState<string|null>(null);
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
 const caps=useJsonRead(tab==="job"?"/api/clinical/my-capabilities":null,parseCaps);
 const activity=useJsonRead(tab==="security"?OWN_ACTIVITY_URL+"?limit=50":null,parseOwnActivity);
 const [textSize,setSize]=useState<"standard"|"large">("standard");
 const [startPage,setStart]=useState<"work"|"queue">("work");
 useEffect(()=>{try{setStart(decodePreferences(window.localStorage.getItem(PREFERENCE_KEY)).startPage==="queue"?"queue":"work");}catch{/* storage unavailable */}},[]);
 const keepStart=(v:"work"|"queue")=>{setStart(v);try{const cur=decodePreferences(window.localStorage.getItem(PREFERENCE_KEY));window.localStorage.setItem(PREFERENCE_KEY,encodePreferences({...cur,startPage:v}));}catch{/* storage unavailable */}};
 useEffect(()=>{try{setSize(decodePreferences(window.localStorage.getItem(PREFERENCE_KEY)).textSize==="large"?"large":"standard");}catch{/* storage unavailable */}},[]);
 useEffect(()=>{if(!section||!data)return;const el=document.getElementById(section);if(el){el.scrollIntoView({block:"start"});setSection(null);}},[section,data,tab]);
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
 if(!emp)return <Page data-drawn-doctor="profile">{head}<OwnStaffId lang={L}/><p role="status">{t.notLinked}</p></Page>;
 /** Shown in Overview and in Job & permissions; one tab is drawn at a time, so its id stays single. */
 const appointment=<Sheet icon={CalendarDays} title={t.appointment} id="dp-appointment">
    <Facts t={t} rows={[[t.position,emp.positionTitle],[t.department,emp.departmentName],[t.grade,null],[t.employment,label(emp.status,L)],[t.joined,hireDateText(emp,L==="fr",day)],
     [t.reportsTo,null],[t.room,(c?.consultationPoints??[]).join(", ")||null],[t.extension,null],[t.onCall,null]]}/>
   </Sheet>;
 const activityList=<Sheet icon={History} title={t.actTitle} id="dp-activity"><table className="list-rows"><caption><Missing why={t.activityWhy}/></caption>
   <thead><tr><th scope="col">{t.when}</th><th scope="col">{t.what}</th></tr></thead><tbody>
   {activity.phase==="reading"?<tr><td colSpan={2} role="status">…</td></tr>:(activity.data??[]).length===0?<tr><td colSpan={2}>{t.noActivity}</td></tr>
    :(activity.data??[]).map(a=><tr key={a.id||a.at}><td>{showTime(a.at)}</td><td>{activityWords(a,L)}</td></tr>)}</tbody></table></Sheet>;
 const panel:Record<Tab,ReactNode>={
  overview:<div className={p.stack}><div className={p.grid}>
   <Sheet icon={undefined} title={t.personal} id="dp-personal" actions={<Btn icon={Pencil} onClick={()=>setEditing(true)}>{t.requestChange}</Btn>}>
    <Facts t={t} rows={[[t.staffId,staffId],[t.surname,emp.familyName],[t.otherNames,emp.givenName],[t.sex,null],[t.dob,null],[t.nationality,null],[t.idCard,null],
     [t.telephone,has(c?.workPhone,c?.personalPhone)],[t.address,has(c?.addressLine,c?.city)],[t.emergency,has(c?.emergencyName,c?.emergencyPhone)],[t.languages,(c?.languages??[]).join(", ")||null]]}/>
   </Sheet>
   {appointment}
   <Sheet icon={BadgeCheck} title={t.licenceTitle} id="dp-licence-o" full>
    {creds.length===0?<p>{t.noCredentials}</p>:<Facts t={t} rows={creds.map(x=>[x.title,<>{label(x.status,L)} · {t.expires} {day(x.expiresOn)}</>] as [string,ReactNode])}/>}
   </Sheet>
  </div>
   <div id="dp-idcard"><DrawnIdCard lang={L} employment={emp} profile={c} credentials={data?.credentials??[]}/></div></div>,
  timetable:<DrawnSchedule lang={L} onLeave={()=>{setTab("leave");setAsking(true);}}/>,
  leave:<DrawnLeave lang={L} asking={asking} onAsk={setAsking}/>,
  attendance:<DrawnAttendance lang={L}/>,
  training:<DrawnTraining lang={L}/>,
  employment:<Sheet icon={Users} title={t.contractTitle} id="dp-contract">{contract?<Facts t={t} rows={[[t.employer,contract.employerCode],[t.basis,contract.payBasis],
   [t.from,day(contract.effectiveFrom)],[t.to,contract.effectiveTo?day(contract.effectiveTo):t.open],[t.status,label(emp.status,L)]]}/>:<p>{t.noContract}</p>}</Sheet>,
  pay:<DrawnPay lang={L} pay={data?.pay}/>,
  qualifications:<DrawnLicence lang={L} items={data?.credentials??[]} onDone={done}/>,
  job:<div className={p.stack}>{appointment}<Sheet icon={ShieldCheck} title={t.privTitle} id="dp-privileges"><table className="list-rows"><caption><Missing why={t.privilegesWhy}/></caption>
   <thead><tr><th scope="col">{L==="fr"?"Autorisé à":"Allowed to"}</th><th scope="col">{t.status}</th></tr></thead><tbody>
   {caps.phase==="reading"?<tr><td colSpan={2} role="status">…</td></tr>:(caps.data??[]).length===0?<tr><td colSpan={2}>{t.noPrivileges}</td></tr>
    :(caps.data??[]).map(c=><tr key={c}><td>{CAP_WORDS[c]?.[L]??c}</td><td><Pill tone="ok">{t.allowed}</Pill></td></tr>)}</tbody></table></Sheet></div>,
  documents:<div className={p.stack}><DrawnDocuments lang={L}/><Sheet icon={FileSignature} title={t.sigTitle} id="dp-signature"><SignerKeys lang={L}/><Missing why={t.signatureWhy}/>
   <Facts t={t} rows={[[t.stampName,[emp.givenName,emp.familyName].filter(Boolean).join(" ")||null],[t.position,emp.positionTitle],[t.staffId,staffId],
    [t.stampLicence,creds[0]?[creds[0].title,creds[0].number].filter(Boolean).join(" · "):null]]}/></Sheet></div>,
  contact:<div className={p.grid}>
   <Sheet icon={Contact} title={t.editTitle} id="dp-contact" actions={<Btn icon={Pencil} onClick={()=>setEditing(true)}>{t.requestChange}</Btn>}>
    <Facts t={t} rows={[[t.telephone,has(c?.workPhone,c?.personalPhone)],[t.address,has(c?.addressLine,c?.city)]]}/></Sheet>
   <Sheet icon={Contact} title={t.emergency} id="dp-emergency" actions={<Btn icon={Pencil} onClick={()=>setEditing(true)}>{t.requestChange}</Btn>}>
    <Facts t={t} rows={[[(L==="fr"?"Nom":"Name"),c?.emergencyName||null],[t.telephone,c?.emergencyPhone||null]]}/></Sheet>
  </div>,
  preferences:<Sheet icon={ArrowLeftRight} title={t.prefsTitle} id="dp-prefs">
   <div className={p.prefs}>
    <span id="dp-lang">{t.language}</span><div className={p.choice} role="group" aria-labelledby="dp-lang">{choose(L==="en","English",()=>setLang("en"))}{choose(L==="fr","Français",()=>setLang("fr"))}</div>
    <span id="dp-start">{t.startPage}</span><div className={p.choice} role="group" aria-labelledby="dp-start">{choose(startPage==="work",t.myWork,()=>keepStart("work"))}{choose(startPage==="queue",t.queue,()=>keepStart("queue"))}</div>
    <span id="dp-size">{t.textSize}</span><div className={p.choice} role="group" aria-labelledby="dp-size">{choose(textSize==="standard",t.standard,()=>{setSize("standard");setTextSize("standard");})}{choose(textSize==="large",t.large,()=>{setSize("large");setTextSize("large");})}</div>
   </div>
   <p className={p.note} id="dp-prefs-why">{t.prefsWhy}</p>
   <div className={p.prefs}><span id="dp-notify">{t.notify}</span></div>
   <NotificationPrefs lang={L}/>
  </Sheet>,
  security:<div className={p.stack}><Sheet icon={KeyRound} title={t.securityTitle} id="dp-security">
   <Facts t={t} rows={[[t.signin,t.signinValue]]}/>
   <p><Btn icon={KeyRound} href="/staff-signin/change-pin">{t.changePin}</Btn></p>
   <SignInHistory t={t} active={tab==="security"}/>
  </Sheet>{activityList}</div>};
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
