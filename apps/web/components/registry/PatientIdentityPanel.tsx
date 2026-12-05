"use client";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {bff} from "../../lib/clinical-bff";
import {filterRows,STATUSES,canRequestCorrection,duplicatePanelMode,duplicateFlag,DUPLICATE_CANDIDATE_ROUTE_CONNECTED,type DuplicateFlag,type Row,type StatusFilter} from "../../lib/registry/patient-filter";
import {PatientAttributesPanel,PatientSearchForm,type AttributeLeaveGuard} from "./PatientAttributes";
import styles from "../../app/workforce/referrals/referrals.module.css";
import act from "../shared-pickers/actions.module.css";
type Detail=Row&{mergedInto:string|null;legalName:string|null;dateOfBirth:string|null;estimatedAgeYears:number|null;birthInformation:string;language:string;history:{supersededRevision:number;changeKind:string;reasonCode:string;supersededAt:string}[]};
type Page={items:Row[];nextCursor?:string};
const dict={
 en:{title:"Facility patient list (registry BFF)",q:"Identifier prefix",status:"Identity status",refresh:"Refresh",open:"Open selected patient",empty:"No patients match.",
  signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",unavailable:"Registry service unavailable.",
  scope:"This list filter covers only the loaded, facility-authorized page and identifier prefixes. Use the name and birth-date search for a server-side match.",
  profile:"Identity profile",fix:"Request demographic correction",merged:"Merged into",lineage:"Superseded demographic states",none:"No superseded states.",
  dup:"Duplicate flag",dupOff:"The duplicate-candidate lookup is not connected to this screen. No match is implied; use “Duplicate identity review” for evidence-based review.",dupUnknown:"Open a patient to read the duplicate flag.",dupNone:"No indexed duplicate leads. Absence of a lead is not proof of uniqueness.",dupLeads:"possible duplicate lead(s) in the keyed name and birth-date index. A lead is never a confirmed duplicate; review it in “Duplicate identity review”.",dupUnavailable:"Duplicate flag unavailable (reviewer role required or service unavailable). This is not a negative result.",review:"Review duplicates (M01-S05)",more:"Load more"},
 fr:{title:"Liste des patients de l'établissement (BFF du registre)",q:"Préfixe d'identifiant",status:"État d'identité",refresh:"Actualiser",open:"Ouvrir le patient sélectionné",empty:"Aucun patient correspondant.",
  signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",unavailable:"Service du registre indisponible.",
  scope:"Ce filtre ne porte que sur la page chargée, autorisée pour l'établissement, et sur des préfixes d'identifiant. Utilisez la recherche par nom et date de naissance pour une correspondance côté serveur.",
  profile:"Profil d'identité",fix:"Demander une correction démographique",merged:"Fusionné dans",lineage:"États démographiques remplacés",none:"Aucun état remplacé.",
  dup:"Indicateur de doublon",dupOff:"La recherche de doublons n'est pas reliée à cet écran. Aucune correspondance n'est supposée ; utilisez « Examen des doublons d'identité » pour l'examen fondé sur des preuves.",dupUnknown:"Ouvrez un patient pour lire l'indicateur de doublon.",dupNone:"Aucune piste de doublon indexée. L'absence de piste ne prouve pas l'unicité.",dupLeads:"piste(s) de doublon possible(s) dans l'index à clé nom et date de naissance. Une piste n'est jamais un doublon confirmé ; examinez-la dans « Examen des doublons d'identité ».",dupUnavailable:"Indicateur de doublon indisponible (rôle de réviseur requis ou service indisponible). Ce n'est pas un résultat négatif.",review:"Examiner les doublons (M01-S05)",more:"Charger la suite"}
} as const;
export function PatientIdentityPanel({screen}:{screen:"M01-S01"|"M01-S03"}){
 const [lang,setLang]=useShellLanguage();const t=dict[lang];
 const [rows,setRows]=useState<Row[]>([]),[next,setNext]=useState<string|undefined>();
 const [q,setQ]=useState(""),[st,setSt]=useState<StatusFilter>("ALL");
 const [sel,setSel]=useState<Detail|null>(null),[picked,setPicked]=useState("");
 const attributeGuard=useRef<AttributeLeaveGuard>(proceed=>proceed()),openGeneration=useRef(0);
 const registerAttributeGuard=useCallback((guard:AttributeLeaveGuard)=>{attributeGuard.current=guard;},[]);
 useEffect(()=>()=>{openGeneration.current++;},[]);
 const [dupFlag,setDupFlag]=useState<DuplicateFlag>({state:"unknown"});
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const load=useCallback(async(after?:string)=>{
  const r=await bff<Page>("registry","GET","page",{query:after?{limit:25,after}:{limit:25}});
  if(r.ok){setRows(p=>after?[...p,...r.data.items]:r.data.items);setNext(r.data.nextCursor);setState("ready");}
  else{setRows([]);if([401,403,404].includes(r.status)){openGeneration.current++;setSel(null);setPicked("");}setState(r.status===401?"signin":r.status===403?"forbidden":"error");}
 },[]);
 useEffect(()=>{void load();},[load]);
 const shown=filterRows(rows,q,st);
 const open=async(id=picked)=>{
  if(!id)return;
  const epoch=++openGeneration.current;setSel(null);setDupFlag({state:"unknown"});
  const r=await bff<Detail>("registry","GET","read/"+id);
  if(epoch!==openGeneration.current)return;
  if(!r.ok){if([401,403,404].includes(r.status)){setPicked("");setState(r.status===401?"signin":r.status===403?"forbidden":"error");}return;}
  if(r.data?.patientId!==id){setState("error");return;}
  setSel(r.data);
  if(r.ok&&screen==="M01-S03"&&DUPLICATE_CANDIDATE_ROUTE_CONNECTED&&r.data.identityStatus!=="MERGED"){
   const c=await bff<{items:unknown}>("registry","GET","candidates/"+id);
   if(epoch!==openGeneration.current)return;
   setDupFlag(c.ok?duplicateFlag(c.data.items):{state:"unavailable"});
  }
 };
 return <section className={styles.root} lang={lang} aria-label={t.title} data-m01-panel={screen}>
  <div className={styles.head}><h2>{t.title}</h2>
   <OutsideShell><label className={styles.lang}>Language / Langue<select value={lang} onChange={e=>setLang(e.target.value as "en"|"fr")}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  {screen==="M01-S01"&&<PatientSearchForm lang={lang} onPick={id=>setPicked(id)}/>}
  <p className={styles.muted}>{t.scope}</p>
  <div className={styles.grid}>
   <label className={styles.field} htmlFor="pi-q">{t.q}<input id="pi-q" value={q} spellCheck={false} autoComplete="off" onChange={e=>setQ(e.target.value)}/></label>
   <label className={styles.field} htmlFor="pi-st">{t.status}<select id="pi-st" value={st} onChange={e=>setSt(e.target.value as StatusFilter)}>{STATUSES.map(s=><option key={s} value={s}>{stateLabel(s,lang)}</option>)}</select></label></div>
  <div className={styles.actions}><button className={act.secondary} type="button" onClick={()=>void load()}>{t.refresh}</button></div>
  {state==="loading"&&<p role="status">Loading / Chargement</p>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<div role="alert"><RefusalState kind="unreachable"/></div>}
  {state==="ready"&&(!shown.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
   <thead><tr><th>ID</th><th>{t.status}</th><th>#</th></tr></thead>
   <tbody>{shown.map(p=><tr key={p.patientId}><td><button className={act.secondary} type="button" aria-pressed={picked===p.patientId} onClick={()=>setPicked(p.patientId)}>{p.patientId.slice(0,8)}</button></td><td>{stateLabel(p.identityStatus,lang)}</td><td>{p.revision}</td></tr>)}</tbody></table></div>)}
  {next&&<div className={styles.actions}><button className={act.secondary} type="button" onClick={()=>void load(next)}>{t.more}</button></div>}
  <div className={styles.actions}><button type="button" disabled={!picked} onClick={()=>attributeGuard.current(()=>void open())}>{t.open}</button></div>
  {screen==="M01-S03"&&sel&&<div className={styles.details} aria-live="polite"><h3>{t.profile}</h3>
   <dl><div><dt>ID</dt><dd><code>{sel.patientId}</code></dd></div><div><dt>{t.status}</dt><dd>{stateLabel(sel.identityStatus,lang)}</dd></div>
    <div><dt>#</dt><dd>{sel.revision}</dd></div>{sel.mergedInto&&<div><dt>{t.merged}</dt><dd><code>{sel.mergedInto}</code></dd></div>}</dl>
   <h4>{t.lineage}</h4>{!sel.history.length?<p className={styles.muted}>{t.none}</p>:<ul>{sel.history.map(h=><li key={h.supersededRevision}>r{h.supersededRevision} · {stateLabel(h.changeKind,lang)} · {h.reasonCode}</li>)}</ul>}
   {canRequestCorrection(sel.identityStatus,sel.mergedInto)&&<Link href={screenPath("M01-S04")}>{t.fix}</Link>}
   <PatientAttributesPanel key={sel.patientId} onGuardReady={registerAttributeGuard} patientId={sel.patientId} lang={lang} editable={canRequestCorrection(sel.identityStatus,sel.mergedInto)}/></div>}
  {screen==="M01-S01"&&sel&&<p role="status"><Link href={screenPath("M01-S03")}>{sel.patientId.slice(0,8)} · {stateLabel(sel.identityStatus,lang)}</Link></p>}
  {screen==="M01-S03"&&<div className={styles.panel}><h3>{t.dup}</h3>{duplicatePanelMode(DUPLICATE_CANDIDATE_ROUTE_CONNECTED)==="not_connected"?<p className={styles.muted} role="note">{t.dupOff}</p>:
   <div aria-live="polite">{dupFlag.state==="unknown"?<p className={styles.muted}>{t.dupUnknown}</p>:dupFlag.state==="unavailable"?<p role="alert">{t.dupUnavailable}</p>:dupFlag.state==="none"?<p className={styles.muted}>{t.dupNone}</p>:
    <p role="status"><strong>{dupFlag.count}</strong> {t.dupLeads} <Link href={screenPath("M01-S05")}>{t.review}</Link></p>}</div>}</div>}
 </section>;
}
