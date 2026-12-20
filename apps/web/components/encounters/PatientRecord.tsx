"use client";
/**
 * One record per patient (2-doctor.html, 17 Dec 2026): twelve tabs (Summary, Triage, Consultations, Vitals, Results, Orders & prescriptions,
 * Problems & allergies, Notes, Visits, Documents & referrals, Admission, Bills & payments) and "Print summary", the complete record.
 * Read only, on endpoints that exist: the patient's visits, the latest visit's diagnoses, notes, vitals and bed, allergies, prescriptions,
 * laboratory and imaging, referrals. The consultations' screens that only make sense for one patient (notes, diagnoses, vital signs, allergies,
 * specialty assessments; formerly under "More screens" on the Consultations page, moved by the owner's decision of 18 Dec 2026) open from the
 * Summary tab's "More for this patient" list with this patient and visit handed over; each is listed only when the signed-in menu can open it. A tab with no service behind it says "Not connected" and why. "View" on a consultation opens its detail page.
 */
import {Fragment,useEffect,useRef,useState,type ComponentType,type ReactNode,type SVGProps} from "react";
import {Activity,BedDouble,CircleDashed,ClipboardList,FileText,FlaskConical,HeartPulse,History,LayoutDashboard,Pill,Printer,Receipt,ShieldAlert,Stethoscope,StickyNote,Eye,ArrowRightLeft,ClipboardCheck,Plus,Send,FilePen} from "lucide-react";
import {Dw2} from "../drawn/Dw2";
import {allergyCall} from "../../lib/allergies/client";
import {showDate,showTime} from "../../lib/facility-profile";
import {rowFacts} from "../../lib/consultation/queue-row-words.mjs";
import {printElement} from "../consultation/print-document";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {PatientTaskLink} from "./PatientTaskLink";
import {ConsultationRecord} from "./ConsultationRecord";
import {
 UUID,listOf,parseDiagnoses,parseImaging,parseLabOrders,parseMeds,parseNoteIndex,parseVisits,str,timeOf,useParsed,useReads,type Row
} from "./record-data";
import r from "./record.module.css";
import m from "../dashboards/doctor/drawn-more.module.css";
import {ChevronRight} from "lucide-react";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useSidebarRoutes} from "../app-shell/ShellControls";
import {CONSULTATION_GROUPS} from "./ConsultationsPage";

type Lang="en"|"fr";
type Icon=ComponentType<SVGProps<SVGSVGElement>>;
type TabKey="summary"|"triage"|"consultations"|"vitals"|"results"|"orders"|"problems"|"notes"|"visits"|"documents"|"admission"|"bills";
const TABS:{key:TabKey;icon:Icon}[]=[
 {key:"summary",icon:LayoutDashboard},{key:"triage",icon:ClipboardList},{key:"consultations",icon:Stethoscope},{key:"vitals",icon:HeartPulse},{key:"results",icon:FlaskConical},
 {key:"orders",icon:Pill},{key:"problems",icon:ShieldAlert},{key:"notes",icon:StickyNote},{key:"visits",icon:History},{key:"documents",icon:FileText},{key:"admission",icon:BedDouble},{key:"bills",icon:Receipt},
];
const VITALS=[["BODY_TEMPERATURE","temp"],["BP_SYSTOLIC","sys"],["BP_DIASTOLIC","dia"],["HEART_RATE","pulse"],["SPO2_ROOM_AIR","spo2"],["BODY_WEIGHT","weight"]] as const;
const T={
 en:{tabs:{summary:"Summary",triage:"Triage",consultations:"Consultations",vitals:"Vitals",results:"Results",orders:"Orders & prescriptions",problems:"Problems & allergies",notes:"Notes",
   visits:"Visits",documents:"Documents & referrals",admission:"Admission",bills:"Bills & payments"},
  record:"Patient record",tablist:"Patient record sections",print:"Print summary",view:"View",consult:"Consult",wardRound:"Ward round",transfer:"Transfer",
  reading:"Reading…",denied:"Your role cannot read this.",failed:"Could not be read. This does not mean there is nothing.",none:"Nothing recorded.",nc:"Not connected: {r}",
  date:"Date",stage:"State",time:"Time",temp:"Temp °C",bp:"Blood pressure",pulse:"Pulse",spo2:"SpO₂",weight:"Weight",test:"Test",status:"State",requested:"Requested",study:"Study",
  medicine:"Medicine",prescribedAt:"Ordered",problem:"Problem",allergy:"Allergy",reaction:"Reaction",title:"Title",urgency:"Urgency",side:"Side",updated:"Updated",ward:"Ward",bed:"Bed",
  summaryFacts:"Allergies, active problems and the latest visit are shown here; the other tabs hold the rest.",allergies:"Allergies",noKnown:"No known allergy recorded.",activeDx:"Active problems",
  latest:"Latest visit",noVisit:"This patient has no visit on record.",triageWhy:"your role cannot read this visit's triage record",
  billsWhy:"no read lists a patient's bills and payments for the doctor's role",docsWhy:"no read lists the documents issued to a patient for the doctor's role",
  notAdmitted:"Not admitted: this visit has no bed.",checkCode:"Check code",checkWhy:"no service issues a patient-record check code yet",
  actions:"Record actions",vitalsAct:"Record vitals",lab:"Order lab",img:"Order imaging",rx:"Prescribe",refer:"Refer",follow:"Follow-up",admit:"Admit",
  more:"More for this patient",completeRecord:"Complete patient record",consultationsTitle:"Consultations",visitsOf:"Visit",noPlacement:"The bed service could not be read.",
  triageAnswers:"Triage answers",qReason:"Why did you come today?",qAssessment:"Triage assessment",qAddendum:"Added later",question:"Question asked at triage",answer:"Answer",addDx:"Add diagnosis",addAllergy:"Add allergy",signSend:"Sign and send to pharmacy",addAmend:"Add amendment"},
 fr:{tabs:{summary:"Résumé",triage:"Triage",consultations:"Consultations",vitals:"Constantes",results:"Résultats",orders:"Demandes et prescriptions",problems:"Problèmes et allergies",notes:"Notes",
   visits:"Visites",documents:"Documents et orientations",admission:"Admission",bills:"Factures et paiements"},
  record:"Dossier du patient",tablist:"Sections du dossier du patient",print:"Imprimer le résumé",view:"Voir",consult:"Consulter",wardRound:"Tournée",transfer:"Transfert",
  reading:"Lecture…",denied:"Votre rôle ne peut pas lire ceci.",failed:"Lecture impossible. Cela ne signifie pas qu’il n’y a rien.",none:"Rien d’enregistré.",nc:"Pas encore relié : {r}",
  date:"Date",stage:"État",time:"Heure",temp:"Temp °C",bp:"Tension",pulse:"Pouls",spo2:"SpO₂",weight:"Poids",test:"Analyse",status:"État",requested:"Demandé",study:"Examen",
  medicine:"Médicament",prescribedAt:"Prescrit",problem:"Problème",allergy:"Allergie",reaction:"Réaction",title:"Titre",urgency:"Urgence",side:"Sens",updated:"Mis à jour",ward:"Service",bed:"Lit",
  summaryFacts:"Les allergies, les problèmes actifs et la dernière visite sont ici ; les autres onglets contiennent le reste.",allergies:"Allergies",noKnown:"Aucune allergie connue enregistrée.",activeDx:"Problèmes actifs",
  latest:"Dernière visite",noVisit:"Ce patient n’a aucune visite enregistrée.",triageWhy:"votre rôle ne peut pas lire le dossier de triage de cette visite",
  billsWhy:"aucune lecture ne liste les factures et paiements d’un patient pour le rôle du médecin",docsWhy:"aucune lecture ne liste les documents délivrés à un patient pour le rôle du médecin",
  notAdmitted:"Non hospitalisé : cette visite n’a pas de lit.",checkCode:"Code de contrôle",checkWhy:"aucun service ne délivre encore de code de contrôle du dossier patient",
  actions:"Actions du dossier",vitalsAct:"Enregistrer les constantes",lab:"Demander une analyse",img:"Demander une imagerie",rx:"Prescrire",refer:"Orienter",follow:"Suivi",admit:"Hospitaliser",
  more:"Plus pour ce patient",completeRecord:"Dossier complet du patient",consultationsTitle:"Consultations",visitsOf:"Visite",noPlacement:"Le service des lits n’a pas pu être lu.",
  triageAnswers:"Réponses du triage",qReason:"Pourquoi venez-vous aujourd’hui ?",qAssessment:"Évaluation du triage",qAddendum:"Ajout ultérieur",question:"Question posée au triage",answer:"Réponse",addDx:"Ajouter un diagnostic",addAllergy:"Ajouter une allergie",signSend:"Signer et envoyer à la pharmacie",addAmend:"Ajouter un amendement"},
} as const;

/** The drawn names of the "More for this patient" screens (2-doctor.html G.Consultations), where they differ from the catalog. */
const DRAWN_LABEL:Record<string,{en:string;fr:string}>={
 "M05-S05":{en:"Signed notes and amendments",fr:"Notes signées et amendements"},
 "M17-S01":{en:"Specialty worklist",fr:"Liste de travail spécialisée"},
 "M17-S02":{en:"Specialty enrolment",fr:"Inscription en spécialité"},
 "M17-S03":{en:"Specialty overview",fr:"Vue d’ensemble spécialisée"},
};

type Allergy={substance:string;reaction:string;status:string};


export function PatientRecord({patientId,encounterId,lang,initialTab="summary"}:{patientId:string;encounterId?:string|null;lang:Lang;initialTab?:TabKey}){
 const t=T[lang],p=patientId.toLowerCase();
 const [tab,setTab]=useState<TabKey>(initialTab);
 const [detail,setDetail]=useState<string|null>(null);
 const identity=usePatientIdentities([patientId])[patientId];
 const VIS=`/api/beds/proxy/encounter-worklist-patient/${p}`,MED=`/api/medication/proxy/patientOrders/${p}`,LAB=`/api/lab/proxy/patients/${p}/orders`,REF="/api/referrals/proxy/page?limit=50";
 const IR="/api/imaging/proxy/worklists/requests",IS="/api/imaging/proxy/worklists/results";
 const base1=useReads([VIS,MED,LAB,REF,IR,IS]);
 const visits=useParsed(base1,VIS,b=>parseVisits(b,p));
 const e=(encounterId&&UUID.test(encounterId)?encounterId.toLowerCase():visits.data?.[0]?.encounterId)??null;
 const base=e?`/api/clinical/longitudinal/${p}/${e}/`:null;
 const NI=base&&base+"note-index",DX=e&&`/api/diagnoses/proxy/lineage/${e}`,PL=e&&`/api/beds/proxy/placement/${e}`;
 const obsUrls=base?VITALS.map(([code])=>`${base}observations?code=${code}&limit=20`):[];
 const TR=e?`/api/clinical/triage/consultation/queue/encounter/${e}/triage`:null;
 const visit=useReads([NI||null,DX||null,PL||null,TR,...obsUrls]);
 // The triage record of this visit (same per-visit read as QueueTriageRecord): why the patient came, the assessment and addenda as question and answer.
 const triage=useParsed(visit,TR,b=>{const v=b as {patientId?:unknown;arrivalReason?:unknown;narrative?:unknown;addenda?:unknown}|null;
  if(!v||typeof v!=="object")return null;
  if(typeof v.patientId==="string"&&v.patientId.toLowerCase()!==p)return null;
  const rows:[string,string][]=[];
  if(typeof v.arrivalReason==="string"&&v.arrivalReason)rows.push([t.qReason,v.arrivalReason]);
  if(typeof v.narrative==="string"&&v.narrative)rows.push([t.qAssessment,v.narrative]);
  if(Array.isArray(v.addenda))v.addenda.filter((a):a is string=>typeof a==="string"&&!!a).forEach(a=>rows.push([t.qAddendum,a]));
  return rows;});
 const meds=useParsed(base1,MED,parseMeds),labs=useParsed(base1,LAB,parseLabOrders),notes=useParsed(visit,NI||null,parseNoteIndex),dx=useParsed(visit,DX||null,parseDiagnoses);
 const imaging=(()=>{const a=base1[IR],b=base1[IS];return a?.phase==="ready"||b?.phase==="ready"?parseImaging(a?.body,b?.body,p):null;})();
 const referrals=useParsed(base1,REF,b=>{const l=listOf(b,["items","referrals"]);return l?l.filter(x=>(str(x.patient_ref)||str(x.patientRef)||str(x.patientId)).toLowerCase()===p):null;});
 const place=useParsed(visit,PL||null,b=>b&&typeof b==="object"?b as Row:null);
 const [allergies,setAllergies]=useState<{phase:"reading"|"ready"|"failed";rows:Allergy[]}>({phase:"reading",rows:[]});
 useEffect(()=>{let live=true;void allergyCall<{entries?:Row[]}>("GET","summary/"+p).then(res=>{if(!live)return;
  const entries=res.ok?res.data?.entries:undefined;
  if(!Array.isArray(entries)){setAllergies({phase:"failed",rows:[]});return;}
  setAllergies({phase:"ready",rows:entries.filter(x=>str(x.clinicalStatus)==="active").map(x=>{const s=x.substance as Row|undefined;return {substance:str(s?.display)||str(s?.text)||"—",reaction:str(x.reactionText)||str(x.reaction),status:str(x.criticality)};})});});
  return()=>{live=false;};},[p]);
 const vitals=(()=>{
  const by=new Map<string,Record<string,string>>();
  VITALS.forEach(([code,col],i)=>{const url=obsUrls[i];const s=url?visit[url]:undefined;if(s?.phase!=="ready")return;
   for(const o of (listOf(s.body,["observations"])??[]) as Row[]){const at=timeOf(o,["measuredAt"]);if(!at||/^(REJECTED|INVALIDATED|CORRECTED|SUPERSEDED)/.test(str(o.status)))continue;
    const row=by.get(at)??{};row[col]=str(o.value)+(str(o.unit)&&col!=="temp"?" "+str(o.unit):"");by.set(at,row);}});
  return [...by].sort((a,b)=>Date.parse(b[0])-Date.parse(a[0])).map(([at,v])=>({...v,at}) as Record<string,string>);
 })();
 const vitalsPhase=obsUrls.length===0?"ready":obsUrls.some(u=>visit[u]?.phase==="reading"||!visit[u])?"reading":obsUrls.every(u=>visit[u]?.phase==="denied")?"denied":obsUrls.some(u=>visit[u]?.phase==="ready")?"ready":"failed";
 const sheet=useRef<HTMLDivElement>(null);
 const sidebar=useSidebarRoutes();
 const canOpen=(id:string)=>{try{return sidebar.includes(screenPath(id));}catch{return false;}};
 const moreCols=CONSULTATION_GROUPS.map(g=>({g,ids:g.ids.filter(canOpen)})).filter(c=>c.ids.length);
 const moreCount=moreCols.reduce((n,c)=>n+c.ids.length,0);

 const ph=(x:string)=>x==="reading"?t.reading:x==="denied"?t.denied:t.failed;
 const nc=(why:string)=><p className={r.notConnected}><CircleDashed aria-hidden="true"/>{t.nc.replace("{r}",why)}</p>;
 const table=(head:string[],body:ReactNode,empty:boolean)=>empty?<p className={r.state}>{t.none}</p>:<div className={r.tw}><table className="tb list-rows"><thead><tr>{head.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{body}</tbody></table></div>;
 const guard=(phase:string,ok:()=>ReactNode)=>phase==="ready"?ok():phase==="off"?<p className={r.state}>{t.noVisit}</p>:<p className={r.state}>{ph(phase)}</p>;
 const when=(at:string|null)=>at?showTime(at):"—";
 const name=patientLabel(identity,lang),facts=identity&&!identity.loading?rowFacts({administrativeSex:identity.sex??null,ageYears:identity.age},lang):"";
 const activeDx=(dx.data??[]).filter(d=>d.status.toUpperCase()==="ACTIVE");
 const visitsList=visits.data??[];
 const go=(screen:string)=>({screen,patient:patientId,encounter:e});

 const visitsTable=(withView:boolean)=>guard(visits.phase,()=>table([t.date,t.stage,...(withView?[""]:[])],visitsList.map(v=><tr key={v.encounterId}><td>{when(v.startedAt)}</td><td>{v.stage||"—"}</td>
  {withView&&<td><button type="button" className="sm" onClick={()=>setDetail(v.encounterId)}><Eye size={14} aria-hidden="true"/>{t.view}</button></td>}</tr>),!visitsList.length));
 const allergyRows=allergies.phase==="ready"?allergies.rows:[];
 const content:Record<TabKey,()=>ReactNode>={
  summary:()=><>
   <p className={r.state}>{t.summaryFacts}</p>
   <dl className={r.dl}>
    <dt>{t.allergies}</dt><dd>{allergies.phase!=="ready"?ph(allergies.phase):allergyRows.length?allergyRows.map(a=>a.substance).join("; "):t.noKnown}</dd>
    <dt>{t.activeDx}</dt><dd>{dx.phase==="ready"?activeDx.map(d=>d.display).join("; ")||t.none:e?ph(dx.phase):t.noVisit}</dd>
    <dt>{t.latest}</dt><dd>{visits.phase==="ready"?(visitsList[0]?when(visitsList[0].startedAt)+" · "+(visitsList[0].stage||"—"):t.noVisit):ph(visits.phase)}</dd>
   </dl>

   <div className={r.acts} role="group" aria-label={t.actions}>
    <PatientTaskLink {...go("M05-S01")} className="sm p"><Stethoscope size={14} aria-hidden="true"/>{t.consult}</PatientTaskLink>
    <PatientTaskLink {...go("M06-S01")} className="sm"><HeartPulse size={14} aria-hidden="true"/>{t.vitalsAct}</PatientTaskLink>
    <PatientTaskLink {...go("M11-S02")} className="sm"><FlaskConical size={14} aria-hidden="true"/>{t.lab}</PatientTaskLink>
    <PatientTaskLink {...go("M12-S02")} className="sm"><Activity size={14} aria-hidden="true"/>{t.img}</PatientTaskLink>
    <PatientTaskLink {...go("M08-S03")} className="sm"><Pill size={14} aria-hidden="true"/>{t.rx}</PatientTaskLink>
    <PatientTaskLink {...go("M16-S02")} className="sm"><ArrowRightLeft size={14} aria-hidden="true"/>{t.refer}</PatientTaskLink>
    <PatientTaskLink {...go("M02-S02")} className="sm"><ClipboardCheck size={14} aria-hidden="true"/>{t.follow}</PatientTaskLink>
    <PatientTaskLink {...go("M04-S03")} className="sm"><BedDouble size={14} aria-hidden="true"/>{t.admit}</PatientTaskLink>
   </div>
   {moreCount>0&&<details className={m.more} data-patient-more="">
    <summary>{t.more+" ("+moreCount+")"}</summary>
    <div className={m.moreGrid}>{moreCols.map(({g,ids})=><div key={g.en}><h3>{lang==="fr"?g.fr:g.en}</h3>
     <ul>{ids.map(id=><li key={id}><PatientTaskLink {...go(id)} className={m.otherLink}><ChevronRight aria-hidden="true"/>{DRAWN_LABEL[id]?.[lang]??screenLabel(id,lang)}</PatientTaskLink></li>)}</ul></div>)}</div>
   </details>}</>,
  triage:()=><><h2>{t.triageAnswers}</h2><div className={r.tw}><table className="tb list-rows"><thead><tr><th>{t.question}</th><th>{t.answer}</th></tr></thead><tbody>{triage.phase==="ready"&&triage.data?.length?triage.data.map(([q,a],i)=><tr key={i}><td>{q}</td><td>{a}</td></tr>):<tr><td colSpan={2}>—</td></tr>}</tbody></table></div>{triage.phase==="ready"?(triage.data?.length?null:<p className={r.state}>{t.none}</p>):triage.phase==="off"?<p className={r.state}>{t.noVisit}</p>:triage.phase==="denied"?nc(t.triageWhy):<p className={r.state}>{ph(triage.phase)}</p>}</>,
  consultations:()=>visitsTable(true),
  vitals:()=>e?guard(vitalsPhase,()=>table([t.time,t.temp,t.bp,t.pulse,t.spo2,t.weight],vitals.map((v:Record<string,string>)=><tr key={v.at}><td>{showTime(v.at)}</td><td>{v.temp||"—"}</td>
   <td>{v.sys||v.dia?(v.sys||"—")+"/"+(v.dia||"—"):"—"}</td><td>{v.pulse||"—"}</td><td>{v.spo2||"—"}</td><td>{v.weight||"—"}</td></tr>),!vitals.length)):<p className={r.state}>{t.noVisit}</p>,
  results:()=><>
   {guard(labs.phase,()=>table([t.test,t.status,t.requested],(labs.data??[]).map(o=><tr key={o.orderId}><td>{o.tests}</td><td>{o.status||"—"}</td><td>{when(o.at)}</td></tr>),!(labs.data??[]).length))}
   {base1[IR]&&base1[IS]&&(imaging?table([t.study,t.status],imaging.map(i=><tr key={i.requestId} data-state={i.critical?"critical":undefined}><td>{i.study}</td><td>{i.state||"—"}</td></tr>),!imaging.length):<p className={r.state}>{ph(base1[IR].phase==="reading"?"reading":"failed")}</p>)}</>,
  orders:()=><>{guard(meds.phase,()=>table([t.medicine,t.status,t.prescribedAt],(meds.data??[]).map(m=><tr key={m.orderId}><td>{m.medication}</td><td>{m.status||"—"}</td><td>{when(m.at)}</td></tr>),!(meds.data??[]).length))}
   <div className={r.acts}><PatientTaskLink {...go("M08-S03")} className="sm p"><Send size={14} aria-hidden="true"/>{t.signSend}</PatientTaskLink></div></>,
  problems:()=><>
   <h2>{t.allergies}</h2>
   {allergies.phase!=="ready"?<p className={r.state}>{ph(allergies.phase)}</p>:table([t.allergy,t.reaction],allergyRows.map((a,i)=><tr key={i}><td>{a.substance}</td><td>{a.reaction||"—"}</td></tr>),!allergyRows.length)}
   <h2>{t.activeDx}</h2>
   {e?guard(dx.phase,()=>table([t.problem,t.status],activeDx.map(d=><tr key={d.id}><td>{(d.code?d.code+" ":"")+d.display}</td><td>{d.status}</td></tr>),!activeDx.length)):<p className={r.state}>{t.noVisit}</p>}
   <div className={r.acts}>
    <PatientTaskLink {...go("M05-S03")} className="sm"><Plus size={14} aria-hidden="true"/>{t.addDx}</PatientTaskLink>
    <PatientTaskLink {...go("M07-S02")} className="sm"><Plus size={14} aria-hidden="true"/>{t.addAllergy}</PatientTaskLink>
   </div></>,
  notes:()=><>{e?guard(notes.phase,()=>table([t.title,t.status],(notes.data??[]).filter(n=>!n.confidential).map(n=><tr key={n.id}><td>{n.title||"—"}</td><td>{n.status}</td></tr>),!(notes.data??[]).length)):<p className={r.state}>{t.noVisit}</p>}
   <div className={r.acts}><PatientTaskLink {...go("M05-S05")} className="sm"><FilePen size={14} aria-hidden="true"/>{t.addAmend}</PatientTaskLink></div></>,
  visits:()=>visitsTable(false),
  documents:()=><>
   {guard(referrals.phase,()=>table([t.urgency,t.side,t.status,t.updated],(referrals.data??[]).map((x,i)=><tr key={i}><td>{str(x.urgency)||"—"}</td><td>{str(x.owner_side)||str(x.ownerSide)||"—"}</td><td>{str(x.status)||"—"}</td>
    <td>{when(timeOf(x,["updated_at","updatedAt","created_at","createdAt"]))}</td></tr>),!(referrals.data??[]).length))}
   {nc(t.docsWhy)}</>,
  admission:()=><>
   {!e?<p className={r.state}>{t.noVisit}</p>:place.phase==="ready"&&place.data&&(str(place.data.ward)||str(place.data.bed))?<dl className={r.dl}><dt>{t.ward}</dt><dd>{str(place.data.ward)||"—"}</dd><dt>{t.bed}</dt><dd>{str(place.data.bed)||"—"}</dd></dl>
    :place.phase==="failed"?<p className={r.state}>{t.noPlacement}</p>:place.phase==="reading"?<p className={r.state}>{t.reading}</p>:<p className={r.state}>{t.notAdmitted}</p>}
   <div className={r.acts}>
    <PatientTaskLink {...go("M04-S08")} className="sm"><BedDouble size={14} aria-hidden="true"/>{t.wardRound}</PatientTaskLink>
    <PatientTaskLink {...go("M04-S03")} className="sm"><ArrowRightLeft size={14} aria-hidden="true"/>{t.transfer}</PatientTaskLink>
   </div></>,
  bills:()=>nc(t.billsWhy),
 };
 const move=(i:number)=>{const k=TABS[(i+TABS.length)%TABS.length].key;setTab(k);document.getElementById("pr-tab-"+k)?.focus();};

 if(detail)return <ConsultationRecord patientId={patientId} encounterId={detail} lang={lang} onBack={()=>setDetail(null)}/>;
 return <Dw2><div className={r.mv} data-patient-record="">
  <div className={r.box+" "+r.top}>
   <div><h1>{name}</h1><div className="g">{facts}{facts?" · ":""}{t.record}</div></div>
   <div className={r.acts}><button type="button" className="sm p" onClick={()=>{if(sheet.current)printElement(sheet.current,t.completeRecord+" · "+name,lang);}}><Printer size={16} aria-hidden="true"/>{t.print}</button></div>
  </div>
  <div role="tablist" aria-label={t.tablist} className={r.tabs}>{TABS.map(({key,icon:I},i)=><button key={key} id={"pr-tab-"+key} type="button" role="tab" aria-selected={tab===key} aria-controls="pr-panel"
   tabIndex={tab===key?0:-1} className={r.tab} onClick={()=>setTab(key)} onKeyDown={ev=>{if(ev.key==="ArrowRight"){ev.preventDefault();move(i+1);}else if(ev.key==="ArrowLeft"){ev.preventDefault();move(i-1);}}}><I aria-hidden="true"/>{t.tabs[key]}</button>)}</div>
  <section id="pr-panel" role="tabpanel" aria-labelledby={"pr-tab-"+tab} className={r.box}>{content[tab]()}</section>
  <div ref={sheet} className={r.sheet+" "+r.off} aria-hidden="true">
   <h2>{t.completeRecord}</h2><p>{name}{facts?" · "+facts:""} · {showDate(Date.now(),lang)}</p>
   {(["problems","vitals","orders","results","notes","visits","documents","bills"] as TabKey[]).map(k=><Fragment key={k}><h3>{t.tabs[k]}</h3>{content[k]()}</Fragment>)}
   <h3>{t.checkCode}</h3>{nc(t.checkWhy)}
  </div>
 </div></Dw2>;
}
export default PatientRecord;
