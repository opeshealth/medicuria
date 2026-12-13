"use client";
/**
 * Three drawn doctor screens that had no page yet (2-doctor.html, 14 Dec 2026):
 * - TheatreList: yTheatre(): Back, "Theatre list / Today's operations and safety checks", the "Today, <d Mon>" list (Time, Patient, Operation,
 *   Surgeon, Safety checklist, Action) and the "Surgical safety" drawer with the three checks (YCHK) and Save (steps in order).
 * - DeathRecord: yDeath(): Back, "Record a death", the patient, the note, Confirmation (date and time, place, the four signs), Cause of death
 *   (direct cause, due to, underlying condition, manner), Family and next steps, Sign death record, then the PIN drawer and Sign.
 * - MobileProfile: mobilePage(): "My profile on a phone", Back to profile, and the four phones (Profile, Preferences, Staff ID, Schedule).
 * The theatre list and the death record have no service yet: the list says so, and the final Save or Sign says nothing was saved. The
 * mobile profile shows only what the profile page has read.
 */
import {useState,type ReactNode} from "react";
import {ArrowLeft,Banknote,Bell,Calendar,CalendarDays,Award,ChevronRight,Check,FileBadge,FlaskConical,House,IdCard,Info,ListChecks,Lock,LogOut,MapPin,MousePointerClick,
 PenLine,Scissors,Settings,Signature,Smartphone,TreePalm,TriangleAlert,User,Users,ClipboardPlus,Save} from "lucide-react";
import {Acts,Btn,Card,Drawer,Field,Head,Ic,ListBar,NOT_SAVED,Page,Pill,Table,cx,dayWords,useLang,type Lang} from "./Kit";
import m from "./more-screens.module.css";

const YCHK={en:["Sign in: identity, site, consent, allergy","Time out: team names, procedure, antibiotic","Sign out: counts correct, samples labelled"],
 fr:["Accueil : identité, site, consentement, allergie","Pause : noms de l’équipe, intervention, antibiotique","Sortie : comptes justes, prélèvements étiquetés"]} as const;
const T={
 en:{back:"Back",theatre:"Theatre list",theatreLine:"Today's operations and safety checks",today:"Today, {d}",time:"Time",patient:"Patient",operation:"Operation",surgeon:"Surgeon",
  safety:"Safety checklist",action:"Action",checklist:"Checklist",noList:"The theatre list is not connected to the hospital system yet.",safetyTitle:"Surgical safety",save:"Save",order:"Do the steps in order",
  death:"Record a death",deathLine:"Confirm a death and record its cause",deathNote:"Only a doctor can confirm a death. A signed record cannot be changed, only amended.",
  confirmation:"Confirmation",when:"Date and time of death *",place:"Place",places:["Medical ward","Emergency","Intensive care","On arrival"],
  signs:["No heart sounds or pulse","No breathing","Pupils fixed","Observed for 5 minutes"],cause:"Cause of death",direct:"Direct cause *",dueTo:"Due to",underlying:"Underlying condition",
  manner:"Manner",manners:["Natural","Accident","Violence","Unknown (refer to authorities)"],family:"Family and next steps",told:"Family member told",
  next:["Body transferred to mortuary","Belongings listed and handed over"],sign:"Sign death record",signShort:"Sign",pin:"Your PIN *",needTime:"Give the time and the direct cause",
  needSigns:"Tick every sign of death",needPin:"Enter your PIN",noPatient:"No patient chosen",noAllergy:"No known allergy"},
 fr:{back:"Retour",theatre:"Programme opératoire",theatreLine:"Les interventions du jour et les contrôles de sécurité",today:"Aujourd’hui, {d}",time:"Heure",patient:"Patient",operation:"Intervention",surgeon:"Chirurgien",
  safety:"Liste de sécurité",action:"Action",checklist:"Liste",noList:"Le programme opératoire n’est pas encore relié au système de l’hôpital.",safetyTitle:"Sécurité chirurgicale",save:"Enregistrer",order:"Faites les étapes dans l’ordre",
  death:"Déclarer un décès",deathLine:"Confirmer un décès et en noter la cause",deathNote:"Seul un médecin peut confirmer un décès. Un acte signé ne peut pas être modifié, seulement amendé.",
  confirmation:"Confirmation",when:"Date et heure du décès *",place:"Lieu",places:["Service de médecine","Urgences","Soins intensifs","À l’arrivée"],
  signs:["Pas de bruits du cœur ni de pouls","Pas de respiration","Pupilles fixes","Observé pendant 5 minutes"],cause:"Cause du décès",direct:"Cause directe *",dueTo:"Due à",underlying:"Affection sous-jacente",
  manner:"Circonstance",manners:["Naturelle","Accident","Violence","Inconnue (signaler aux autorités)"],family:"Famille et suite",told:"Membre de la famille informé",
  next:["Corps transféré à la morgue","Effets personnels listés et remis"],sign:"Signer l’acte de décès",signShort:"Signer",pin:"Votre code PIN *",needTime:"Indiquez l’heure et la cause directe",
  needSigns:"Cochez chaque signe de décès",needPin:"Saisissez votre code PIN",noPatient:"Aucun patient choisi",noAllergy:"Aucune allergie connue"},
} as const;
const todayIso=()=>new Date().toISOString().slice(0,10);

/** yTheatre(): the drawn theatre list. No theatre service is connected: the list says so. */
export function TheatreList({onBack,lang:asked}:{onBack:()=>void;lang?:Lang}){
 const lang=useLang(asked),t=T[lang];const [q,setQ]=useState("");
 return <Page data-drawn-doctor="theatre-list">
  <Head icon={Scissors} title={t.theatre} line={t.theatreLine} id="th-title" back={<Btn icon={ArrowLeft} onClick={onBack}>{t.back}</Btn>}/>
  <Card icon={CalendarDays} title={t.today.replace("{d}",dayWords(todayIso(),lang,false))} id="th-today">
   <ListBar q={q} onQ={setQ} shown={0} total={0} lang={lang}/>
   <Table lang={lang} caption={t.theatre} cols={[{icon:CalendarDays,label:t.time},{icon:User,label:t.patient},{icon:Scissors,label:t.operation},{icon:Users,label:t.surgeon},{icon:ListChecks,label:t.safety},{icon:MousePointerClick,label:t.action}]}>
    <tr><td colSpan={6} role="status">{t.noList}</td></tr>
   </Table>
  </Card>
  <div className={cx.end}/>
 </Page>;
}

/** The "Surgical safety" drawer of a theatre row, as drawn: the three checks in order, then Save. Kept for when the list is connected. */
export function SafetyChecklist({patient,done,onClose,lang:asked}:{patient:string;done:number;onClose:()=>void;lang?:Lang}){
 const lang=useLang(asked),t=T[lang];const [c,setC]=useState([0,1,2].map(i=>i<done)),[err,setErr]=useState(""),[said,setSaid]=useState(false);
 return <Drawer title={t.safetyTitle+" · "+patient} onClose={onClose} width={560} lang={lang}>
  {YCHK[lang].map((w,i)=><label key={w} className={m.check}><input type="checkbox" checked={c[i]} onChange={e=>setC(x=>x.map((v,k)=>k===i?e.target.checked:v))}/> {w}</label>)}
  {err&&<p role="alert" className={m.err}>{err}</p>}
  <Acts><Btn primary icon={Check} onClick={()=>{const n=c.indexOf(false),d=n<0?3:n;if(c.slice(d).some(Boolean)){setSaid(false);return setErr(t.order);}setErr("");setSaid(true);}}>{t.save}</Btn></Acts>
  <p role="status" className={m.saved}>{said?NOT_SAVED[lang]:""}</p>
 </Drawer>;
}

function Labelled({icon,children,id}:{icon:typeof User;children:ReactNode;id:string}){return <label htmlFor={id} className={m.lbl}><Ic icon={icon}/>{children}</label>;}

/** yDeath(): the drawn death record. The form checks as drawn; Sign asks for the PIN; the final Sign says nothing was saved. */
export function DeathRecord({onBack,patient,lang:asked}:{onBack:()=>void;patient?:ReactNode;lang?:Lang}){
 const lang=useLang(asked),t=T[lang];
 const [when,setWhen]=useState(""),[direct,setDirect]=useState(""),[signs,setSigns]=useState([false,false,false,false]),[err,setErr]=useState(""),[pin,setPin]=useState(""),[signing,setSigning]=useState(false),[said,setSaid]=useState(false);
 const sign=()=>{if(!when||!direct.trim())return setErr(t.needTime);if(signs.some(x=>!x))return setErr(t.needSigns);setErr("");setPin("");setSaid(false);setSigning(true);};
 return <Page data-drawn-doctor="death-record">
  <Head icon={FileBadge} title={t.death} line={t.deathLine} id="dr-title" back={<Btn icon={ArrowLeft} onClick={onBack}>{t.back}</Btn>}/>
  <div className={m.who}>{patient??<span className={m.none}><Ic icon={User}/>{t.noPatient}</span>}</div>
  <p className={m.note}><Ic icon={Info}/>{t.deathNote}</p>
  <div className={m.form}>
   <Card icon={FileBadge} title={t.confirmation} id="dr-conf">
    <div className={m.two}>
     <div><Labelled icon={CalendarDays} id="dr-when">{t.when}</Labelled><input id="dr-when" className={cx.in} type="datetime-local" value={when} onChange={e=>setWhen(e.target.value)}/></div>
     <div><Labelled icon={MapPin} id="dr-place">{t.place}</Labelled><select id="dr-place" className={cx.in}>{t.places.map(p=><option key={p}>{p}</option>)}</select></div>
    </div>
    {t.signs.map((w,i)=><label key={w} className={m.check}><input type="checkbox" checked={signs[i]} onChange={e=>setSigns(x=>x.map((v,k)=>k===i?e.target.checked:v))}/> {w}</label>)}
   </Card>
   <Card icon={ClipboardPlus} title={t.cause} id="dr-cause">
    <Labelled icon={ClipboardPlus} id="dr-direct">{t.direct}</Labelled><input id="dr-direct" className={cx.in} value={direct} onChange={e=>setDirect(e.target.value)}/>
    <Labelled icon={CalendarDays} id="dr-due">{t.dueTo}</Labelled><input id="dr-due" className={cx.in}/>
    <Labelled icon={ClipboardPlus} id="dr-under">{t.underlying}</Labelled><input id="dr-under" className={cx.in}/>
    <Labelled icon={ClipboardPlus} id="dr-manner">{t.manner}</Labelled><select id="dr-manner" className={cx.in}>{t.manners.map(p=><option key={p}>{p}</option>)}</select>
   </Card>
   <Card icon={Users} title={t.family} id="dr-family">
    <Labelled icon={Users} id="dr-told">{t.told}</Labelled><input id="dr-told" className={cx.in}/>
    {t.next.map(w=><label key={w} className={m.check}><input type="checkbox"/> {w}</label>)}
    {err&&<p role="alert" className={m.err}>{err}</p>}
    <Acts><Btn primary icon={Signature} onClick={sign}>{t.sign}</Btn></Acts>
   </Card>
  </div>
  {signing&&<Drawer title={t.sign} onClose={()=>setSigning(false)} lang={lang}>
   <Field label={t.pin} id="dr-pin"><input id="dr-pin" className={cx.in} type="password" inputMode="numeric" maxLength={8} autoComplete="off" value={pin} onChange={e=>setPin(e.target.value)}/></Field>
   {pin.length>0&&pin.length<4&&<p role="alert" className={m.err}>{t.needPin}</p>}
   <Acts><Btn primary icon={Signature} onClick={()=>{if(pin.length<4){setSaid(false);return;}setSaid(true);}}>{t.signShort}</Btn></Acts>
   <p role="status" className={m.saved}>{said?NOT_SAVED[lang]:""}</p>
  </Drawer>}
  <div className={cx.end}/>
 </Page>;
}

const MW={
 en:{title:"My profile on a phone",back:"Back to profile",profile:"Profile",myProfile:"My profile",prefs:"Preferences",staffId:"Staff ID",idCard:"Staff ID card",schedule:"Schedule",mySchedule:"My schedule",
  staffWord:"Staff ID",onDuty:"On duty",card:"Staff identity card",show:"Show at the door to be scanned",valid:"Valid to {d}",rows:{id:"Staff ID card",schedule:"Schedule",leave:"Leave",pay:"My pay",licence:"Licence",signature:"Signature",prefs:"Preferences",security:"Security",signOut:"Sign out"},
  pin:"PIN",active:"Active",tabs:["My work","Patients","Results","Profile"],save:"Save",noSchedule:"Your schedule is not connected to this view yet.",
  pref:{Language:["English","Français"],"Start page":["My work","Patient queue"],"Text size":["Standard","Large"],"Notify me of results":["All","Critical only"]}},
 fr:{title:"Mon profil sur un téléphone",back:"Retour au profil",profile:"Profil",myProfile:"Mon profil",prefs:"Préférences",staffId:"Carte",idCard:"Carte professionnelle",schedule:"Planning",mySchedule:"Mon planning",
  staffWord:"Matricule",onDuty:"En service",card:"Carte d’identité professionnelle",show:"À montrer à l’entrée pour être scannée",valid:"Valable jusqu’au {d}",rows:{id:"Carte professionnelle",schedule:"Planning",leave:"Congés",pay:"Ma paie",licence:"Autorisation d’exercer",signature:"Signature",prefs:"Préférences",security:"Sécurité",signOut:"Se déconnecter"},
  pin:"PIN",active:"Active",tabs:["Mon travail","Patients","Résultats","Profil"],save:"Enregistrer",noSchedule:"Votre planning n’est pas encore relié à cette vue.",
  pref:{Langue:["English","Français"],"Page d’accueil":["Mon travail","File des patients"],"Taille du texte":["Normale","Grande"],"M’avertir des résultats":["Tous","Critiques seulement"]}},
} as const;

function Phone({label,title,children}:{label:string;title:string;children:ReactNode}){
 const lang=useLang();const w=MW[lang];const icons=[House,Users,FlaskConical,User];
 return <div><div className={m.phoneLabel}>{label}</div><div className={m.phone} role="group" aria-label={label}>
  <div className={m.bar}><Ic icon={ArrowLeft}/><b>{title}</b><Ic icon={Bell}/></div>
  <div className={m.body}>{children}</div>
  <div className={m.tabs}>{w.tabs.map((x,i)=><div key={x} className={i===3?m.on:undefined}><div className={m.tabIc}><Ic icon={icons[i]}/></div>{x}</div>)}</div>
 </div></div>;
}

export type MobileFacts={name:string;role:string;staffId:string|null;onDuty:boolean;licenceActive:boolean;hospital:string;qr:string|null;validTo:string|null};
/** mobilePage(): the four drawn phones, filled only with what the profile page read. */
export function MobileProfile({facts,onBack,lang:asked}:{facts:MobileFacts;onBack:()=>void;lang?:Lang}){
 const lang=useLang(asked),w=MW[lang];
 const [pv,setPv]=useState<Record<string,number>>({}),[said,setSaid]=useState(false);
 const row=(icon:typeof User,l:string,v?:string)=><div className={m.row}><span className={m.rowIc}><Ic icon={icon}/></span><span className={m.flex}>{l}</span>{v&&<small>{v}</small>}<Ic icon={ChevronRight}/></div>;
 return <Page data-drawn-doctor="mobile-profile">
  <div className={m.top}><b className={m.big}>{w.title}</b><Btn icon={ArrowLeft} onClick={onBack}>{w.back}</Btn></div>
  <div className={m.phones}>
   <Phone label={w.profile} title={w.myProfile}>
    <div className={m.box}><div className={m.center}><div className={m.avatar}><Ic icon={User}/></div><b className={m.name}>{facts.name}</b><small>{facts.role}</small>
     {facts.onDuty&&<div className={m.mt8}><Pill tone="ok">{w.onDuty}</Pill></div>}{facts.staffId&&<small className={m.mt6}>{w.staffWord} {facts.staffId}</small>}</div></div>
    <div className={m.box}>{row(IdCard,w.rows.id)}{row(Calendar,w.rows.schedule)}{row(TreePalm,w.rows.leave)}{row(Banknote,w.rows.pay,w.pin)}{row(Award,w.rows.licence,facts.licenceActive?w.active:undefined)}
     {row(PenLine,w.rows.signature)}{row(Settings,w.rows.prefs)}{row(Lock,w.rows.security)}{row(LogOut,w.rows.signOut)}</div>
   </Phone>
   <Phone label={w.prefs} title={w.prefs}>
    <div className={m.box}>{Object.entries(w.pref as Record<string,readonly string[]>).map(([k,o])=><div key={k} className={m.pref}><b>{k}</b><span className={m.prefBtns}>{o.map((x,i)=>
     <button key={x} type="button" className={m.pb+((pv[k]??0)===i?" "+m.pbOn:"")} aria-pressed={(pv[k]??0)===i} onClick={()=>{setPv(v=>({...v,[k]:i}));setSaid(false);}}><Ic icon={ChevronRight}/>{x}</button>)}</span></div>)}</div>
    <button type="button" className={m.saveBtn} onClick={()=>setSaid(true)}><Ic icon={Save}/>{w.save}</button>
    <p role="status" className={m.saved}>{said?NOT_SAVED[lang]:""}</p>
   </Phone>
   <Phone label={w.staffId} title={w.idCard}>
    <div className={m.id}><div className={m.idHead}><b>{facts.hospital}</b><div className={m.small11}>{w.card}</div></div>
     <div className={m.idFace}><Ic icon={User}/></div><b className={m.idName}>{facts.name}</b><div className={m.idRole}>{facts.role.split(" · ")[0].toUpperCase()}</div>
     <small>{[facts.staffId,facts.validTo?w.valid.replace("{d}",facts.validTo):null].filter(Boolean).join(" · ")}</small>
     {facts.qr&&<div className={m.qr}><img src={facts.qr} alt={facts.staffId??""}/></div>}</div>
    <p className={m.show}>{w.show}</p>
   </Phone>
   <Phone label={w.schedule} title={w.mySchedule}>
    <div className={m.box}><p className={m.none} role="status">{w.noSchedule}</p></div>
   </Phone>
  </div>
  <div className={cx.end}/>
 </Page>;
}
