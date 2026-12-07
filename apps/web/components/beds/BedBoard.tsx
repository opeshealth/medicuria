"use client";
import {Activity,ArrowRightLeft,Ban,BedDouble,BedSingle,Building2,Check,ClipboardList,FileText,LayoutGrid,List,LogOut,MessagesSquare,Pill,RefreshCw,Search,UserPlus} from "lucide-react";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {EncounterPicker,PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {TransferCommandsPanel} from "../encounters/EncounterCommands";
import {isEncounterNavigation,setEncounterContext,takeEncounterContext} from "../encounters/encounter-context";
import {setPatientHandoff,takePatientHandoff} from "../encounters/patient-handoff";
import {handoffToObservationCapture} from "../../lib/m05/observation-handoff";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {ConfirmDialog,PatientBanner,TabList,type TabItem} from "../dashboards/kit";
import {Field,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import Link from "next/link";
import {bff,uuid} from "../../lib/clinical-bff";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {projectionNotice,readNotice,type BedProjection} from "../../lib/beds/projection-status";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {CensusPanel,DispositionPanel} from "./AdtPanel";
import {WardAdminPanel} from "./WardAdminPanel";
import act from "../shared-pickers/actions.module.css";
import bb from "./bed-board.module.css";
export type Screen="M04-S04"|"M04-S05";
type Locale="en"|"fr";
type Ward={wardId:string;ward:string;name:string;bedsInService:number;bedsOutOfService:number;occupied:number;free:number};
type Bed={bedId:string;bed:string;status:string;revision:number;assignmentId:string|null;encounterId:string|null;patientId:string|null;assignedAt:string|null};
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M04-S04",en:"Bed board",fr:"Tableau des lits"},
 {id:"M04-S05",en:"Transfer coordination",fr:"Coordination des transferts"}];
const RELEASE=["DISCHARGED","TRANSFERRED","BED_CHANGE","ASSIGNED_IN_ERROR","DECEASED"] as const;
const dict={
 en:{language:"Language",refresh:"Refresh",wards:"Wards and occupancy",beds:"Beds",select:"Select ward",bed:"Bed",state:"State",occupant:"Occupant",since:"Since",patient:"Patient",chosen:"Selected bed",noBed:"No bed selected. Select a bed in the table above.",needStay:"Choose the patient and the encounter.",needFree:"Select a free, in-service bed.",needOccupied:"Select an occupied bed.",needTarget:"Select a free destination bed.",serviceTitle:"Bed service status",free:"Free",
  occupied:"Occupied",inService:"In service",outOfService:"Out of service",signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",
  unavailable:"Bed service unavailable.",denied:"Action refused: ",success:"The server accepted the action.",invalid:"Check the entered values.",
  warning:"A bed holds one patient and an encounter holds one bed; the database enforces both. A transfer moves the stay atomically or not at all.",
  assign:"Place encounter in this bed",release:"Release stay",reason:"Release reason",
  takeOut:"Take out of service",putIn:"Return to service",transfer:"Transfer encounter to this bed",transferReason:"Transfer reason",
  pick:"Select a bed first.",noWards:"No wards in your facility.",noBeds:"No beds in this ward.",notCertified:"Bed information is shown as recorded at your hospital.",
  lookup:"Show current bed",found:"Current bed",none:"The encounter has no active bed.",
  all:"All",dirty:"EVS Turnover",isolation:"Isolation",filterLabel:"Filter beds by status",searchBeds:"Search bed or occupant",noMatchingBeds:"No beds match the active filter.",
  confirmReleaseTitle:"Confirm bed release",confirmReleaseAction:"Release bed"},
 fr:{language:"Langue",refresh:"Actualiser",wards:"Services et occupation",beds:"Lits",select:"Choisir le service",bed:"Lit",state:"État",occupant:"Occupant",since:"Depuis",patient:"Patient",chosen:"Lit sélectionné",noBed:"Aucun lit sélectionné. Choisissez un lit dans le tableau ci-dessus.",needStay:"Choisissez le patient et le séjour.",needFree:"Sélectionnez un lit libre et en service.",needOccupied:"Sélectionnez un lit occupé.",needTarget:"Sélectionnez un lit de destination libre.",serviceTitle:"État de service du lit",free:"Libre",
  occupied:"Occupé",inService:"En service",outOfService:"Hors service",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",
  unavailable:"Service des lits indisponible.",denied:"Action refusée : ",success:"Action acceptée par le serveur.",invalid:"Vérifiez les valeurs saisies.",
  warning:"Un lit accueille un seul patient et un séjour occupe un seul lit ; la base de données l'impose. Un transfert déplace le séjour entièrement ou pas du tout.",
  assign:"Placer le séjour dans ce lit",release:"Libérer le séjour",reason:"Motif de sortie du lit",
  takeOut:"Mettre hors service",putIn:"Remettre en service",transfer:"Transférer le séjour vers ce lit",transferReason:"Motif du transfert",
  pick:"Sélectionnez d'abord un lit.",noWards:"Aucun service dans votre établissement.",noBeds:"Aucun lit dans ce service.",notCertified:"Les informations de lit sont affichées telles qu'enregistrées dans votre établissement.",
  lookup:"Afficher le lit actuel",found:"Lit actuel",none:"Le séjour n'a pas de lit actif.",
  all:"Tous",dirty:"Ménage EVS",isolation:"Isolement",filterLabel:"Filtrer les lits par état",searchBeds:"Rechercher un lit ou un occupant",noMatchingBeds:"Aucun lit ne correspond au filtre actif.",
  confirmReleaseTitle:"Confirmer la libération du lit",confirmReleaseAction:"Libérer le lit"}
} as const;
type BedFilter="all"|"free"|"occupied"|"dirty"|"isolation"|"out";
export function BedBoard({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const [wards,setWards]=useState<Ward[]>([]),[ward,setWard]=useState<string>(""),[beds,setBeds]=useState<Bed[]>([]),[bed,setBed]=useState<Bed|null>(null);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [source,setSource]=useState<{asOf?:string;bedProjection?:BedProjection;readAt:number}|null>(null),[tick,setTick]=useState(()=>Date.now());
 const [f,setF]=useState({encounter:"",patient:"",releaseReason:"DISCHARGED" as typeof RELEASE[number],transferReason:"BED_CHANGE" as "BED_CHANGE"|"TRANSFERRED"});
 const [bedFilter,setBedFilter]=useState<BedFilter>("all");
 const [bedQuery,setBedQuery]=useState("");
 const [bedView,setBedView]=useState<"grid"|"table">("grid");
 type BedMeta={evs:"CLEAN"|"DIRTY"|"IN_PROGRESS";iso:"NONE"|"CONTACT"|"DROPLET"|"AIRBORNE";cohort:"ANY"|"F"|"M";acuity:"STANDARD"|"HIGH"|"CRITICAL";expectedDischarge:string};
 const BED_META_KEY=(w:string)=>`medicuria.bedboard.meta.v1.${w||"default"}`;
 const readBedMeta=(w:string):Record<string,BedMeta>=>{try{const raw=window.localStorage.getItem(BED_META_KEY(w));return raw?JSON.parse(raw) as Record<string,BedMeta>:{};}catch{return {};}};
 const [evsMeta,setEvsMeta]=useState<Record<string,BedMeta>>({});
 useEffect(()=>{if(ward)setEvsMeta(readBedMeta(ward));},[ward]);
 const metaOf=(id:string)=>evsMeta[id]??{evs:"CLEAN",iso:"NONE",cohort:"ANY",acuity:"STANDARD",expectedDischarge:""};
 const setMeta=(id:string,patch:Partial<BedMeta>)=>setEvsMeta(m=>{const next={...m,[id]:{...(m[id]??{evs:"CLEAN",iso:"NONE",cohort:"ANY",acuity:"STANDARD",expectedDischarge:""}),...patch}};try{if(ward)window.localStorage.setItem(BED_META_KEY(ward),JSON.stringify(next));}catch{/* storage disabled */}return next;});
 const [confirmRelease,setConfirmRelease]=useState(false);
 const current=screens.find(x=>x.id===screen)!;
 const loadBeds=useCallback(async(id:string)=>{
  const r=await bff<{beds:Bed[]}>("beds","GET","board/"+id);
  if(r.ok){setBeds(r.data.beds);setBed(p=>r.data.beds.find(b=>b.bedId===p?.bedId)||null);}
  else{setBeds([]);setBed(null);setWard("");setNotice(t.denied+serverMessage(r.error,lang));} // never leave an earlier bed list on screen after a failed read
 },[t.denied]);
 const load=useCallback(async()=>{
  const r=await bff<{wards:Ward[];asOf?:string;bedProjection?:BedProjection}>("beds","GET","occupancy");
  if(r.ok){const readAt=Date.now();setWards(r.data.wards);setSource({asOf:r.data.asOf,bedProjection:r.data.bedProjection,readAt});setTick(readAt);setState("ready");}
  else{setWards([]);setWard("");setBeds([]);setBed(null);setSource(null);setNotice(serverMessage(r.error,lang));setState(r.status===401?"signin":r.status===403?"forbidden":"error");}
 },[]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{const id=setInterval(()=>setTick(Date.now()),15000);return()=>clearInterval(id);},[]);
 const refresh=async()=>{await load();if(ward)await loadBeds(ward);};
 useAutoRefresh(refresh,state==="ready"&&!busy);
 const at=(d:Date)=>showTime(d,{seconds:true});
 const feed=source&&projectionNotice(source.bedProjection,lang,at),read=source&&readNotice(source.asOf,source.readAt,tick,lang,at);
 const chooseWard=async(id:string)=>{setWard(id);setBed(null);setBeds([]);try{if(id)window.localStorage.setItem("medicuria.nurse.ward",id);}catch{/* private mode */}if(id)await loadBeds(id);};
 // Hydrate URL/in-memory patient+encounter context once on mount (for assignment/transfer or bed highlighting).
 const initialPatientRef=useRef<string|null>(null);
 const initialWardRef=useRef<string|null>(null);
 useEffect(()=>{
  const q=new URLSearchParams(window.location.search);
  const qWard=q.get("ward");
  if(qWard&&uuid.test(qWard))initialWardRef.current=qWard.toLowerCase();
  const qPat=q.get("patientId")??q.get("patient");
  const qEnc=q.get("encounterId")??q.get("encounter");
  const ctx=takeEncounterContext();
  const pat=qPat&&uuid.test(qPat)?qPat.toLowerCase():ctx?.patient??takePatientHandoff()??"";
  const enc=qEnc&&uuid.test(qEnc)?qEnc.toLowerCase():ctx?.encounter??"";
  if(pat){initialPatientRef.current=pat;setF(s=>({...s,patient:s.patient||pat,encounter:s.encounter||enc}));}
 },[]);
 // Open the requested ward (?ward=), else saved nurse ward, else first ward with patients, else first ward.
 const opened=useRef(false);
 useEffect(()=>{
  if(opened.current||state!=="ready"||!wards.length)return;
  opened.current=true;
  let saved:string|null=null;
  try{saved=window.localStorage.getItem("medicuria.nurse.ward");}catch{saved=null;}
  const target=wards.find(w=>w.wardId===initialWardRef.current)
   ??wards.find(w=>w.wardId===saved)
   ??wards.find(w=>w.occupied>0)
   ??wards[0];
  setWard(target.wardId);
  void loadBeds(target.wardId);
 },[state,wards,loadBeds]);
 // Auto-select the bed occupied by the handed-off patient once beds load.
 useEffect(()=>{
  if(!initialPatientRef.current||!beds.length||bed)return;
  const match=beds.find(b=>b.patientId?.toLowerCase()===initialPatientRef.current);
  if(match){setBed(match);initialPatientRef.current=null;}
 },[beds,bed]);
 const who=usePatientIdentities(beds.flatMap(b=>b.patientId?[b.patientId]:[]));
 const bedAllergy=usePatientAllergyStatus(bed?.patientId,lang);
 const occupantOf=(b:Bed)=>b.patientId?patientLabel(who[b.patientId],lang):"—";
 const stateOf=(b:Bed)=>b.status==="OUT_OF_SERVICE"?t.outOfService:b.assignmentId?t.occupied:t.free;
 const run=async(route:string,body:object)=>{
  if(busy)return;setBusy(true);setNotice("");
  try{
   const r=await bff<Record<string,unknown>>("beds","POST",route,{body});
   if(!r.ok){setNotice(t.denied+serverMessage(r.error,lang));return;}
   setNotice(t.success);await load();if(ward)await loadBeds(ward);
  }finally{setBusy(false);}
 };
 const stay=uuid.test(f.encounter)&&uuid.test(f.patient);
 const free=!!bed&&!bed.assignmentId&&bed.status==="IN_SERVICE";
 const assignWhy=!free?t.needFree:!stay?t.needStay:"";
 const transferWhy=!free?t.needTarget:!uuid.test(f.encounter)?t.needStay:"";
 const assign=()=>{if(assignWhy){setNotice(assignWhy);return;}
  void run("assign/"+bed!.bedId,{commandId:crypto.randomUUID(),encounterId:f.encounter.toLowerCase(),patientId:f.patient.toLowerCase()});};
 const release=()=>{if(!bed||!bed.assignmentId){setNotice(t.needOccupied);return;}
  setConfirmRelease(true);};
 const executeRelease=()=>{
  setConfirmRelease(false);
  if(!bed||!bed.assignmentId)return;
  void run("release/"+bed.assignmentId,{commandId:crypto.randomUUID(),reason:f.releaseReason});
 };
 const service=(inService:boolean)=>{if(!bed){setNotice(t.pick);return;}void run("service/"+bed.bedId,{expectedRevision:bed.revision,inService});};
 const transfer=()=>{if(transferWhy){setNotice(transferWhy);return;}
  void run("transfer/"+f.encounter.toLowerCase(),{commandId:crypto.randomUUID(),toBedId:bed!.bedId,reason:f.transferReason});};
 const lookup=async()=>{
  if(!uuid.test(f.encounter)){setNotice(t.needStay);return;}
  const r=await bff<{ward:string;bed:string}>("beds","GET","placement/"+f.encounter.toLowerCase());
  setNotice(r.ok?t.found+": "+r.data.ward+" / "+r.data.bed:r.status===404?t.none:t.denied+serverMessage(r.error,lang));
 };
 const activeWard=wards.find(w=>w.wardId===ward);
 const bedKind=(b:Bed):"free"|"occupied"|"out"=>b.status==="OUT_OF_SERVICE"?"out":b.assignmentId?"occupied":"free";
 const dirtyBedsCount=beds.filter(b=>metaOf(b.bedId).evs!=="CLEAN").length;
 const isoBedsCount=beds.filter(b=>metaOf(b.bedId).iso!=="NONE").length;
 const freeCleanCount=beds.filter(b=>bedKind(b)==="free"&&metaOf(b.bedId).evs==="CLEAN").length;
 const wardOccPct=activeWard&&activeWard.bedsInService>0?Math.round((activeWard.occupied/activeWard.bedsInService)*100):0;
 const wardPressure=activeWard&&activeWard.bedsInService>0&&activeWard.free===0?"full":wardOccPct>=85?"high":"ok";
 const bedTabs:TabItem<BedFilter>[]=[
  {key:"all",label:t.all,count:beds.length},
  {key:"free",label:t.free,count:beds.filter(b=>bedKind(b)==="free").length},
  {key:"occupied",label:t.occupied,count:beds.filter(b=>bedKind(b)==="occupied").length},
  {key:"dirty",label:t.dirty,count:dirtyBedsCount,urgent:dirtyBedsCount>0},
  {key:"isolation",label:t.isolation,count:isoBedsCount,urgent:isoBedsCount>0},
  {key:"out",label:t.outOfService,count:beds.filter(b=>bedKind(b)==="out").length,urgent:true}
 ];
 const q=bedQuery.trim().toLowerCase();
 const visibleBeds=beds.filter(b=>{
  if(bedFilter==="dirty"&&metaOf(b.bedId).evs==="CLEAN")return false;
  else if(bedFilter==="isolation"&&metaOf(b.bedId).iso==="NONE")return false;
  else if((bedFilter==="free"||bedFilter==="occupied"||bedFilter==="out")&&bedKind(b)!==bedFilter)return false;
  if(!q)return true;
  return b.bed.toLowerCase().includes(q)||occupantOf(b).toLowerCase().includes(q);
 });
 const bedsideLink=(target:string,patientId:string,encounterId:string|null,label:ReactNode,primary=false)=>{
  const q=new URLSearchParams({patientId:patientId.toLowerCase()});
  if(encounterId&&uuid.test(encounterId))q.set("encounterId",encounterId.toLowerCase());
  const href=`${screenPath(target)}?${q.toString()}`;
  return <Link key={target} href={href} className={primary?`${bb.bedsideChip} ${bb.bedsideChipPrimary}`:bb.bedsideChip} onClick={e=>{
   if(!isEncounterNavigation(e))return;
   setPatientHandoff(patientId);
   if(encounterId&&uuid.test(encounterId)){
    setEncounterContext({patient:patientId,encounter:encounterId});
    if(target==="M06-S01")handoffToObservationCapture({patient:patientId,encounter:encounterId});
   }
  }}>{label}</Link>;
 };
 const chosenBed=<>
  <p role="status">{bed?t.chosen+": "+bed.bed+" · "+stateOf(bed)+(bed.patientId?" · "+occupantOf(bed):""):t.noBed}</p>
  {bed?.patientId&&<>
   <PatientBanner
    name={occupantOf(bed)}
    identifier={bed.patientId.slice(0,8)}
    location={`${activeWard?activeWard.ward+" · ":""}${t.bed} ${bed.bed}`}
    demographics={bed.assignedAt?`${t.since}: ${showTime(bed.assignedAt)}`:undefined}
    allergy={bedAllergy}
    lang={lang}
   />
   <div className={styles.actions} aria-label={lang==="fr"?"Actions cliniques au chevet":"Bedside clinical actions"}>
    {bedsideLink("M05-S01",bed.patientId,bed.encounterId,<><FileText size={14} aria-hidden="true"/>{lang==="fr"?"Dossier patient":"Patient chart"}</>,true)}
    {bedsideLink("M06-S01",bed.patientId,bed.encounterId,<><Activity size={14} aria-hidden="true"/>{lang==="fr"?"Constantes / NEWS2":"Vitals / NEWS2"}</>)}
    {bedsideLink("M09-S01",bed.patientId,bed.encounterId,<><Pill size={14} aria-hidden="true"/>{lang==="fr"?"Feuille MAR 24 h":"24-Hr MAR"}</>)}
    {bedsideLink("M10-S02",bed.patientId,bed.encounterId,<><ClipboardList size={14} aria-hidden="true"/>{lang==="fr"?"Plan de soins":"Care plan"}</>)}
    {bedsideLink("M10-S04",bed.patientId,bed.encounterId,<><MessagesSquare size={14} aria-hidden="true"/>{lang==="fr"?"Transmission SBAR":"SBAR handover"}</>)}
    {bedsideLink("M04-S06",bed.patientId,bed.encounterId,<><LogOut size={14} aria-hidden="true"/>{lang==="fr"?"Sortie":"Discharge"}</>)}
   </div>
  </>}
 </>;
 const stayPickers=(prefix:string)=><>
  <PatientPicker id={prefix+"-pat"} lang={lang} value={f.patient} onChange={v=>setF(s=>({...s,patient:v,encounter:""}))}/>
  <EncounterPicker id={prefix+"-enc"} lang={lang} patient={f.patient} value={f.encounter} onChange={v=>setF(s=>({...s,encounter:v}))}/>
 </>;
 return <section className={styles.root} lang={lang} data-screen-id={screen}>
  <div className={styles.head}><div><h1>{current[lang]}</h1></div>
   <OutsideShell><label className={styles.lang} htmlFor="bb-lang">{t.language}<select id="bb-lang" value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.warning}</p>
  <OutsideShell><nav className={styles.nav} data-workspace-peer-navigation aria-label={lang==="fr"?"Gestion des lits":"Bed management"}>{screens.map(s=><Link key={s.id} data-screen-id={s.id} href={screenPath(s.id)} aria-current={s.id===screen?"page":undefined}>{s.id==="M04-S04"?<BedDouble className="icon-md" aria-hidden="true"/>:<ArrowRightLeft className="icon-md" aria-hidden="true"/>}{s[lang]}</Link>)}</nav></OutsideShell>
  <div className={styles.head}><h2>{t.wards}</h2><button className={act.secondary+" button"} type="button" disabled={busy} onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {state==="loading"&&<p role="status">{lang==="fr"?"Chargement…":"Loading…"}</p>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<div role="alert"><RefusalState code={notice}/></div>}
  {state==="ready"&&feed&&read&&<div aria-live="polite" data-bed-projection-state={feed.state} data-bed-figures-old={read.old}>
   <p className={read.old?styles.warning:styles.notice}>{read.message}</p>
   <p className={feed.warn?styles.warning:styles.notice}>{feed.message}</p></div>}
  {state==="ready"&&<div className={styles.panel}>
   {!wards.length?<p role="status">{t.noWards}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.select}</th><th>{t.inService}</th><th>{t.occupied}</th><th>{t.free}</th><th>{t.outOfService}</th></tr></thead>
    <tbody>{wards.map(w=><tr key={w.wardId}><td><button className={act.secondary+" button"} type="button" aria-pressed={ward===w.wardId} onClick={()=>void chooseWard(w.wardId)}><Building2 aria-hidden="true"/>{w.ward} — {w.name}</button></td>
     <td>{w.bedsInService}</td><td>{w.occupied}</td><td>{w.free}</td><td>{w.bedsOutOfService}</td></tr>)}</tbody></table></div>}
  </div>}
  {ward&&<div className={styles.panel}>
   <div className={bb.barHeader}>
    <h2>{t.beds}{activeWard?` — ${activeWard.ward}${activeWard.name?" · "+activeWard.name:""}`:""}</h2>
    <div role="tablist" aria-label={lang==="fr"?"Affichage des lits":"Bed board view"} className={bb.viewSwitch}>
     <button type="button" role="tab" aria-selected={bedView==="grid"} className={bb.viewBtn} onClick={()=>setBedView("grid")}><LayoutGrid className="icon-sm" aria-hidden="true"/>{lang==="fr"?"Plan visuel":"Floorplan Grid"}</button>
     <button type="button" role="tab" aria-selected={bedView==="table"} className={bb.viewBtn} onClick={()=>setBedView("table")}><List className="icon-sm" aria-hidden="true"/>{lang==="fr"?"Tableau":"Table"}</button>
    </div>
   </div>
   {activeWard&&<dl className={bb.kpiStrip} aria-label={lang==="fr"?"Synthèse de l’unité":"Ward occupancy and turnover summary"}>
    <div className={bb.kpiTile} data-tone={wardPressure==="full"?"urgent":wardPressure==="high"?"warn":undefined}>
     <dt>{lang==="fr"?"Occupation du service":"Ward occupancy"}</dt>
     <dd>{wardOccPct}%</dd>
     <span className={bb.kpiSub}>{activeWard.occupied} / {activeWard.bedsInService} {t.inService.toLowerCase()}</span>
     <div className={bb.meter} aria-hidden="true"><span style={{width:`${Math.min(100,wardOccPct)}%`}} data-pressure={wardPressure}/></div>
    </div>
    <div className={bb.kpiTile}>
     <dt>{lang==="fr"?"Lits libres & propres":"Free & ready"}</dt>
     <dd>{freeCleanCount}</dd>
     <span className={bb.kpiSub}>{activeWard.free} {t.free.toLowerCase()}</span>
    </div>
    <div className={bb.kpiTile} data-tone={dirtyBedsCount>0?"warn":undefined}>
     <dt>{t.dirty}</dt>
     <dd>{dirtyBedsCount}</dd>
     <span className={bb.kpiSub}>{lang==="fr"?"À nettoyer / en cours":"Dirty / in progress"}</span>
    </div>
    <div className={bb.kpiTile} data-tone={isoBedsCount>0?"warn":undefined}>
     <dt>{t.isolation}</dt>
     <dd>{isoBedsCount}</dd>
     <span className={bb.kpiSub}>{lang==="fr"?"Précautions actives":"Active precautions"}</span>
    </div>
   </dl>}
   {beds.length>0&&<>
    <TabList tabs={bedTabs} active={bedFilter} onChange={k=>setBedFilter(k as BedFilter)} label={t.filterLabel} idPrefix="bed-status"/>
    <div className={styles.actions}>
     <Field label={t.searchBeds} lang={lang}>
      <input id="bb-search" type="search" value={bedQuery} onChange={e=>setBedQuery(e.target.value)} placeholder={t.searchBeds} autoComplete="off"/>
     </Field>
    </div>
    <p className={styles.muted} role="note">{lang==="fr"?"Les repères ménage EVS, isolement, cohorte et acuité sont enregistrés sur ce poste.":"EVS turnover, isolation, cohort, and acuity tags are saved on this station."}</p>
   </>}
   {!beds.length?<p role="status">{t.noBeds}</p>:!visibleBeds.length?<p role="status">{t.noMatchingBeds}</p>:bedView==="grid"?<div className={bb.floorplanGrid}>
    {visibleBeds.map(b=>{
     const kind=bedKind(b),m=metaOf(b.bedId),isSel=bed?.bedId===b.bedId;
     return <article key={b.bedId} className={bb.bedTile} data-kind={kind} data-selected={isSel||undefined}>
      <div className={bb.bedTileHead}>
       <button className={bb.bedSelectBtn} type="button" aria-pressed={isSel} onClick={()=>setBed(b)}><BedSingle size={16} aria-hidden="true"/><span>{b.bed}</span></button>
       <span className={bb.bedStateLabel} data-kind={kind}>{stateOf(b)}</span>
      </div>
      <div className={bb.bedOccupant}>{occupantOf(b)}</div>
      {b.assignedAt&&<div className={bb.bedSince}>{t.since}: {showTime(b.assignedAt)}</div>}
      {(m.iso!=="NONE"||m.acuity!=="STANDARD"||m.evs!=="CLEAN")&&<div className={bb.flagRow}>
       {m.acuity!=="STANDARD"&&<span className={bb.flagItem} data-tone="urgent">{m.acuity==="CRITICAL"?(lang==="fr"?"Acuité critique":"Critical acuity"):(lang==="fr"?"Acuité élevée":"High acuity")}</span>}
       {m.iso!=="NONE"&&<span className={bb.flagItem} data-tone="warn">{lang==="fr"?"Isolement":"Isolation"}: {m.iso}</span>}
       {m.evs!=="CLEAN"&&<span className={bb.flagItem}>EVS: {m.evs}</span>}
      </div>}
      <div className={bb.metaControls}>
       <label><span>EVS</span>
        <select aria-label={`${b.bed} EVS`} value={m.evs} onChange={e=>setMeta(b.bedId,{evs:e.target.value as "CLEAN"|"DIRTY"|"IN_PROGRESS"})}>
         <option value="CLEAN">{lang==="fr"?"Propre":"Clean"}</option>
         <option value="DIRTY">{lang==="fr"?"À nettoyer":"Dirty"}</option>
         <option value="IN_PROGRESS">{lang==="fr"?"En cours":"In Progress"}</option>
        </select>
       </label>
       <label><span>{lang==="fr"?"Isolement":"Isolation"}</span>
        <select aria-label={`${b.bed} Isolation`} value={m.iso} onChange={e=>setMeta(b.bedId,{iso:e.target.value as "NONE"|"CONTACT"|"DROPLET"|"AIRBORNE"})}>
         <option value="NONE">{lang==="fr"?"Aucun":"None"}</option>
         <option value="CONTACT">{lang==="fr"?"Contact":"Contact"}</option>
         <option value="DROPLET">{lang==="fr"?"Gouttelettes":"Droplet"}</option>
         <option value="AIRBORNE">{lang==="fr"?"Air":"Airborne"}</option>
        </select>
       </label>
       <label><span>{lang==="fr"?"Cohorte":"Cohort"}</span>
        <select aria-label={`${b.bed} Cohort`} value={m.cohort} onChange={e=>setMeta(b.bedId,{cohort:e.target.value as "ANY"|"F"|"M"})}>
         <option value="ANY">{lang==="fr"?"Indifférent":"Any"}</option><option value="F">{lang==="fr"?"Femme":"Female"}</option><option value="M">{lang==="fr"?"Homme":"Male"}</option>
        </select>
       </label>
       <label><span>{lang==="fr"?"Acuité":"Acuity"}</span>
        <select aria-label={`${b.bed} Acuity`} value={m.acuity} onChange={e=>setMeta(b.bedId,{acuity:e.target.value as "STANDARD"|"HIGH"|"CRITICAL"})}>
         <option value="STANDARD">{lang==="fr"?"Standard":"Standard"}</option><option value="HIGH">{lang==="fr"?"Élevée":"High"}</option><option value="CRITICAL">{lang==="fr"?"Critique":"Critical"}</option>
        </select>
       </label>
      </div>
      {b.patientId&&<>
       <label className={bb.dischargeRow}>
        <span>{lang==="fr"?"Sortie prévue":"Exp. Discharge"}</span>
        <input type="date" value={m.expectedDischarge} onChange={e=>setMeta(b.bedId,{expectedDischarge:e.target.value})}/>
       </label>
       <div className={bb.bedsideBar}>
        {bedsideLink("M05-S01",b.patientId,b.encounterId,<><FileText size={13} aria-hidden="true"/>{lang==="fr"?"Dossier":"Chart"}</>,true)}
        {bedsideLink("M06-S01",b.patientId,b.encounterId,<><Activity size={13} aria-hidden="true"/>{lang==="fr"?"Constantes":"Vitals"}</>)}
        {bedsideLink("M09-S01",b.patientId,b.encounterId,<><Pill size={13} aria-hidden="true"/>MAR</>)}
        {bedsideLink("M10-S04",b.patientId,b.encounterId,<><MessagesSquare size={13} aria-hidden="true"/>SBAR</>)}
        {bedsideLink("M04-S06",b.patientId,b.encounterId,<><LogOut size={13} aria-hidden="true"/>{lang==="fr"?"Sortie":"Discharge"}</>)}
       </div>
      </>}
     </article>;
    })}
   </div>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.bed}</th><th>{t.state}</th><th>{t.occupant}</th><th>{t.since}</th><th>{lang==="fr"?"Actions au chevet":"Bedside actions"}</th></tr></thead>
    <tbody>{visibleBeds.map(b=><tr key={b.bedId}><td><button className={bb.bedSelectBtn} type="button" aria-pressed={bed?.bedId===b.bedId} onClick={()=>setBed(b)}><BedSingle size={15} aria-hidden="true"/>{b.bed}</button></td>
     <td>{stateOf(b)}</td><td>{occupantOf(b)}</td><td>{b.assignedAt?showTime(b.assignedAt):"—"}</td>
     <td>{b.patientId?<div className={bb.bedsideBar} style={{borderTop:0,paddingTop:0}}>
      {bedsideLink("M05-S01",b.patientId,b.encounterId,<><FileText size={13} aria-hidden="true"/>{lang==="fr"?"Dossier":"Chart"}</>,true)}
      {bedsideLink("M06-S01",b.patientId,b.encounterId,<><Activity size={13} aria-hidden="true"/>{lang==="fr"?"Constantes":"Vitals"}</>)}
      {bedsideLink("M09-S01",b.patientId,b.encounterId,<><Pill size={13} aria-hidden="true"/>MAR</>)}
      {bedsideLink("M10-S04",b.patientId,b.encounterId,<><MessagesSquare size={13} aria-hidden="true"/>SBAR</>)}
      {bedsideLink("M04-S06",b.patientId,b.encounterId,<><LogOut size={13} aria-hidden="true"/>{lang==="fr"?"Sortie":"Discharge"}</>)}
     </div>:"—"}</td></tr>)}</tbody></table></div>}
  </div>}
  {screen==="M04-S04"&&<div className={styles.panel}>
   {chosenBed}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();assign();}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.assign} columns={2}>{stayPickers("bb")}</FormSection>
    <div className={styles.actions}><button className="button" type="submit" disabled={busy||Boolean(assignWhy)} aria-describedby={assignWhy?"bb-assign-why":undefined}><UserPlus aria-hidden="true"/>{t.assign}</button></div>
    {assignWhy&&<small id="bb-assign-why">{assignWhy}</small>}
   </form>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();release();}}>
    <FormSection legend={t.release} columns={2}>
     <Field label={t.reason} lang={lang} required><select id="bb-rel" value={f.releaseReason} onChange={e=>setF(s=>({...s,releaseReason:e.target.value as typeof RELEASE[number]}))}>{RELEASE.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
    </FormSection>
    <div className={styles.actions}><button className={act.secondary+" button"} type="submit" disabled={busy||!bed?.assignmentId} aria-describedby={bed?.assignmentId?undefined:"bb-release-why"}><LogOut aria-hidden="true"/>{t.release}</button></div>
    {!bed?.assignmentId&&<small id="bb-release-why">{t.needOccupied}</small>}
   </form>
   <h3>{t.serviceTitle}</h3>
   <div className={styles.actions}><button className={act.secondary+" button"} type="button" disabled={busy||!bed||bed.status!=="IN_SERVICE"||!!bed.assignmentId} onClick={()=>service(false)}><Ban aria-hidden="true"/>{t.takeOut}</button><button className={act.secondary+" button"} type="button" disabled={busy||!bed||bed.status!=="OUT_OF_SERVICE"} onClick={()=>service(true)}><Check aria-hidden="true"/>{t.putIn}</button></div>
  </div>}
  {screen==="M04-S05"&&<div className={styles.panel}>
   {chosenBed}
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();transfer();}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.transfer} columns={2}>
     {stayPickers("tc")}
     <Field label={t.transferReason} lang={lang} required><select id="tc-reason" value={f.transferReason} onChange={e=>setF(s=>({...s,transferReason:e.target.value as "BED_CHANGE"|"TRANSFERRED"}))}>{(["BED_CHANGE","TRANSFERRED"] as const).map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
    </FormSection>
    <div className={styles.actions}><button className="button" type="submit" disabled={busy||Boolean(transferWhy)} aria-describedby={transferWhy?"tc-why":undefined}><ArrowRightLeft aria-hidden="true"/>{t.transfer}</button><button className={act.secondary+" button"} type="button" disabled={busy||!uuid.test(f.encounter)} onClick={()=>void lookup()}><Search aria-hidden="true"/>{t.lookup}</button></div>
    {transferWhy&&<small id="tc-why">{transferWhy}</small>}
   </form>
  </div>}
  {screen==="M04-S04"&&<WardAdminPanel lang={lang} ward={ward} onChanged={async()=>{await load();if(ward)await loadBeds(ward);}}/>}
  {screen==="M04-S04"&&<CensusPanel lang={lang}/>}
  {screen==="M04-S05"&&<TransferCommandsPanel lang={lang}/>}
  {screen==="M04-S05"&&<DispositionPanel lang={lang}/>}
  <ConfirmDialog
   open={confirmRelease&&Boolean(bed?.assignmentId)}
   lang={lang}
   tone="danger"
   busy={busy}
   title={t.confirmReleaseTitle}
   message={bed?(lang==="fr"
    ?`Libérer le lit ${bed.bed} (${occupantOf(bed)}) avec le motif « ${stateLabel(f.releaseReason,lang)} » ?`
    :`Release bed ${bed.bed} (${occupantOf(bed)}) with reason "${stateLabel(f.releaseReason,lang)}"?`):""}
   confirmLabel={t.confirmReleaseAction}
   onCancel={()=>setConfirmRelease(false)}
   onConfirm={executeRelease}
  />
  <p className={styles.footer}>{t.notCertified}</p>
 </section>;
}
