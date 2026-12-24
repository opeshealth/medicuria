"use client";
/**
 * All workflows, as drawn (2-doctor.html flowsPage(): "All doctor workflows (n)", the group tabs, the search, one card per
 * workflow with today's steps and a "See the screen" button). The drawn list is a catalogue of the doctor's paths through the
 * app; here each entry point opens the wired drawn screen it belongs to (screenPath), so the list is navigable, not a picture.
 * Gated modules (theatre M14, blood M15, specialty M17) appear as links only: their screens stay dark until the hospital
 * switches them on; nothing here enables a gate.
 */
import {useMemo,useState} from "react";
import {ArrowRight,Route,Search} from "lucide-react";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {Btn,Card,Head,Page,cx,useLang,type Lang} from "./Kit";

type Flow={groupEn:string;groupFr:string;nameEn:string;nameFr:string;stepsEn:string;stepsFr:string;screen:string;gated?:boolean};
const FLOWS:Flow[]=[
 {groupEn:"Queue, triage and consultation",groupFr:"File, triage et consultation",nameEn:"Patient queue",nameFr:"File des patients",stepsEn:"Waiting patients → Attend → Consultation",stepsFr:"Patients en attente → Recevoir → Consultation",screen:"M03-S01"},
 {groupEn:"Queue, triage and consultation",groupFr:"File, triage et consultation",nameEn:"Consultation",nameFr:"Consultation",stepsEn:"History & exam → Tests → Diagnosis & plan → Prescription → Sign and finish",stepsFr:"Anamnèse et examen → Examens → Diagnostic et plan → Ordonnance → Signer et terminer",screen:"M05-S01"},
 {groupEn:"Queue, triage and consultation",groupFr:"File, triage et consultation",nameEn:"Appointments & follow-ups",nameFr:"Rendez-vous et suivis",stepsEn:"Book → Arrive → Attend → Complete; follow-up asked → booked",stepsFr:"Réserver → Arriver → Recevoir → Terminer ; suivi demandé → programmé",screen:"M02-S01"},
 {groupEn:"Patients, referrals, admission, discharge and more",groupFr:"Patients, orientations, admission, sortie et plus",nameEn:"Patient record & identity",nameFr:"Dossier et identité du patient",stepsEn:"Search patient → Identity profile → Care chart",stepsFr:"Chercher le patient → Profil d’identité → Dossier de soins",screen:"M01-S03"},
 {groupEn:"Patients, referrals, admission, discharge and more",groupFr:"Patients, orientations, admission, sortie et plus",nameEn:"Inpatients & ward round",nameFr:"Hospitalisés et tournée",stepsEn:"Admit → Ward round → Plan discharge → Authorise → Discharge letter",stepsFr:"Admettre → Tournée → Préparer la sortie → Autoriser → Lettre de sortie",screen:"M04-S02"},
 {groupEn:"Patients, referrals, admission, discharge and more",groupFr:"Patients, orientations, admission, sortie et plus",nameEn:"Ward & beds",nameFr:"Services et lits",stepsEn:"Occupancy → Assign / reserve / release a bed → Needs cleaning",stepsFr:"Occupation → Attribuer / réserver / libérer un lit → À nettoyer",screen:"M04-S04"},
 {groupEn:"Patients, referrals, admission, discharge and more",groupFr:"Patients, orientations, admission, sortie et plus",nameEn:"Theatre list",nameFr:"Programme opératoire",stepsEn:"Case → Schedule → Checklist → Start → Outcome",stepsFr:"Cas → Programmer → Liste de contrôle → Commencer → Issue",screen:"M14-S01",gated:true},
 {groupEn:"Orders, medicines and results",groupFr:"Demandes, médicaments et résultats",nameEn:"Results inbox",nameFr:"Résultats reçus",stepsEn:"Result arrives → Read → Acknowledge critical → Act",stepsFr:"Résultat reçu → Lire → Acquitter le critique → Agir",screen:"M11-S08"},
 {groupEn:"Orders, medicines and results",groupFr:"Demandes, médicaments et résultats",nameEn:"Orders & prescriptions",nameFr:"Demandes et prescriptions",stepsEn:"Prescribe / order lab / imaging → Pharmacy & departments see it",stepsFr:"Prescrire / demander labo / imagerie → Pharmacie et services le voient",screen:"M08-S01"},
 {groupEn:"Orders, medicines and results",groupFr:"Demandes, médicaments et résultats",nameEn:"Blood",nameFr:"Sang",stepsEn:"Request → Group & crossmatch → Issue → Transfuse → Monitor",stepsFr:"Demander → Groupe et compatibilité → Délivrer → Transfuser → Surveiller",screen:"M15-S03",gated:true},
 {groupEn:"Orders, medicines and results",groupFr:"Demandes, médicaments et résultats",nameEn:"Specialty care",nameFr:"Soins spécialisés",stepsEn:"Specialty episode → Assessment → Treatment → Follow-up",stepsFr:"Épisode spécialisé → Évaluation → Traitement → Suivi",screen:"M17-S01",gated:true},
 {groupEn:"Patients, referrals, admission, discharge and more",groupFr:"Patients, orientations, admission, sortie et plus",nameEn:"Referrals",nameFr:"Orientations",stepsEn:"Refer → Sent → Received → Accepted → Seen; answer incoming referrals",stepsFr:"Orienter → Envoyée → Reçue → Acceptée → Vu ; répondre aux orientations reçues",screen:"M16-S01"},
 {groupEn:"Patients, referrals, admission, discharge and more",groupFr:"Patients, orientations, admission, sortie et plus",nameEn:"Clinical documents",nameFr:"Documents cliniques",stepsEn:"Write → Sign → Print certificate / report / discharge summary",stepsFr:"Rédiger → Signer → Imprimer certificat / rapport / résumé de sortie",screen:"M31-S04"},
 {groupEn:"Patients, referrals, admission, discharge and more",groupFr:"Patients, orientations, admission, sortie et plus",nameEn:"Tasks & handover",nameFr:"Tâches et transmissions",stepsEn:"Given a task → Do it → Record; hand over at shift end",stepsFr:"Tâche confiée → La faire → Noter ; transmettre en fin de garde",screen:"M10-S03"},
 {groupEn:"Patients, referrals, admission, discharge and more",groupFr:"Patients, orientations, admission, sortie et plus",nameEn:"Team, roster & messages",nameFr:"Équipe, planning et messages",stepsEn:"Who is on duty → Assign a task → Message the team",stepsFr:"Qui est de garde → Confier une tâche → Écrire à l’équipe",screen:"M24-S03"},
 {groupEn:"Patients, referrals, admission, discharge and more",groupFr:"Patients, orientations, admission, sortie et plus",nameEn:"Incidents",nameFr:"Incidents",stepsEn:"Report → Reviewed → Learn (no blame)",stepsFr:"Signaler → Examiner → Apprendre (sans blâme)",screen:"M40-S02"},
 {groupEn:"Patients, referrals, admission, discharge and more",groupFr:"Patients, orientations, admission, sortie et plus",nameEn:"My workday, reports & help",nameFr:"Ma journée, rapports et aide",stepsEn:"Day plan → Still open → Reports → Help",stepsFr:"Plan du jour → Encore ouvert → Rapports → Aide",screen:"G-S04"},
];
const TEXT={
 en:{title:"All workflows",line:"Every doctor path, in one list. Each one opens its screen.",see:"See the screen",search:"Search a workflow, then Enter",gated:"Module not switched on yet — the screen stays gated.",n:"{n} workflows"},
 fr:{title:"Tous les parcours",line:"Chaque parcours du médecin, en une liste. Chacun ouvre son écran.",see:"Voir l’écran",search:"Rechercher un parcours, puis Entrée",gated:"Module pas encore activé — l’écran reste désactivé.",n:"{n} parcours"},
} as const;

export function AllWorkflows({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),t=TEXT[lang],fr=lang==="fr";
 const groups=useMemo(()=>[...new Set(FLOWS.map(f=>fr?f.groupFr:f.groupEn))],[fr]);
 const [group,setGroup]=useState<string|null>(null),[q,setQ]=useState("");
 const shown=FLOWS.filter(f=>{
  const name=fr?f.nameFr:f.nameEn,steps=fr?f.stepsFr:f.stepsEn,g=fr?f.groupFr:f.groupEn;
  return (!group||g===group)&&(!q.trim()||(name+" "+steps+" "+g).toLocaleLowerCase(lang).includes(q.trim().toLocaleLowerCase(lang)));
 });
 return <Page data-drawn-doctor="all-workflows">
  <Head icon={Route} title={`${t.title} (${FLOWS.length})`} line={t.line} id="aw-title"/>
  <div className={cx.bar}>
   <span className={cx.f}><Search aria-hidden="true"/><input className={cx.in+" "+cx.search} type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder={t.search} aria-label={t.search}/></span>
  </div>
  <div className={cx.tabs+" "+cx.chips} role="group" aria-label={t.title}>
   <button type="button" className={cx.tab} aria-pressed={!group} onClick={()=>setGroup(null)}>{fr?"Tous":"All"} ({FLOWS.length})</button>
   {groups.map(g=><button key={g} type="button" className={cx.tab} aria-pressed={group===g} onClick={()=>setGroup(group===g?null:g)}>{g} ({FLOWS.filter(f=>(fr?f.groupFr:f.groupEn)===g).length})</button>)}
  </div>
  <p className={cx.showing} aria-live="polite">{t.n.replace("{n}",String(shown.length))}</p>
  {shown.map(f=>{const g=fr?f.groupFr:f.groupEn;return <Card key={f.nameEn} icon={Route} title={`${f.nameEn} · ${g}`} id={"aw-"+f.screen}>
   <p>{fr?f.stepsFr:f.stepsEn}</p>
   {f.gated&&<p className={cx.why}>{t.gated}</p>}
   <div className={cx.acts}><Btn primary icon={ArrowRight} href={screenPath(f.screen)}>{t.see}</Btn></div>
  </Card>;})}
  <div className={cx.end}/>
 </Page>;
}
export default AllWorkflows;
