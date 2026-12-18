"use client";
/**
 * The drawn maternity screens (14-wards-maternity.html: "Antenatal care", "Labour ward",
 * "Births and newborns", "Newborn records") on the services that exist today:
 *  - antenatal list = obstetrics/gynaecology specialty episodes (M17 OBGYN package, read
 *    through the specialty proxy; opening an episode hands it to M17-P01-S03);
 *  - maternity beds = the maternity ward(s) of the M04 bed board (occupancy + board reads),
 *    labelled as ward beds — there is no labour-state service, so nobody is shown as
 *    "in labour" from bed data alone;
 *  - births/newborn notes are recorded on the OBGYN treatment screen (M17-P01-S02, whose
 *    groups include the delivery summary and newborn APGAR care) and the blank forms are
 *    the maternity printables, labelled as blank forms.
 * Structured partograph readings, labour/birth forms and newborn records have no service
 * yet: those panels say so plainly and offer no form that pretends to save. Nothing here
 * invents a pregnancy, a dilation, a fetal heart or a birth.
 */
import {Baby,BedDouble,ClipboardCheck,Download,HeartPulse,Printer,Search} from "lucide-react";
import {useCallback,useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {bff} from "../../lib/clinical-bff";
import {stateLabel} from "../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {resolveWardInfo} from "../../lib/beds/ward-directory";
import {api,type Row as EpisodeRow} from "../../lib/specialty/client";
import {handOffEpisode} from "../../lib/specialty/task-context";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {OutsideShell} from "../app-shell/ShellControls";
import {StateMessage} from "../dashboards/kit";
import {useNurseSheet} from "../nursing/NursePrintSheet";
import styles from "./wards-maternity.module.css";

const T={
 en:{title:"Maternity",sub:"Antenatal care, the maternity ward, births and newborns",
  language:"Language",langLabel:"Language / Langue",
  anc:"Antenatal care",ancSub:"Obstetrics episodes registered at this hospital",
  woman:"Woman",status:"Status",since:"Episode start",nextDue:"Next follow-up due",followupsDue:"Follow-ups due",open:"Open",
  registerPregnancy:"Register a pregnancy",registerHint:"Enrolment opens the specialty enrolment screen; the episode then appears here.",
  search:"Search this list",noAnc:"No obstetrics episode is registered yet.",nameMissing:"Name not available",
  printList:"Print list",exportList:"Export",
  labour:"Labour ward — maternity beds",labourSub:"Women on the maternity ward, from the bed board. Bed data alone does not say who is in labour.",
  bed:"Bed",patient:"Patient",state:"State",sinceBed:"Since",occupied:"Occupied",free:"Free",noBeds:"No maternity ward bed is shown.",
  openBoard:"Open the bed board",partographNotYet:"Partograph readings (dilation, fetal heart, contractions) are not connected yet: there is no labour-monitoring service, so no reading can be shown or recorded here. The blank partograph worksheet can be printed from Births and newborns below.",
  births:"Births and newborns",birthsSub:"Record the delivery on the obstetrics treatment record; print the blank forms as needed.",
  birthRecord:"Delivery record (assessment & treatment)",birthRecordHint:"Obstetrics treatment screen: delivery summary, blood loss, newborn APGAR and immediate newborn care.",
  partographForm:"Partograph worksheet (blank form)",birthRegisterForm:"Delivery and birth register (blank form)",birthNoticeForm:"Birth notification (blank form)",
  blankForm:"Blank form — printing it does not record a birth.",
  newbornNotYet:"Newborn records are not connected yet: there is no newborn register service, so no baby record number can be issued, checked or shown here. Newborn care is noted on the mother's obstetrics treatment record until that service exists.",
  registers:"Registers and reports",registersNote:"The antenatal list above prints from the real episodes. The admission/discharge, birth and death registers and the daily census are ward reports on the bed board and admission screens.",
  loading:"Loading…",dark:"Specialty (obstetrics) clinics are not switched on at this hospital. Ask your administrator.",
  denied:"You do not have access to these records. Ask your administrator.",signin:"Sign in to continue.",
  unavailable:"This list could not be loaded. Nothing was changed.",retry:"Try again",bedsFailed:"The maternity beds could not be loaded."},
 fr:{title:"Maternité",sub:"Soins prénatals, service de maternité, naissances et nouveau-nés",
  language:"Langue",langLabel:"Language / Langue",
  anc:"Soins prénatals",ancSub:"Épisodes d’obstétrique enregistrés dans cet hôpital",
  woman:"Patiente",status:"État",since:"Début de l’épisode",nextDue:"Prochain suivi dû",followupsDue:"Suivis dus",open:"Ouvrir",
  registerPregnancy:"Enregistrer une grossesse",registerHint:"L’inscription ouvre l’écran d’inscription en spécialité ; l’épisode apparaîtra alors ici.",
  search:"Rechercher dans cette liste",noAnc:"Aucun épisode d’obstétrique n’est encore enregistré.",nameMissing:"Nom non disponible",
  printList:"Imprimer la liste",exportList:"Exporter",
  labour:"Salle d’accouchement — lits de maternité",labourSub:"Les femmes du service de maternité, d’après le tableau des lits. Le lit seul ne dit pas qui est en travail.",
  bed:"Lit",patient:"Patiente",state:"État",sinceBed:"Depuis",occupied:"Occupé",free:"Libre",noBeds:"Aucun lit de maternité n’est affiché.",
  openBoard:"Ouvrir le tableau des lits",partographNotYet:"Les relevés du partogramme (dilatation, cœur fœtal, contractions) ne sont pas encore connectés : il n’existe aucun service de surveillance du travail, donc aucun relevé ne peut être affiché ni enregistré ici. La feuille de partogramme vierge peut être imprimée depuis « Naissances et nouveau-nés » ci-dessous.",
  births:"Naissances et nouveau-nés",birthsSub:"Enregistrez l’accouchement dans le dossier de traitement obstétrical ; imprimez les formulaires vierges au besoin.",
  birthRecord:"Dossier d’accouchement (évaluation et traitement)",birthRecordHint:"Écran de traitement obstétrical : résumé de l’accouchement, pertes sanguines, APGAR et soins immédiats du nouveau-né.",
  partographForm:"Feuille de partogramme (formulaire vierge)",birthRegisterForm:"Registre d’accouchement et de naissance (formulaire vierge)",birthNoticeForm:"Avis de naissance (formulaire vierge)",
  blankForm:"Formulaire vierge — l’imprimer n’enregistre aucune naissance.",
  newbornNotYet:"Les dossiers des nouveau-nés ne sont pas encore connectés : il n’existe aucun registre des nouveau-nés, donc aucun numéro de dossier bébé ne peut être délivré, vérifié ou affiché ici. Les soins au nouveau-né sont notés dans le dossier de traitement obstétrical de la mère en attendant ce service.",
  registers:"Registres et rapports",registersNote:"La liste prénatale ci-dessus s’imprime à partir des épisodes réels. Les registres d’admission/sortie, de naissance et de décès et le recensement quotidien sont des rapports du service sur le tableau des lits et les écrans d’admission.",
  loading:"Chargement…",dark:"Les consultations de spécialité (obstétrique) ne sont pas activées dans cet hôpital. Adressez-vous à votre administrateur.",
  denied:"Vous n’avez pas accès à ces dossiers. Adressez-vous à votre administrateur.",signin:"Connectez-vous pour continuer.",
  unavailable:"Cette liste n’a pas pu être chargée. Rien n’a été modifié.",retry:"Réessayer",bedsFailed:"Les lits de maternité n’ont pas pu être chargés."},
} as const;

type WardRow={wardId:string;ward:string;name?:string;specialty?:string;wardNumber?:string;floor?:string;wing?:string;roundingHours?:number|null};
type BedRow={bedId:string;bed:string;status:string;assignmentId:string|null;patientId:string|null;assignedAt:string|null};
type MatWard={ward:WardRow;beds:BedRow[]};
type Phase="loading"|"ready"|"dark"|"denied"|"unauth"|"unavailable";

function csv(name:string,head:string[],rows:(string|number)[][]){
 const esc=(v:string|number)=>`"${String(v).replaceAll('"','""')}"`;
 const body=[head,...rows].map(r=>r.map(esc).join(",")).join("\r\n");
 const url=URL.createObjectURL(new Blob(["\ufeff"+body],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a"); a.href=url; a.download=name; a.click(); URL.revokeObjectURL(url);
}

export function MaternityDrawn(){
 useFacilityProfile();
 const [locale,setLocale]=useShellLanguage(); const t=T[locale];
 const [ancPhase,setAncPhase]=useState<Phase>("loading");
 const [episodes,setEpisodes]=useState<EpisodeRow[]>([]);
 const [query,setQuery]=useState("");
 const [matWards,setMatWards]=useState<MatWard[]|null>(null);
 const [bedsFailed,setBedsFailed]=useState(false);
 const ancSheet=useNurseSheet(locale);

 const loadAnc=useCallback(async()=>{
  setAncPhase("loading");
  const r=await api<EpisodeRow[]>("GET","list",{query:{limit:100,package:"OBGYN"}});
  if(r.ok){setEpisodes(Array.isArray(r.data)?r.data:[]);setAncPhase("ready");return;}
  setAncPhase(r.status===401?"unauth":r.status===403?"denied":r.status===503&&r.error==="module_not_authorized"?"dark":"unavailable");
 },[]);
 const loadBeds=useCallback(async(lang:"en"|"fr")=>{
  setBedsFailed(false);
  const occ=await bff<{wards:WardRow[]}>("beds","GET","occupancy");
  if(!occ.ok){setBedsFailed(true);setMatWards([]);return;}
  const mats=(occ.data.wards??[]).filter(w=>resolveWardInfo(w,lang).specialty==="MATERNITY");
  const out:MatWard[]=[];
  for(const w of mats){
   const board=await bff<{beds:BedRow[]}>("beds","GET","board/"+w.wardId);
   out.push({ward:w,beds:board.ok&&Array.isArray(board.data.beds)?board.data.beds:[]});
   if(!board.ok)setBedsFailed(true);
  }
  setMatWards(out);
 },[]);
 useEffect(()=>{void loadAnc();},[loadAnc]);
 useEffect(()=>{void loadBeds(locale);},[loadBeds,locale]);

 const identities=usePatientIdentities(episodes.map(e=>e.patient_ref));
 const bedPatients=useMemo(()=>matWards?.flatMap(m=>m.beds.flatMap(b=>b.patientId?[b.patientId]:[]))??[],[matWards]);
 const bedIdentities=usePatientIdentities(bedPatients);
 const who=(ref:string)=>identities[ref]?.name?patientLabel(identities[ref],locale):t.nameMissing;
 const bedWho=(ref:string|null)=>ref?(bedIdentities[ref]?.name?patientLabel(bedIdentities[ref],locale):t.nameMissing):"—";
 const shown=useMemo(()=>{
  const q=query.trim().toLowerCase();
  return q?episodes.filter(e=>who(e.patient_ref).toLowerCase().includes(q)||e.status.toLowerCase().includes(q)):episodes;
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[episodes,query,identities,locale]);
 const ancRows=shown.map(e=>[who(e.patient_ref),stateLabel(e.status,locale),e.episode_start?showTime(e.episode_start):"—",e.next_followup_due??"—",String(e.followups_due??0)]);
 const ancSheetNode=ancSheet.sheet(t.anc,<table><thead><tr>{[t.woman,t.status,t.since,t.nextDue,t.followupsDue].map(h=><th key={h}>{h}</th>)}</tr></thead>
  <tbody>{ancRows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>);
 const occupiedTotal=(matWards??[]).reduce((n,m)=>n+m.beds.filter(b=>b.assignmentId).length,0);
 const freeTotal=(matWards??[]).reduce((n,m)=>n+m.beds.filter(b=>!b.assignmentId&&b.status!=="OUT_OF_SERVICE").length,0);

 return <div className={styles.root} lang={locale} data-maternity-drawn="">
  <header className={styles.head}><span className={styles.tile} aria-hidden="true"><Baby/></span>
   <div className={styles.titles}><h1>{t.title}</h1><p>{t.sub}</p></div>
   <div className={styles.headActs}>
    <Link className="button button-secondary" href={screenPath("M04-S04")}><BedDouble aria-hidden="true"/>{t.openBoard}</Link>
    <OutsideShell><label><span>{t.language}</span><select aria-label={t.langLabel} value={locale} onChange={e=>setLocale(e.target.value as "en"|"fr")}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>
   </div></header>
  {ancSheetNode}

  <div className={styles.kpis} role="group" aria-label={t.anc}>
   <div className={styles.kpi}><span aria-hidden="true"><Baby/></span><div><b>{episodes.length}</b><small>{t.anc}</small></div></div>
   <div className={styles.kpi} data-tone={occupiedTotal?"warn":undefined}><span aria-hidden="true"><HeartPulse/></span><div><b>{occupiedTotal}</b><small>{t.occupied}</small></div></div>
   <div className={styles.kpi}><span aria-hidden="true"><BedDouble/></span><div><b>{freeTotal}</b><small>{t.free}</small></div></div>
  </div>

  <section className={styles.card} aria-labelledby="mat-anc"><h2 id="mat-anc">{t.anc}</h2><small>{t.ancSub}</small>
   <div className={styles.bar}>
    <label className={styles.search}><Search aria-hidden="true"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.search} aria-label={t.search}/></label>
    <span className={styles.count} role="status">{shown.length} / {episodes.length}</span>
   </div>
   <div className={styles.actions}>
    <Link className="button" href={screenPath("M17-S02")}><ClipboardCheck aria-hidden="true"/>{t.registerPregnancy}</Link>
    <button type="button" className="button button-secondary" disabled={ancPhase!=="ready"} onClick={()=>ancSheet.print(t.anc)}><Printer aria-hidden="true"/>{t.printList}</button>
    <button type="button" className="button button-secondary" disabled={ancPhase!=="ready"} onClick={()=>csv("antenatal-care.csv",[t.woman,t.status,t.since,t.nextDue,t.followupsDue],ancRows)}><Download aria-hidden="true"/>{t.exportList}</button>
   </div>
   <p className={styles.notYet}>{t.registerHint}</p>
   {ancPhase==="loading"&&<StateMessage kind="loading" message={t.loading} lang={locale}/>}
   {ancPhase==="dark"&&<StateMessage kind="unavailable" message={t.dark} lang={locale}/>}
   {ancPhase==="denied"&&<StateMessage kind="denied" message={t.denied} lang={locale}/>}
   {ancPhase==="unauth"&&<StateMessage kind="login" message={t.signin} lang={locale} action={<a href="/login">{locale==="fr"?"Se connecter":"Sign in"}</a>}/>}
   {ancPhase==="unavailable"&&<StateMessage kind="unavailable" message={t.unavailable} lang={locale} onRetry={()=>void loadAnc()} retryLabel={t.retry}/>}
   {ancPhase==="ready"&&(shown.length===0?<p role="status">{t.noAnc}</p>:<div className="list-rows-wrap"><table className="list-rows">
    <thead><tr><th scope="col">{t.woman}</th><th scope="col">{t.status}</th><th scope="col">{t.since}</th><th scope="col">{t.nextDue}</th><th scope="col">{t.followupsDue}</th><th scope="col">{t.open}</th></tr></thead>
    <tbody>{shown.map(e=><tr key={e.id}><td data-label={t.woman} data-primary="">{who(e.patient_ref)}</td><td data-label={t.status}>{stateLabel(e.status,locale)}</td>
     <td data-label={t.since} data-time="">{e.episode_start?showTime(e.episode_start):"—"}</td><td data-label={t.nextDue}>{e.next_followup_due??"—"}</td><td data-label={t.followupsDue}>{e.followups_due??0}</td>
     <td data-label={t.open}><Link className="button button-secondary" href={screenPath("M17-P01-S03")} onClick={()=>handOffEpisode(e.id)}><ClipboardCheck aria-hidden="true"/>{t.open}</Link></td></tr>)}</tbody></table></div>)}
  </section>

  <section className={styles.card} aria-labelledby="mat-labour"><h2 id="mat-labour">{t.labour}</h2><small>{t.labourSub}</small>
   {matWards===null?<StateMessage kind="loading" message={t.loading} lang={locale}/>:bedsFailed&&matWards.length===0?<StateMessage kind="unavailable" message={t.bedsFailed} lang={locale} onRetry={()=>void loadBeds(locale)} retryLabel={t.retry}/>:
    matWards.length===0?<p role="status">{t.noBeds}</p>:matWards.map(m=>{const info=resolveWardInfo(m.ward,locale);
     return <div key={m.ward.wardId}><h3>{info.Icon&&<info.Icon aria-hidden="true"/>}{m.ward.name||m.ward.ward}</h3>
      {m.beds.length===0?<p role="status">{t.noBeds}</p>:<div className={styles.bedGrid}>{m.beds.map(b=>{const occ=!!b.assignmentId;
       return <article key={b.bedId} className={styles.bedTile} data-kind={occ?"occupied":"free"}><b>{t.bed} {b.bed}</b>
        <small>{occ?t.occupied:b.status==="OUT_OF_SERVICE"?stateLabel(b.status,locale):t.free}{b.assignedAt?" · "+t.sinceBed+" "+showTime(b.assignedAt):""}</small>
        {occ&&<span className={styles.who}>{bedWho(b.patientId)}</span>}</article>;})}</div>}</div>;})}
   <p className={styles.notYet}>{t.partographNotYet}</p>
  </section>

  <section className={styles.card} aria-labelledby="mat-births"><h2 id="mat-births">{t.births}</h2><small>{t.birthsSub}</small>
   <div className={styles.linkCards}>
    <Link className={styles.linkCard} href={screenPath("M17-P01-S02")}><span aria-hidden="true"><ClipboardCheck/></span><span><b>{t.birthRecord}</b><small>{t.birthRecordHint}</small></span></Link>
    <a className={styles.linkCard} href="/ui/printables/specialty-team/labor-monitoring-partograph-worksheet" target="_blank" rel="noreferrer"><span aria-hidden="true"><HeartPulse/></span><span><b>{t.partographForm}</b><small>{t.blankForm}</small></span></a>
    <a className={styles.linkCard} href="/ui/printables/specialty-team/delivery-and-birth-register" target="_blank" rel="noreferrer"><span aria-hidden="true"><Baby/></span><span><b>{t.birthRegisterForm}</b><small>{t.blankForm}</small></span></a>
    <a className={styles.linkCard} href="/ui/printables/specialty-team/birth-notification-document" target="_blank" rel="noreferrer"><span aria-hidden="true"><Baby/></span><span><b>{t.birthNoticeForm}</b><small>{t.blankForm}</small></span></a>
   </div>
   <p className={styles.notYet}>{t.newbornNotYet}</p>
  </section>

  <section className={styles.card} aria-labelledby="mat-reg"><h2 id="mat-reg">{t.registers}</h2><p className={styles.notYet}>{t.registersNote}</p>
   <div className={styles.actions}><Link className="button button-secondary" href={screenPath("M04-S04")}><BedDouble aria-hidden="true"/>{t.openBoard}</Link></div>
  </section>
 </div>;
}
