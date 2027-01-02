"use client";
import {BellRing,Check,Eye,FilePlus2,Save,Send} from "lucide-react";
import {programmeDisplayText} from "../../lib/programmes/pages";
import Link from "next/link";
import {useEffect,useState} from "react";
import type {ReactNode} from "react";
import styles from "../offline/offline.module.css";
import {facilityInputToIso,InFrontDialog,InFrontDisclosure,StateMessage} from "../dashboards/kit";
import {OutsideShell} from "../app-shell/ShellControls";
import {PrintShownButton} from "../drawn-support/PrintShownButton";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {PatientPicker} from "../shared-pickers/pickers";
import {MAL_PAGES,SUR_PAGES,word,type MalSlug,type SurSlug} from "../../lib/programmes/pages";
import {MAL_CARE} from "./CareWorkspace";
import {cellText} from "../../lib/programmes/codes";
import {Badge,Decide,Loaded,PageIcon,Pager,Pick,Table,Text,lines,s,useCommand,useData,when,type Ctx,type Paged,type Row} from "./ExchangeWorkspace";

/** The surveillance pages reuse the exchange page kit. The service decides every rule; the page shows the state and sends one command at a time. */
const L=(c:Ctx,en:string,fr:string)=>c.lang==="fr"?fr:en;
const list=(v:unknown)=>Array.isArray(v)?v.map(String):[];

/** Picks an approved condition by name. A list that cannot be read says so; it never looks like "no condition". */
function ConditionPick({c,id,value,set}:{c:Ctx;id:string;value:string;set:(code:string)=>void}){
 const {r,reload}=useData<{items:Row[]}>("sur/conditions");
 return <Loaded c={c} r={r} reload={reload}>{d=><div className={styles.field}><label htmlFor={id}>{c.w("condition")}</label>
  <select id={id} className={styles.input} value={value} onChange={e=>set(e.target.value)}><option value="">—</option>
   {d.items.filter(x=>x.status==="ACTIVE").map(x=><option key={String(x.id)} value={String(x.code)}>{s(c.lang==="fr"?x.labelFr:x.labelEn)} ({s(x.code)})</option>)}</select></div>}</Loaded>;
}

/** Approved conditions are shared by the four pages: a facility starts with none, and nothing is counted until one is approved by two people. */
function Conditions({c}:{c:Ctx}){
 const {r,reload}=useData<{items:Row[]}>("sur/conditions");
 const [f,setF]=useState<Record<string,string>>({});const cmd=useCommand(c,reload);
 return <section className={styles.panel}><h2>{c.w("conditions")}</h2>
  <Loaded c={c} r={r} reload={reload}>{d=>d.items.length?<Table c={c} rows={d.items} cols={[["code","Code","Code"],["revision","Revision","Révision"],["status","Status","Statut"],["labelEn","Name (EN)","Nom (EN)"],["labelFr","Name (FR)","Nom (FR)"],["classifications","Classifications","Classifications"],["notifyWithinHours","Notify within (h)","Notifier sous (h)"],["programmes","Programmes","Programmes"]]}
   action={x=>x.status==="DRAFT"?<Decide c={c} path={`sur/conditions/${x.id}/decision`} version={x.version} after={reload} buttons={[{label:c.w("approve"),body:{approve:true}},{label:c.w("reject"),body:{approve:false},danger:true}]}/>:null}/>
   :<StateMessage kind="empty" message={c.w("noCondition")}/>}</Loaded>
  <div className={styles.actions}><button type="button" className="button-secondary" disabled={cmd.busy} onClick={()=>void cmd.run("sur/conditions/shipped-list",{})}><FilePlus2 aria-hidden="true"/>{L(c,"Add the usual notifiable diseases as drafts","Ajouter les maladies à déclaration habituelles comme brouillons")}</button></div>
  <InFrontDisclosure label={c.w("newDraft")} icon={FilePlus2} title={c.w("newDraft")} lang={c.lang} busy={cmd.busy} saved={cmd.ok}><div className={styles.formGrid}>
   {([["code","Condition code","Code de l'affection"],["labelEn","Name in English","Nom en anglais"],["labelFr","Name in French","Nom en français"],["definitionVersion","Approved definition version","Version de la définition approuvée"],
     ["approvalRef","Approval reference","Référence d'approbation"],["hours","Notify within, hours (1 to 720)","Notifier sous, heures (1 à 720)"],["classes","Classification codes, one per line","Codes de classification, un par ligne"],["programmes","Programmes, one per line (for example MAL)","Programmes, un par ligne (par exemple MAL)"]] as const)
    .map(([k,en,fr])=><Text key={k} id={"c-"+k} label={L(c,en,fr)} value={f[k]??""} set={v=>setF({...f,[k]:v})} area={k==="classes"||k==="programmes"} type={k==="hours"?"number":"text"}/>)}
   <Text id="c-reason" label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy} onClick={()=>void cmd.run("sur/conditions",{code:f.code,labelEn:f.labelEn,labelFr:f.labelFr,definitionVersion:f.definitionVersion,
    classifications:lines(f.classes??""),notifyWithinHours:Number(f.hours),programmes:lines(f.programmes??""),approvalRef:f.approvalRef,reason:f.reason})}><Save aria-hidden="true"/>{c.w("save")}</button></div>{cmd.view}</InFrontDisclosure>
 </section>;
}

// ---- SUR-F-P02
function Signals({c}:{c:Ctx}){
 const [status,setStatus]=useState("OPEN"),[page,setPage]=useState(0);
 const {r,reload}=useData<Paged>(`sur/signals?page=${page}&size=25`+(status?"&status="+status:""));
 const [patient,setPatient]=useState("");const [f,setF]=useState<Record<string,string>>({type:"MANUAL",synthetic:"false"});const cmd=useCommand(c,reload);
 return <>
  <section className={styles.panel}><Pick id="s-status" label={c.w("status")} value={status} set={v=>{setStatus(v);setPage(0);}} options={["OPEN","ROUTED","DISMISSED",""]}/>
   <Loaded c={c} r={r} reload={reload}>{d=><><Table c={c} rows={d.items} cols={[["observedAt","Observed","Observé"],["conditionCode","Condition","Affection"],["signalType","Type","Type"],["ruleRef","Rule","Règle"],["sourceRef","Source","Source"],["evidenceRefs","Evidence","Preuves"],["status","Status","Statut"],["caseId","Case","Cas"]]}
    action={x=>x.status==="OPEN"?<Decide c={c} path={`sur/signals/${x.id}/review`} version={x.version} after={reload} buttons={[{label:c.w("accept"),body:{decision:"ACCEPT"}},{label:c.w("dismiss"),body:{decision:"DISMISS"},danger:true}]}/>:null}/>
    <Pager c={c} p={d} set={setPage}/></>}</Loaded></section>
  <section className={styles.panel}><h2>{c.w("raise")}</h2>
   <PatientPicker id="s-patient" value={patient} onChange={setPatient} lang={c.lang} label={c.w("patient")}/>
   <div className={styles.formGrid}>
    <ConditionPick c={c} id="s-condition" value={f.condition??""} set={v=>setF(x=>({...x,condition:v}))}/>
    {([["sourceRef","Source reference","Référence de la source"],["ruleRef","Approved rule (required for diagnosis and laboratory)","Règle approuvée (requise pour diagnostic et laboratoire)"],["evidence","Evidence references, one per line","Références des preuves, une par ligne"]] as const)
     .map(([k,en,fr])=><Text key={k} id={"s-"+k} label={L(c,en,fr)} value={f[k]??""} set={v=>setF({...f,[k]:v})} area={k==="evidence"}/>)}
    <Pick id="s-type" label="Type" value={f.type} set={v=>setF({...f,type:v})} options={["MANUAL","EVENT","DIAGNOSIS","LAB"]}/>
    <Pick id="s-syn" label={L(c,"Not about a real patient","Ne concerne pas un vrai patient")} value={f.synthetic} set={v=>setF({...f,synthetic:v})} options={["false","true"]}/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy} onClick={()=>void cmd.run("sur/signals",{sourceRef:f.sourceRef,sourceVersion:1,condition:f.condition,ruleRef:f.ruleRef||null,
    patient:patient||null,encounter:null,observedAt:new Date().toISOString(),signalType:f.type,evidence:lines(f.evidence??""),synthetic:f.synthetic==="true"})}><Send aria-hidden="true"/>{c.w("raise")}</button></div>{cmd.view}</section>
  <Conditions c={c}/></>;
}

// ---- SUR-F-P04 and SUR-F-P03 share the case list
function CaseList({c,notify,programme,readOnly}:{c:Ctx;notify?:boolean;programme?:string;readOnly?:boolean}){
 const [condition,setCondition]=useState(""),[state,setState]=useState(notify?"confirmed":""),[page,setPage]=useState(0),[open,setOpen]=useState<string|null>(null);
 const q=`sur/cases?page=${page}&size=25`+(condition?"&condition="+encodeURIComponent(condition):"")+(state?"&state="+state:"")+(programme?"&programme="+programme:"");
 const {r,reload}=useData<Paged>(q);
 return <>
  <section className={styles.panel}><div className={styles.formGrid}>
   <ConditionPick c={c} id="k-cond" value={condition} set={v=>{setCondition(v);setPage(0);}}/>
   <Pick id="k-state" label={c.w("state")} value={state} set={v=>{setState(v);setPage(0);}} options={["","under_review","suspected","confirmed","indeterminate","discarded","retracted"]}/></div>
   <Loaded c={c} r={r} reload={reload}>{d=><><Table c={c} rows={d.items} cols={[["episodeRef","Episode","Épisode"],["conditionCode","Condition","Affection"],["state","State","État"],["classification","Classification","Classification"],["firstObservedAt","First observed","Premier constat"],
    ["notifyDueAt","Notify by","Notifier avant"],["notifiedRevision","Notified revision","Révision notifiée"],["notificationState","Delivery","Envoi"]]}
    action={x=><><span>{x.notificationOverdue===true&&<Badge v={c.w("overdue")}/>}</span><button type="button" className="button-secondary" onClick={()=>setOpen(open===x.id?null:String(x.id))}><Eye aria-hidden="true"/>{c.w("details")}</button></>}/>
    <Pager c={c} p={d} set={setPage}/></>}</Loaded></section>
  <InFrontDialog open={open!==null} onClose={()=>setOpen(null)} title={c.w("details")} icon={Eye} size="wide" lang={c.lang} initialFocus="close">{open&&<CaseDetail key={open} c={c} id={open} notify={notify} readOnly={readOnly} after={reload}/>}</InFrontDialog></>;
}
/** One reported case with its history and signals, and the next step. */
function CaseDetail({c,id,notify,readOnly,after}:{c:Ctx;id:string;notify?:boolean;readOnly?:boolean;after:()=>void}){
 const {r,reload}=useData<Row>("sur/cases/"+id);const done=()=>{reload();after();};
 return <section><Loaded c={c} r={r} reload={reload}>{k=><>
  <h2>{s(k.episodeRef)} <Badge v={k.state}/></h2>
  <p>{c.w("condition")}: {s(k.conditionCode)} · {cellText(c.lang,k.classification)} · {L(c,"Onset","Début")}: {s(k.onsetDate)} · {L(c,"Reporting area","Zone de déclaration")}: {s(k.reportingArea)} · {c.w("revision")} {s(k.revision)}</p>
  {readOnly?null:notify?<NotifyForm c={c} k={k} after={done}/>:<ReviseForm c={c} k={k} after={done}/>}
  <h3>{c.w("history")}</h3>
  <Table c={c} rows={(k.history as Row[])??[]} cols={[["recordedAt","Recorded","Enregistré"],["revision","Revision","Révision"],["action","Action","Action"],["state","State","État"],["classification","Classification","Classification"],["reason","Reason","Motif"],["eventId","Event","Événement"],["fallbackRef","Fallback","Voie de secours"]]}/>
  <Table c={c} rows={(k.signals as Row[])??[]} cols={[["observedAt","Signal","Signal"],["signalType","Type","Type"],["sourceRef","Source","Source"],["status","Status","Statut"]]}/>
 </>}</Loaded></section>;
}
/** Classifies, corrects, retracts or reopens a reported case. The earlier version stays in the history. */
function ReviseForm({c,k,after}:{c:Ctx;k:Row;after:()=>void}){
 const {r}=useData<{items:Row[]}>("sur/conditions");
 const allowedClasses=r&&r.ok?list(r.data.items.find(x=>x.code===k.conditionCode&&x.status==="ACTIVE")?.classifications):[];
 const [f,setF]=useState<Record<string,string>>({action:"CLASSIFY",classification:""});const cmd=useCommand(c,after);
 const actions=k.state==="retracted"?[]:k.state==="under_review"?["CLASSIFY","RETRACT"]:["CLASSIFY","CORRECT","RETRACT","REOPEN"];
 if(!actions.length)return null;
 return <div><div className={styles.formGrid}>
  <Pick id="r-action" label="Action" value={f.action} set={v=>setF({...f,action:v})} options={actions}/>
  {f.action==="CLASSIFY"&&<Pick id="r-class" label="Classification" value={f.classification} set={v=>setF({...f,classification:v})} options={["",...allowedClasses]}/>}
  {f.action==="CORRECT"&&<>{([["onsetDate","Onset date","Date de début","date"],["residenceArea","Residence area","Zone de résidence","text"],["exposureArea","Exposure area","Zone d'exposition","text"]] as const)
   .map(([x,en,fr,t])=><Text key={x} id={"r-"+x} label={L(c,en,fr)} value={f[x]??""} set={v=>setF({...f,[x]:v})} type={t}/>)}</>}
  <Text id="r-evidence" label={L(c,"Evidence references, one per line","Références des preuves, une par ligne")} value={f.evidence??""} set={v=>setF({...f,evidence:v})} area/>
  <Text id="r-reason" label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
  <div className={styles.actions}><button type="button" className={f.action==="RETRACT"?"button-danger":"button-primary"} disabled={cmd.busy}
   onClick={()=>void cmd.run(`sur/cases/${k.id}/revision`,{expectedVersion:Number(k.version),action:f.action,classification:f.classification||null,onsetDate:f.onsetDate||null,
    residenceArea:f.residenceArea||null,exposureArea:f.exposureArea||null,evidence:lines(f.evidence??""),reason:f.reason})}><Check aria-hidden="true"/>{c.w(({CLASSIFY:"classify",CORRECT:"correct",RETRACT:"retract",REOPEN:"reopen"} as Record<string,string>)[f.action])}</button></div>{cmd.view}</div>;
}
// ---- SUR-F-P03
function NotifyForm({c,k,after}:{c:Ctx;k:Row;after:()=>void}){
 const [f,setF]=useState<Record<string,string>>({area:String(k.reportingArea??"")});const cmd=useCommand(c,after);
 const blocked=k.state==="under_review"||k.state==="retracted";
 return <div>{blocked&&<div className={`${styles.banner} ${styles.bannerWarn}`} role="status">{L(c,"Classify the case on the case list first.","Classez d'abord le cas dans la liste des cas.")}</div>}
  <div className={styles.formGrid}>
  <Text id="n-area" label={L(c,"Reporting area code","Code de la zone de déclaration")} value={f.area??""} set={v=>setF({...f,area:v})}/>
  <Text id="n-fallback" label={L(c,"Fallback reference (telephone or paper report), optional","Référence de secours (rapport par téléphone ou papier), facultatif")} value={f.fallback??""} set={v=>setF({...f,fallback:v})}/>
  <Text id="n-reason" label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
  <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy||blocked}
   onClick={()=>void cmd.run(`sur/cases/${k.id}/notification`,{expectedVersion:Number(k.version),reportingArea:f.area,fallbackRef:f.fallback||null,reason:f.reason})}><BellRing aria-hidden="true"/>{c.w("notify")}</button></div>{cmd.view}</div>;
}

// ---- SUR-F-P10
/** A period of one week (the end is exclusive): the service sets its due day from the hospital setting when none is typed. */
const oneWeek=(start?:string,end?:string)=>!!start&&!!end&&Date.parse(end)-Date.parse(start)===7*86400000;
/** The reports due for each period, and the form to add one to the list. */
function Reports({c,programme}:{c:Ctx;programme?:string}){
 const {r,reload}=useData<{items:Row[]}>("sur/reports"+(programme?"?programme="+programme:""));
 const [f,setF]=useState<Record<string,string>>({});const cmd=useCommand(c,reload);
 return <>
  <section className={styles.panel}><h2>{c.w("roster")}</h2><Loaded c={c} r={r} reload={reload}>{d=>d.items.length?<>{d.items.map(x=><RosterRow key={String(x.id)} c={c} x={x} after={reload}/>)}</>
   :<StateMessage kind="empty" message={c.w("empty")}/>}</Loaded></section>
  <section className={styles.panel}><h2>{c.w("newDraft")}</h2><div className={styles.formGrid}>
   {([["reportCode","Report code","Code du rapport","text"],["orgUnit","Reporting unit","Unité déclarante","text"],["start","Period start","Début de période","date"],["end","Period end (exclusive)","Fin de période (exclue)","date"],
     ["due","Due at (empty for a week: the hospital's report day)","Échéance (vide pour une semaine : le jour de rapport de l'hôpital)","datetime-local"],["conditions","Condition codes, one per line","Codes des affections, un par ligne","text"],["route","Reporting route id (optional)","Identifiant du circuit de rapport (facultatif)","text"]] as const)
    .map(([k,en,fr,t])=><Text key={k} id={"p-"+k} label={L(c,en,fr)} value={f[k]??""} set={v=>setF({...f,[k]:v})} type={t} area={k==="conditions"}/>)}
   <Text id="p-reason" label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy||!f.due&&!oneWeek(f.start,f.end)} onClick={()=>void cmd.run("sur/reports/roster",{reportCode:f.reportCode,orgUnit:f.orgUnit,periodStart:f.start,periodEnd:f.end,
    dueAt:f.due?new Date(facilityInputToIso(f.due)).toISOString():null,conditions:lines(f.conditions??""),routeId:f.route||null,reason:f.reason})}><Save aria-hidden="true"/>{c.w("save")}</button></div>{cmd.view}</section></>;
}
/** One due report with its revisions. "Nothing to report" is recorded on purpose and is not the same as an empty report. */
function RosterRow({c,x,after}:{c:Ctx;x:Row;after:()=>void}){
 const [zero,setZero]=useState(false),[reason,setReason]=useState("");const cmd=useCommand(c,after);
 const revs=(x.revisions as Row[])??[];const draft=revs.find(v=>v.status==="DRAFT");
 return <div className={styles.panel}>
  <h3>{s(x.reportCode)} · {s(x.orgUnit)} · {s(x.periodStart)} → {s(x.periodEnd)} <Badge v={x.reportState}/></h3>
  <p>{L(c,"Due","Échéance")}: {when(c.lang,x.dueAt)} · {s(x.conditions)}</p>
  {x.stale===true&&<div className={`${styles.banner} ${styles.bannerWarn}`} role="status">{c.w("stale")}</div>}
  <Table c={c} rows={revs} cols={[["revision","Revision","Révision"],["status","Status","Statut"],["completeness","Completeness","Complétude"],["total","Total","Total"],["zeroAttestation","Zero","Zéro"],["gaps","Gaps","Lacunes"],["cells","Counts","Comptes"],["approvalRef","Approval","Approbation"]]}
   action={v=>v.status==="DRAFT"?<SubmitDraft c={c} v={v} after={after}/>:null}/>
  {!draft&&<div><label className={styles.check}><input type="checkbox" checked={zero} onChange={e=>setZero(e.target.checked)}/>{c.w("zero")}</label>
   <Text id={"z-"+String(x.id)} label={c.w("reason")} value={reason} set={setReason}/>
   <div className={styles.actions}><button type="button" className="button-secondary" disabled={cmd.busy||reason.trim().length<5}
    onClick={()=>void cmd.run("sur/reports/drafts",{rosterId:x.id,zeroAttestation:zero?true:null,reason})}><FilePlus2 aria-hidden="true"/>{c.w("draft")}</button></div>{cmd.view}</div>}
 </div>;
}
function SubmitDraft({c,v,after}:{c:Ctx;v:Row;after:()=>void}){
 const [ref,setRef]=useState("");
 return <div><Text id={"a-"+String(v.id)} label={L(c,"Approval reference","Référence d'approbation")} value={ref} set={setRef}/>
  <Decide c={c} path={`sur/reports/${v.id}/decision`} version={v.version} after={after} buttons={[{label:c.w("submit"),body:{approve:true,approvalRef:ref}},{label:c.w("reject"),body:{approve:false},danger:true}]}/></div>;
}

const BODY:Record<SurSlug,(p:{c:Ctx})=>ReactNode>={signals:Signals,notification:({c})=><CaseList c={c} notify/>,"line-list":({c})=><CaseList c={c}/>,"zero-report":Reports};

const MAL_BODY:Record<MalSlug,(p:{c:Ctx})=>ReactNode>={...MAL_CARE,cases:({c})=><CaseList c={c} programme="MAL" readOnly/>,"case-review":({c})=><CaseList c={c} programme="MAL"/>,report:({c})=><Reports c={c} programme="MAL"/>};

/** Malaria pages are views over the surveillance kernel: the same cases and reports, filtered by the programme named on each approved condition. */
export function MalariaWorkspace({slug}:{slug:MalSlug}){
 return <Frame pages={MAL_PAGES} base="/workforce/programmes/malaria/" slug={slug} nav="malNav" Body={MAL_BODY[slug]}/>;
}
export function SurveillanceWorkspace({slug}:{slug:SurSlug}){
 return <Frame pages={SUR_PAGES} base="/workforce/programmes/surveillance/" slug={slug} nav="surNav" Body={BODY[slug]}/>;
}
/** Frame shared by the programme pages: title, introduction and tabs. */
export function Frame({pages,base,slug,nav,Body}:{pages:{slug:string;id:string;en:string;fr:string;introEn:string;introFr:string}[];base:string;slug:string;nav:string;Body:(p:{c:Ctx})=>ReactNode}){
 const [lang,setLang]=useShellLanguage();
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 const c:Ctx={lang,w:k=>word(lang,k)};
 const page=pages.find(p=>p.slug===slug)!;
 return <div className={styles.root} data-programme-page={page.id}>
  <header className={styles.header}><div className={styles.headerText}>
   <h1>{lang==="fr"?page.fr:page.en}</h1><p className={styles.intro}>{programmeDisplayText(lang==="fr"?page.introFr:page.introEn,lang)}</p></div>
   <PrintShownButton lang={lang} title={lang==="fr"?page.fr:page.en} scope="[data-programme-page]" hideEmpty/>
   <OutsideShell><div className={styles.langBox}><label htmlFor="s-lang">{c.w("language")}</label>
    <select id="s-lang" className={styles.input} value={lang} onChange={e=>setLang(e.target.value==="fr"?"fr":"en")}><option value="en">English</option><option value="fr">Français</option></select></div></OutsideShell></header>
  <nav aria-label={c.w(nav)}><ul className={styles.nav}>{pages.map(p=><li key={p.slug}><Link href={base+p.slug} aria-current={p.slug===slug?"page":undefined}><PageIcon slug={p.slug}/>{lang==="fr"?p.fr:p.en}</Link></li>)}</ul></nav>
  <section id="content" tabIndex={-1}><Body c={c}/></section>
 </div>;
}
