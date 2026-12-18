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
import {Baby,BedDouble,Check,ClipboardCheck,Download,HeartPulse,Printer} from "lucide-react";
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
import {Card,Cols,Empty,Head,Kpis,Line,SearchBox,Table,cx,tileGridClass} from "../drawn-work/DrawnWork";
import {FormDialog,Kv,NotConnected,pick} from "../drawn-work/DrawnKit";
import {w14} from "../drawn-work/words14";
import {maternityForm,type MaternityFormKey} from "./maternity-forms";
import {WARD_ROUTES,type MaternityView} from "./ward-routes";
import {WardShell} from "./WardShell";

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

export function MaternityDrawn({view="anc",id}:{view?:MaternityView;id?:string}={}){
 useFacilityProfile();
 const [locale,setLocale]=useShellLanguage(); const t=T[locale];
 const [ancPhase,setAncPhase]=useState<Phase>("loading");
 const [episodes,setEpisodes]=useState<EpisodeRow[]>([]);
 const [query,setQuery]=useState("");
 const [matWards,setMatWards]=useState<MatWard[]|null>(null);
 const [bedsFailed,setBedsFailed]=useState(false);
 const ancSheet=useNurseSheet(locale);
 const [form,setForm]=useState<MaternityFormKey|null>(null);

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

 const printBtn=<button type="button" className="button-secondary b" disabled={ancPhase!=="ready"} onClick={()=>ancSheet.print(t.anc)}><Printer aria-hidden="true"/><span>{t.printList}</span></button>;
 const exportBtn=<button type="button" className="button-secondary b" disabled={ancPhase!=="ready"} onClick={()=>csv("antenatal-care.csv",[t.woman,t.status,t.since,t.nextDue,t.followupsDue],ancRows)}><Download aria-hidden="true"/><span>{t.exportList}</span></button>;
 const boardLink=<Link className="button-secondary b" href={screenPath("M04-S04")}><BedDouble aria-hidden="true"/><span>{t.openBoard}</span></Link>;
const w=(s:string)=>w14(locale,s);
  const why=(en:string,fr:string)=>pick(locale,en,fr);
  const noService=why("No service stores this yet, so it can be shown here but not saved.","Aucun service ne l'enregistre encore : il peut être affiché ici mais pas enregistré.");
  const formOpener=(k:MaternityFormKey,icon:typeof Baby,primary?:boolean)=>{const s=maternityForm(k,locale);const I=icon;
   return <button type="button" className={(primary?"button-primary":"button-secondary")+" b"} aria-haspopup="dialog" style={{minBlockSize:"var(--control-height)",whiteSpace:"nowrap"}} onClick={()=>setForm(k)}><I aria-hidden="true"/><span>{s.title}</span></button>;};
  const formDialog=form&&(()=>{const s=maternityForm(form,locale);return <FormDialog title={s.title} ok={s.ok} fields={s.fields} lang={locale} close={w("Close")} notConnected={noService} onClose={()=>setForm(null)}/>;})();
  const tab=(k:MaternityView)=>WARD_ROUTES.maternity+"?view="+k;
  const headFor:Record<MaternityView,{title:string;sub:string;icon:typeof Baby}>={
   anc:{title:w("Antenatal care"),sub:w("Each pregnancy and its visits."),icon:Baby},
   labour:{title:w("Labour ward"),sub:w("Women in labour and the partograph."),icon:HeartPulse},
   births:{title:w("Births and newborns"),sub:w("Every birth, the baby and the mother after birth."),icon:Baby},
   newborn:{title:w("Newborn records"),sub:w("A record number for each baby, checked against the mother."),icon:Baby}};
  const hd=headFor[view];
  return <div lang={locale} data-maternity-drawn="" data-maternity-view={view}><WardShell>
   <Head variant="stock" icon={hd.icon} title={hd.title} sub={hd.sub} actions={<>{boardLink}
    <OutsideShell><label className="fsel" htmlFor="mat-lang"><span>{t.language}</span><select id="mat-lang" aria-label={t.langLabel} value={locale} onChange={e=>setLocale(e.target.value as "en"|"fr")}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></>}/>
   {ancSheetNode}

   {view==="anc"&&!id&&<>
    <Kpis label={t.anc} items={[
     {key:"anc",icon:Baby,label:t.anc,value:episodes.length},
     {key:"occ",icon:HeartPulse,label:t.occupied,value:occupiedTotal,tone:occupiedTotal?"warn":undefined},
     {key:"free",icon:BedDouble,label:t.free,value:freeTotal}]}/>
    <section className="cx-card cx-list" aria-labelledby="mat-anc">
     <div className="cx-bar fil"><h2 id="mat-anc">{t.anc}</h2><small>{t.ancSub}</small></div>
     <div className="cx-bar fil">
      <SearchBox value={query} onChange={setQuery} label={t.search}/>
      <span className="cx-count" role="status">{shown.length} / {episodes.length}</span>
     </div>
     <div className="cx-row" style={{paddingInline:14}}>
      <Link className="button-primary b" href={screenPath("M17-S02")}><ClipboardCheck aria-hidden="true"/><span>{t.registerPregnancy}</span></Link>
      {printBtn}{exportBtn}
     </div>
     <Line>{t.registerHint}</Line>
     {ancPhase==="loading"&&<StateMessage kind="loading" message={t.loading} lang={locale}/>}
     {ancPhase==="dark"&&<StateMessage kind="unavailable" message={t.dark} lang={locale}/>}
     {ancPhase==="denied"&&<StateMessage kind="denied" message={t.denied} lang={locale}/>}
     {ancPhase==="unauth"&&<StateMessage kind="login" message={t.signin} lang={locale} action={<a href="/login">{locale==="fr"?"Se connecter":"Sign in"}</a>}/>}
     {ancPhase==="unavailable"&&<StateMessage kind="unavailable" message={t.unavailable} lang={locale} onRetry={()=>void loadAnc()} retryLabel={t.retry}/>}
     {ancPhase==="ready"&&(shown.length===0?<Empty>{t.noAnc}</Empty>:<Table caption={t.anc} cols={[t.woman,t.status,t.since,t.nextDue,t.followupsDue,""]} rows={shown.map(e=>({key:e.id,cells:[
      <b key="w">{who(e.patient_ref)}</b>,stateLabel(e.status,locale),e.episode_start?showTime(e.episode_start):"—",e.next_followup_due??"—",String(e.followups_due??0),
      <Link key="o" className="button-secondary b" style={{whiteSpace:"nowrap"}} href={tab("anc")+"&id="+encodeURIComponent(e.id)}><ClipboardCheck aria-hidden="true"/><span>{t.open}</span></Link>]}))}/>)}
    </section>
   </>}

   {view==="anc"&&id&&(()=>{const e=episodes.find(x=>x.id===id);return <>
    <p className="crumb"><Link className="lnk" href={tab("anc")}>{w("Antenatal care")}</Link> / {e?who(e.patient_ref):id}</p>
    <Card id="anc-bg" title={w("Background")} actions={formOpener("background",ClipboardCheck)}>
     {e&&<Kv rows={[[t.status,stateLabel(e.status,locale)],[t.since,e.episode_start?showTime(e.episode_start):"—"],[t.nextDue,e.next_followup_due??"—"]]}/>}
     <NotConnected lang={locale} why={why("Gravida, para, due date, blood group and risks have no service yet.","Gravidité, parité, terme, groupe sanguin et risques n'ont pas encore de service.")}/>
    </Card>
    <Card id="anc-visits" title={w("Visits")} actions={<>{formOpener("visit",Baby,true)}<Link className="button-secondary b" href={screenPath("M17-P01-S03")} onClick={()=>e&&handOffEpisode(e.id)}><ClipboardCheck aria-hidden="true"/><span>{t.open}</span></Link></>}>
     <Table caption={w("Visits")} cols={[w("Date"),w("Weeks"),w("Pressure"),w("Weight"),w("Fundal height"),w("Fetal heart"),w("Note"),w("Next")]} rows={[]}/>
     <Empty>{noService}</Empty>
    </Card></>;})()}

   {view==="labour"&&<>
    <Kpis label={t.labour} items={[
     {key:"lab",icon:HeartPulse,label:w("In labour"),value:"—",tone:"urg"},
     {key:"occ",icon:HeartPulse,label:t.occupied,value:occupiedTotal,tone:occupiedTotal?"warn":undefined},
     {key:"free",icon:BedDouble,label:t.free,value:freeTotal}]}/>
    <Card id="lab-list" title={w("Labour ward")}>
     <Table caption={w("Labour ward")} cols={[w("Woman"),w("Since"),w("Dilation"),w("Fetal heart"),w("State"),""]} rows={[]}/>
     <Empty>{t.partographNotYet}</Empty>
    </Card>
    <Card id="lab-rec" title={w("Partograph")} actions={<>{formOpener("labstart",BedDouble)}{formOpener("reading",HeartPulse,true)}{formOpener("birth",Baby)}{formOpener("caesarean",ClipboardCheck)}</>}>
     <Cols data={[]} label={w("Partograph")}/>
     <Table caption={w("Readings")} cols={[w("Time"),w("Dilation"),w("Fetal heart"),w("Contractions per 10 min"),w("Pressure"),w("Note")]} rows={[]}/>
     <Empty>{noService}</Empty>
    </Card>
    <Card id="mat-labour" title={t.labour}>
     <small>{t.labourSub}</small>
     {matWards===null?<StateMessage kind="loading" message={t.loading} lang={locale}/>:bedsFailed&&matWards.length===0?<StateMessage kind="unavailable" message={t.bedsFailed} lang={locale} onRetry={()=>void loadBeds(locale)} retryLabel={t.retry}/>:
      matWards.length===0?<Empty>{t.noBeds}</Empty>:matWards.map(m=>{const info=resolveWardInfo(m.ward,locale);
       return <div key={m.ward.wardId}><h3>{info.Icon&&<info.Icon aria-hidden="true"/>}{m.ward.name||m.ward.ward}</h3>
        {m.beds.length===0?<Empty>{t.noBeds}</Empty>:<div className="tiles">{m.beds.map(b=>{const occ=!!b.assignmentId;
         return <div key={b.bedId} className={cx("tile",b.status==="OUT_OF_SERVICE"&&"od")} data-kind={occ?"occupied":"free"}><BedDouble aria-hidden="true"/><b>{t.bed} {b.bed}</b>
          <small>{occ?t.occupied:b.status==="OUT_OF_SERVICE"?stateLabel(b.status,locale):t.free}{b.assignedAt?" · "+t.sinceBed+" "+showTime(b.assignedAt):""}</small>
          {occ&&<small>{bedWho(b.patientId)}</small>}</div>;})}</div>}</div>;})}
    </Card>
   </>}

   {view==="births"&&<>
    <Card id="mat-births" title={w("Births and newborns")} actions={<>{formOpener("birth",Baby,true)}{formOpener("pncheck",ClipboardCheck)}{formOpener("notify",Printer)}</>}>
     <Table caption={w("Births and newborns")} cols={[w("Mother"),w("Time"),w("Baby"),w("Notified"),""]} rows={[]}/>
     <Empty>{t.newbornNotYet}</Empty>
    </Card>
    <Card id="mat-forms" title={t.births}>
     <small>{t.birthsSub}</small>
     <div className={tileGridClass}>
      <Link className="cx-tile" href={screenPath("M17-P01-S02")}><span aria-hidden="true"><ClipboardCheck/></span><div><b>{t.birthRecord}</b><small>{t.birthRecordHint}</small></div></Link>
      <a className="cx-tile" href="/ui/printables/specialty-team/labor-monitoring-partograph-worksheet" target="_blank" rel="noreferrer"><span aria-hidden="true"><HeartPulse/></span><div><b>{t.partographForm}</b><small>{t.blankForm}</small></div></a>
      <a className="cx-tile" href="/ui/printables/specialty-team/delivery-and-birth-register" target="_blank" rel="noreferrer"><span aria-hidden="true"><Baby/></span><div><b>{t.birthRegisterForm}</b><small>{t.blankForm}</small></div></a>
      <a className="cx-tile" href="/ui/printables/specialty-team/birth-notification-document" target="_blank" rel="noreferrer"><span aria-hidden="true"><Baby/></span><div><b>{t.birthNoticeForm}</b><small>{t.blankForm}</small></div></a>
     </div>
    </Card>
   </>}

   {view==="newborn"&&<>
    <Card id="mat-newborn" title={w("Newborn records")} actions={<div className="cx-row">{formOpener("newbornRegister",Baby,true)}{formOpener("tag",ClipboardCheck)}</div>}>
     <Table caption={w("Newborn records")} cols={[w("Time"),w("Mother"),w("Baby"),w("By")]} rows={[]}/>
     <Empty>{t.newbornNotYet}</Empty>
    </Card>
    <Card id="mat-ncare" title={w("Newborn care")}>
     <Table caption={w("Newborn care")} cols={[w("Care"),w("Done"),""]} rows={([["vitk","Vitamin K"],["eye","Eye care"],["bf","Breastfeeding started"],["bcg","BCG"],["polio","Polio dose 0"],["hepb","Hepatitis B dose"]] as const).map(([k,n])=>({key:k,cells:[w(n),<span key="s" className="pill warn">{w("To do")}</span>,<button key="b" type="button" className="button-secondary b" disabled aria-disabled="true" title={noService}><Check aria-hidden="true"/>{w("Record")}</button>]}))}/>
     <Line>{noService}</Line>
    </Card>
    <Card id="mat-reg" title={t.registers}><Line>{t.registersNote}</Line><div className="cx-row">{boardLink}</div></Card>
   </>}
   {formDialog}
  </WardShell></div>;
}
