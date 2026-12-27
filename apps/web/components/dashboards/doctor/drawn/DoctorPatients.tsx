"use client";
/**
 * Patients, exactly as drawn (2-doctor.html, menu "Patients", generic page, 13 Dec 2026): the page buttons under the head (Consent; Register patient,
 * Health record, Emergency access), the head "Patients" with "Patient search · Find by name, MRN or phone" and the day chip, the tabs Patient
 * search / Patient identity profile, the "Patient search (n)" list (Patient, Sex and age, Last visit, State, Action: Open record).
 *
 * Reads (the same as before): with nothing typed, the doctor's patients of today (consultation queue and admitted patients); with two letters or
 * more, the hospital's patient search (registry search, one Idempotency-Key per search, CSRF header). Open record hands the patient to the
 * identity profile without the id in the address. The page buttons open drawn drawers on the existing services (PatientActions.tsx):
 * consent directive, registration with its duplicate check, the care chart, and the audited emergency access request.
 */
import {useEffect,useMemo,useState} from "react";
import {FileHeart,IdCard,LockOpen,MousePointerClick,Plus,Search,Signature,Stethoscope,User,UserPlus,Users,Activity,CalendarDays} from "lucide-react";
import {findPatients} from "../../../../lib/registry/find-patients";
import {QUEUE_API} from "../../../../lib/consultation/queue-client";
import {parseQueue,type QueueTicket} from "../../../../lib/dashboards/doctor.mjs";
import {usePatientIdentities} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {CONSULT_PRESS} from "../../../encounters/consult-press";
import {showDate} from "../../../../lib/facility-profile";
import {rowFacts} from "../../../../lib/consultation/queue-row-words.mjs";
import {useAutoRefresh} from "../../../../lib/app-shell/auto-refresh";
import {steady,useJsonRead} from "../DrawnMore";
import {GenericDrawn,type GenericScreen} from "./GenericDrawn";
import {ConsentDrawer,EmergencyDrawer,RecordDrawer,RegisterDrawer} from "./PatientActions";
import {PatientIdentityPanel} from "../../../registry/PatientIdentityPanel";
import {patientLabel} from "../../../shared-pickers/pickers";
import {Btn,Ic,Links,Page,PatientWho,Pill,Table,Unread,cx,fill,useLang,useToast,type Lang} from "./Kit";

type Visit={patientId:string;startedAt:string|null};
type Hit={id:string;mrn:string|null};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function parseVisits(body:unknown):Visit[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return items.filter((r):r is Record<string,unknown>=>!!r&&typeof r==="object"&&UUID.test(String((r as Record<string,unknown>).patientId))&&((r as Record<string,unknown>).stage==="ACTIVE"||(r as Record<string,unknown>).stage==="DISCHARGE_PLANNED"))
  .map(r=>({patientId:String(r.patientId).toLowerCase(),startedAt:typeof r.startedAt==="string"?r.startedAt:null}));
}
const TEXT={
 en:{list:"Patient search ({n})",search:"Search patient or MRN",open:"Open record",consult:"Consult",patient:"Patient",sexAge:"Sex and age",last:"Last visit",state:"State",action:"Action",active:"Active",
  showing:"Showing {a}–{b} of {n}",searching:"Searching…",searchFailed:"The search could not be run. Try again.",more:"Only the first {n} matches are shown. Type more of the name or the record number.",what:"your patients of today",whatQueue:"the patient queue",whatMine:"your open visits",mrn:"MRN: {m}",buttons:"Patient pages",
  consent:"Consent",register:"Register patient",record:"Health record",emergency:"Emergency access"},
 fr:{list:"Recherche de patient ({n})",search:"Chercher un patient ou un n° de dossier",open:"Ouvrir le dossier",consult:"Consulter",patient:"Patient",sexAge:"Sexe et âge",last:"Dernière visite",state:"État",action:"Action",active:"Actif",
  showing:"Affichage de {a} à {b} sur {n}",searching:"Recherche…",searchFailed:"La recherche n’a pas pu être faite. Réessayez.",more:"Seules les {n} premières correspondances sont affichées. Précisez le nom ou le n° de dossier.",what:"vos patients du jour",whatQueue:"la file d’attente",whatMine:"vos visites ouvertes",mrn:"N° de dossier : {m}",buttons:"Pages des patients",
  consent:"Consentement",register:"Enregistrer un patient",record:"Dossier de santé",emergency:"Accès d’urgence"},
} as const;
/** One search answers this many patients; a fuller answer is said on the page, never cut in silence. */
const SEARCH_LIMIT=20;
export const PATIENT_SCREENS:readonly GenericScreen[]=[
 {en:"Patient search",fr:"Recherche",lineEn:"Find by name, MRN or phone",lineFr:"Trouver par nom, n° de dossier ou téléphone",icon:User},
 {en:"Patient identity profile",fr:"Profil d’identité du patient",lineEn:"Who the patient is, from registration",lineFr:"Qui est le patient, d’après l’enregistrement",icon:User},
];

export function DoctorPatients({lang:asked,initialSub=0}:{lang?:Lang;initialSub?:number}){
 const lang=useLang(asked),t=TEXT[lang];
 const [sub,setSub]=useState(initialSub);
 const [again,setAgain]=useState(0);
 const queue=steady(useJsonRead<QueueTicket[]>(QUEUE_API,parseQueue,again));
 const mine=steady(useJsonRead<Visit[]>("/api/beds/proxy/encounter-worklist-mine",parseVisits,again));
 const today=useMemo(()=>{const seen=new Map<string,string|null>();
  for(const e of queue.data??[])if(!seen.has(e.patientId))seen.set(e.patientId,e.queuedAt??null);
  for(const v of mine.data??[])if(!seen.has(v.patientId))seen.set(v.patientId,v.startedAt);
  return [...seen].map(([id,at])=>({id,at,mrn:null as string|null}));},[queue.data,mine.data]);
 const [query,setQuery]=useState(""),[hits,setHits]=useState<{state:"idle"|"busy"|"ready"|"failed";rows:Hit[]}>({state:"idle",rows:[]});
 const q=query.trim();
 useEffect(()=>{
  if(q.length<2){setHits({state:"idle",rows:[]});return;}
  const c=new AbortController();setHits(h=>({state:"busy",rows:h.rows}));
  const timer=setTimeout(()=>{void (async()=>{
   try{
    const found=await findPatients(q,{signal:c.signal});
    if(c.signal.aborted)return;
    setHits(found.state==="ready"||found.state==="short"?{state:"ready",rows:found.patients.map(p=>({id:p.id,mrn:null}))}:{state:"failed",rows:[]});
   }catch{if(!c.signal.aborted)setHits({state:"failed",rows:[]});}
  })();},300);
  return()=>{clearTimeout(timer);c.abort();};
 },[q]);
 const searching=q.length>=2;
 const rows=searching?hits.rows.map(h=>({id:h.id,at:null as string|null,mrn:h.mrn})):today;
 const who=usePatientIdentities(rows.map(r=>r.id));
 const [open,setOpen]=useState<null|"consent"|"register"|"record"|"emergency">(null);
 useAutoRefresh(()=>setAgain(n=>n+1),!open&&!q&&sub===0);
 const [toast,say]=useToast();
 const choices=rows.filter(r=>UUID.test(r.id)).map(r=>({id:r.id,name:patientLabel(who[r.id]?{...who[r.id],age:null}:undefined,lang)+(r.mrn?" · "+r.mrn:"")}));
 const phase=queue.phase==="ready"||mine.phase==="ready"?"ready":queue.phase==="reading"||mine.phase==="reading"?"reading":queue.phase;
 return <Page data-drawn-doctor="patients">
  {/* Page buttons under the title, at the right (drawn .mc-actions): GenericDrawn places them after its head. */}
  <GenericDrawn item={{en:"Patients",fr:"Patients"}} icon={User} screens={PATIENT_SCREENS} sub={sub} onSub={setSub} lang={lang}
   actions={<Links label={t.buttons}><Btn icon={Signature} onClick={()=>setOpen("consent")}>{t.consent}</Btn><Btn icon={UserPlus} onClick={()=>setOpen("register")}>{t.register}</Btn><Btn icon={FileHeart} onClick={()=>setOpen("record")}>{t.record}</Btn><Btn icon={LockOpen} onClick={()=>setOpen("emergency")}>{t.emergency}</Btn></Links>}>
   {sub===1?<PatientIdentityPanel screen="M01-S03"/>:
   <section className={cx.card} aria-labelledby="pt-list">
    <div className={cx.cardHead}><h2 className={cx.h2} id="pt-list"><span className={cx.h2Icon} aria-hidden="true"><Ic icon={User}/></span>{fill(t.list,{n:rows.length})}</h2>
     <span className={cx.f}><input className={cx.in+" "+cx.search} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.search} aria-label={t.search}/>
      <Btn primary icon={Plus} onClick={()=>setOpen("record")}>{t.open}</Btn></span></div>
    <p className={cx.showing} aria-live="polite">{searching&&hits.state==="busy"?t.searching:searching&&hits.state==="failed"?t.searchFailed:fill(t.showing,{a:rows.length?1:0,b:rows.length,n:rows.length})}</p>
    {searching&&hits.state==="ready"&&hits.rows.length>=SEARCH_LIMIT&&<p className={cx.showing}>{fill(t.more,{n:SEARCH_LIMIT})}</p>}
    {!searching&&<Unread phase={phase} lang={lang} what={t.what}/>}
    {/* One of the two lists behind this page did not answer: the rows shown are not all of them, and the page says so. */}
    {!searching&&phase==="ready"&&[queue.phase,mine.phase].filter(p=>p!=="ready").map((p,i)=><Unread key={i} phase={p} lang={lang} what={queue.phase==="ready"?t.whatMine:t.whatQueue}/>)}
    {(searching||phase==="ready")&&<Table lang={lang} caption={fill(t.list,{n:rows.length})} empty={rows.length===0} cols={[{icon:User,label:t.patient},{icon:Users,label:t.sexAge},{icon:CalendarDays,label:t.last},{icon:Activity,label:t.state},{icon:MousePointerClick,label:t.action}]}>
     {rows.map(r=><tr key={r.id}>
      <td><PatientWho who={who[r.id]} lang={lang} line={r.mrn?fill(t.mrn,{m:r.mrn}):null}/></td>
      <td>{who[r.id]&&!who[r.id].loading?rowFacts({administrativeSex:who[r.id].sex??null,ageYears:who[r.id].age,ageMonths:who[r.id].ageMonths,ageEstimated:who[r.id].ageEstimated},lang)||"—":"—"}</td>
      <td>{r.at?showDate(r.at,lang):"—"}</td>
      <td><Pill tone="ok">{t.active}</Pill></td>
      <td><span data-row-actions=""><PatientTaskLink query={CONSULT_PRESS} screen="M05-S01" patient={r.id} className={cx.sm+" "+cx.consult}><Ic icon={Stethoscope}/>{t.consult}</PatientTaskLink>
        <PatientTaskLink screen="M01-S03" patient={r.id} className={cx.sm}><Ic icon={FileHeart}/>{t.open}</PatientTaskLink></span></td>
     </tr>)}
    </Table>}
   </section>}
  </GenericDrawn>
  <div className={cx.end}/>
  {open==="consent"&&<ConsentDrawer lang={lang} patients={choices} onClose={()=>setOpen(null)} onDone={say}/>}
  {open==="register"&&<RegisterDrawer lang={lang} onClose={()=>setOpen(null)} onDone={say}/>}
  {open==="record"&&<RecordDrawer lang={lang} patients={choices} onClose={()=>setOpen(null)}/>}
  {open==="emergency"&&<EmergencyDrawer lang={lang} patients={choices} onClose={()=>setOpen(null)} onDone={say}/>}
  {toast}
  <span hidden><IdCard/><Search/></span>
 </Page>;
}
export default DoctorPatients;
