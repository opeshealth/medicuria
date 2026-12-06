"use client";
import {ArrowRightLeft,Ban,BedDouble,BedSingle,Building2,Check,LogOut,RefreshCw,Search,UserPlus} from "lucide-react";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {EncounterPicker,PatientPicker} from "../shared-pickers/pickers";
import {TransferCommandsPanel} from "../encounters/EncounterCommands";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {bff,uuid} from "../../lib/clinical-bff";
import {projectionNotice,readNotice,type BedProjection} from "../../lib/beds/projection-status";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {CensusPanel,DispositionPanel} from "./AdtPanel";
import {WardAdminPanel} from "./WardAdminPanel";
import act from "../shared-pickers/actions.module.css";
export type Screen="M04-S04"|"M04-S05";
type Locale="en"|"fr";
type Ward={wardId:string;ward:string;name:string;bedsInService:number;bedsOutOfService:number;occupied:number;free:number};
type Bed={bedId:string;bed:string;status:string;revision:number;assignmentId:string|null;encounterId:string|null;patientId:string|null;assignedAt:string|null};
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M04-S04",en:"Bed board",fr:"Tableau des lits"},
 {id:"M04-S05",en:"Transfer coordination",fr:"Coordination des transferts"}];
const RELEASE=["DISCHARGED","TRANSFERRED","BED_CHANGE","ASSIGNED_IN_ERROR","DECEASED"] as const;
const dict={
 en:{language:"Language",refresh:"Refresh",wards:"Wards and occupancy",beds:"Beds",select:"Select ward",bed:"Bed",state:"State",occupant:"Occupant (encounter)",free:"Free",
  occupied:"Occupied",inService:"In service",outOfService:"Out of service",signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",
  unavailable:"Bed service unavailable.",denied:"Action refused: ",success:"The server accepted the action.",invalid:"Check the entered values.",
  warning:"A bed holds one patient and an encounter holds one bed; the database enforces both. A transfer moves the stay atomically or not at all.",
  assign:"Place encounter in this bed",encounterId:"Encounter ID",patientId:"Patient ID",release:"Release stay",reason:"Release reason",
  takeOut:"Take out of service",putIn:"Return to service",transfer:"Transfer encounter to this bed",transferReason:"Transfer reason",
  pick:"Select a bed first.",noWards:"No wards in your facility.",noBeds:"No beds in this ward.",notCertified:"Bed information is shown as recorded at your hospital.",
  lookup:"Find current bed of an encounter",found:"Current bed",none:"The encounter has no active bed."},
 fr:{language:"Langue",refresh:"Actualiser",wards:"Services et occupation",beds:"Lits",select:"Choisir le service",bed:"Lit",state:"État",occupant:"Occupant (séjour)",free:"Libre",
  occupied:"Occupé",inService:"En service",outOfService:"Hors service",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",
  unavailable:"Service des lits indisponible.",denied:"Action refusée : ",success:"Action acceptée par le serveur.",invalid:"Vérifiez les valeurs saisies.",
  warning:"Un lit accueille un seul patient et un séjour occupe un seul lit ; la base de données l'impose. Un transfert déplace le séjour entièrement ou pas du tout.",
  assign:"Placer le séjour dans ce lit",encounterId:"Identifiant du séjour",patientId:"Identifiant du patient",release:"Libérer le séjour",reason:"Motif de sortie du lit",
  takeOut:"Mettre hors service",putIn:"Remettre en service",transfer:"Transférer le séjour vers ce lit",transferReason:"Motif du transfert",
  pick:"Sélectionnez d'abord un lit.",noWards:"Aucun service dans votre établissement.",noBeds:"Aucun lit dans ce service.",notCertified:"Les informations de lit sont affichées telles qu'enregistrées dans votre établissement.",
  lookup:"Trouver le lit actuel d'un séjour",found:"Lit actuel",none:"Le séjour n'a pas de lit actif."}
} as const;
function Field({label,value,onChange,id}:{label:string;value:string;onChange:(v:string)=>void;id:string}){
 return <label className={styles.field} htmlFor={id}>{label}<input id={id} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></label>;
}
export function BedBoard({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const [wards,setWards]=useState<Ward[]>([]),[ward,setWard]=useState<string>(""),[beds,setBeds]=useState<Bed[]>([]),[bed,setBed]=useState<Bed|null>(null);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [source,setSource]=useState<{asOf?:string;bedProjection?:BedProjection;readAt:number}|null>(null),[tick,setTick]=useState(()=>Date.now());
 const [f,setF]=useState({encounter:"",patient:"",releaseReason:"DISCHARGED" as typeof RELEASE[number],transferReason:"BED_CHANGE" as "BED_CHANGE"|"TRANSFERRED",lookup:""});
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
 const at=(d:Date)=>showTime(d,{seconds:true});
 const feed=source&&projectionNotice(source.bedProjection,lang,at),read=source&&readNotice(source.asOf,source.readAt,tick,lang,at);
 const chooseWard=async(id:string)=>{setWard(id);setBed(null);setBeds([]);if(id)await loadBeds(id);};
 const run=async(route:string,body:object)=>{
  if(busy)return;setBusy(true);setNotice("");
  try{
   const r=await bff<Record<string,unknown>>("beds","POST",route,{body});
   if(!r.ok){setNotice(t.denied+serverMessage(r.error,lang));return;}
   setNotice(t.success);await load();if(ward)await loadBeds(ward);
  }finally{setBusy(false);}
 };
 const need=()=>{if(!bed){setNotice(t.pick);return false;}return true;};
 const assign=()=>{if(!need())return;if(!uuid.test(f.encounter)||!uuid.test(f.patient)){setNotice(t.invalid);return;}
  void run("assign/"+bed!.bedId,{commandId:crypto.randomUUID(),encounterId:f.encounter.toLowerCase(),patientId:f.patient.toLowerCase()});};
 const release=()=>{if(!bed||!bed.assignmentId){setNotice(t.pick);return;}
  void run("release/"+bed.assignmentId,{commandId:crypto.randomUUID(),reason:f.releaseReason});};
 const service=(inService:boolean)=>{if(!need())return;void run("service/"+bed!.bedId,{expectedRevision:bed!.revision,inService});};
 const transfer=()=>{if(!need())return;if(!uuid.test(f.encounter)){setNotice(t.invalid);return;}
  void run("transfer/"+f.encounter.toLowerCase(),{commandId:crypto.randomUUID(),toBedId:bed!.bedId,reason:f.transferReason});};
 const lookup=async()=>{
  if(!uuid.test(f.lookup)){setNotice(t.invalid);return;}
  const r=await bff<{ward:string;bed:string}>("beds","GET","placement/"+f.lookup.toLowerCase());
  setNotice(r.ok?t.found+": "+r.data.ward+" / "+r.data.bed:r.status===404?t.none:t.denied+serverMessage(r.error,lang));
 };
 return <main className={styles.root} lang={lang} data-screen-id={screen}>
  <div className={styles.head}><div><h1>{current[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.warning}</p>
  <nav className={styles.nav} data-workspace-peer-navigation aria-label={lang==="fr"?"Gestion des lits":"Bed management"}>{screens.map(s=><Link key={s.id} data-screen-id={s.id} href={screenPath(s.id)} aria-current={s.id===screen?"page":undefined} style={{gap:"var(--space-2)"}}>{s.id==="M04-S04"?<BedDouble className="icon-md" aria-hidden="true"/>:<ArrowRightLeft className="icon-md" aria-hidden="true"/>}{s[lang]}</Link>)}</nav>
  <div className={styles.head}><h2>{t.wards}</h2><button className={act.secondary+" button"} type="button" disabled={busy} onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {state==="loading"&&<p role="status">Loading / Chargement</p>}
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
  {ward&&<div className={styles.panel}><h2>{t.beds}</h2>
   {!beds.length?<p role="status">{t.noBeds}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.bed}</th><th>{t.state}</th><th>{t.occupant}</th></tr></thead>
    <tbody>{beds.map(b=><tr key={b.bedId}><td><button className={act.secondary+" button"} type="button" aria-pressed={bed?.bedId===b.bedId} onClick={()=>setBed(b)}><BedSingle aria-hidden="true"/>{b.bed}</button></td>
     <td>{b.status==="OUT_OF_SERVICE"?t.outOfService:b.assignmentId?t.occupied:t.free}</td><td>{b.encounterId?<code>{b.encounterId.slice(0,8)}…</code>:"—"}</td></tr>)}</tbody></table></div>}
  </div>}
  {screen==="M04-S04"&&<div className={styles.panel}><div className={styles.grid}>
   <EncounterPicker id="bb-enc" lang={lang} patient={f.patient} value={f.encounter} onChange={v=>setF(s=>({...s,encounter:v}))}/>
   <PatientPicker id="bb-pat" lang={lang} value={f.patient} onChange={v=>setF(s=>({...s,patient:v,encounter:""}))}/>
   <label className={styles.field} htmlFor="bb-rel">{t.reason}<select id="bb-rel" value={f.releaseReason} onChange={e=>setF(s=>({...s,releaseReason:e.target.value as typeof RELEASE[number]}))}>{RELEASE.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></label></div>
   <div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={assign}><UserPlus aria-hidden="true"/>{t.assign}</button><button className={act.secondary+" button"} type="button" disabled={busy} onClick={release}><LogOut aria-hidden="true"/>{t.release}</button>
    <button className={act.secondary+" button"} type="button" disabled={busy} onClick={()=>service(false)}><Ban aria-hidden="true"/>{t.takeOut}</button><button className={act.secondary+" button"} type="button" disabled={busy} onClick={()=>service(true)}><Check aria-hidden="true"/>{t.putIn}</button></div></div>}
  {screen==="M04-S05"&&<div className={styles.panel}><div className={styles.grid}>
   <PatientPicker id="tc-pat" lang={lang} value={f.patient} onChange={v=>setF(s=>({...s,patient:v,encounter:""}))}/><EncounterPicker id="tc-enc" lang={lang} patient={f.patient} value={f.encounter} onChange={v=>setF(s=>({...s,encounter:v}))}/>
   <label className={styles.field} htmlFor="tc-reason">{t.transferReason}<select id="tc-reason" value={f.transferReason} onChange={e=>setF(s=>({...s,transferReason:e.target.value as "BED_CHANGE"|"TRANSFERRED"}))}><option>BED_CHANGE</option><option>TRANSFERRED</option></select></label>
   <Field id="tc-look" label={t.lookup} value={f.lookup} onChange={v=>setF(s=>({...s,lookup:v}))}/></div>
   <div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={transfer}><ArrowRightLeft aria-hidden="true"/>{t.transfer}</button><button className={act.secondary+" button"} type="button" disabled={busy} onClick={()=>void lookup()}><Search aria-hidden="true"/>{t.lookup}</button></div></div>}
  {screen==="M04-S04"&&<WardAdminPanel lang={lang} ward={ward} onChanged={async()=>{await load();if(ward)await loadBeds(ward);}}/>}
  {screen==="M04-S04"&&<CensusPanel lang={lang}/>}
  {screen==="M04-S05"&&<TransferCommandsPanel lang={lang}/>}
  {screen==="M04-S05"&&<DispositionPanel lang={lang}/>}
  <p className={styles.footer}>{t.notCertified}</p>
 </main>;
}
