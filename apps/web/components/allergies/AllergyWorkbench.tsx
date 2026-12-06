"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {isRefusalCode} from "../../lib/app-shell/module-status.mjs";
import {RefusalState} from "../app-shell/RefusalState";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState,type ReactNode} from "react";
import Link from "next/link";
import {setAllergyContext,takeAllergyContext,type AllergyContext} from "./allergy-context";
import {uuid,reason as reasonPattern} from "../../lib/clinical-bff";
import {allergyCall} from "../../lib/allergies/client";
import {dict,errorText,label,type Lang,type Key} from "./allergy-i18n";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {Check,ClipboardCheck,FilePlus2,History,ListChecks,Minus,PenLine,Plus,RefreshCcw,X} from "lucide-react";

/**
 * M07-S01..S05 [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]. Talks only to /api/allergies/proxy (503 module_not_authorized / cell_not_integrated until enabled and integrated).
 * The assessment state is always shown explicitly and in words (NOT_ASSESSED, UNKNOWN, NO_KNOWN_ALLERGIES, HAS_ALLERGIES): not assessed is never rendered as none, and a long
 * substance or reaction text wraps and is never cut short (UI/UX rule R07). No clinical vocabulary, suggestion or default value lives in this file.
 */
export type AllergyScreen="M07-S01"|"M07-S02"|"M07-S03"|"M07-S04"|"M07-S05";
type Reaction={system:string;code:string;display?:string|null;severity?:string|null};
type Item={allergyId:string;version:number;type:string;category:string|null;criticality:string|null;verificationStatus:string;clinicalStatus:string|null;
 substance:{system:string|null;code:string|null;version:string|null;display:string|null;text:string|null};reactions:Reaction[];onsetOn:string|null;sourceType:string;sourceRef:string|null;
 reasonCode:string|null;recordedBy:string;recordedAt:string;listVersion:number;reconciliationId:string|null};
type Summary={patientId:string;assessmentState:string;listVersion:number;assessment:{basis:string;reasonCode:string|null;sourceType:string;sourceRef:string|null;recordedBy:string;recordedAt:string}|null;entries:Item[];openReconciliationId:string|null};
type Recon={reconciliationId:string;contextType:string;basisListVersion:number;declaredState:string;status:string;preparedBy:string;preparedAt:string;decidedBy:string|null;decisionReasonCode:string|null;lines:{lineNo:number;disposition:string;allergyId:string|null}[]};
type Draft={type:string;category:string;criticality:string;verification:string;clinical:string;system:string;code:string;codeVersion:string;display:string;text:string;onset:string;sourceType:string;sourceRef:string;reasonCode:string;reactions:{system:string;code:string;display:string;severity:string}[]};
const TYPES=["allergy","intolerance"],CATEGORIES=["food","medication","environment","biologic"],CRIT=["low","high","unable-to-assess"],VERIF=["unconfirmed","presumed","confirmed","refuted","entered-in-error"],CLIN=["active","inactive","resolved"];
const SEV=["mild","moderate","severe"],SRC=["PATIENT","CAREGIVER","CLINICIAN","EXTERNAL_RECORD","TRANSFER_DOCUMENT"],CTX=["ADMISSION","TRANSFER","DISCHARGE"],DECL=["UNKNOWN","NO_KNOWN_ALLERGIES","HAS_ALLERGIES"];
const DISP=["CONFIRM_CURRENT","RESOLVE","REFUTE","ENTER_IN_ERROR"];
const SCREENS:{id:AllergyScreen;key:Key}[]=[{id:"M07-S01",key:"s01"},{id:"M07-S02",key:"s02"},{id:"M07-S03",key:"s03"},{id:"M07-S04",key:"s04"},{id:"M07-S05",key:"s05"}];
const SCREEN_ICONS={"M07-S01":ListChecks,"M07-S02":FilePlus2,"M07-S03":ClipboardCheck,"M07-S04":History,"M07-S05":PenLine} as const;
const emptyDraft=():Draft=>({type:"allergy",category:"",criticality:"",verification:"unconfirmed",clinical:"active",system:"",code:"",codeVersion:"",display:"",text:"",onset:"",sourceType:"PATIENT",sourceRef:"",reasonCode:"",reactions:[]});

/** Closed entry body for the BFF; null when the draft is not valid. Mirrors the server contract, which stays authoritative. */
function entryBody(d:Draft,mode:"new"|"correct"):Record<string,unknown>|null{
 const coded=d.system.trim()!==""||d.code.trim()!=="";
 if(coded&&(!d.system.trim()||!d.code.trim()||d.text.trim()))return null;
 if(!coded&&!d.text.trim())return null;
 const substance:Record<string,string>=coded?{system:d.system.trim(),code:d.code.trim()}:{text:d.text.trim()};
 if(coded&&d.codeVersion.trim())substance.version=d.codeVersion.trim();
 if(coded&&d.display.trim())substance.display=d.display.trim();
 if(d.reactions.some(r=>!r.system.trim()||!r.code.trim()))return null;
 if(d.reasonCode.trim()&&!reasonPattern.test(d.reasonCode.trim()))return null;
 if(mode==="correct"&&!reasonPattern.test(d.reasonCode.trim()))return null;
 const body:Record<string,unknown>={type:d.type,verificationStatus:d.verification,substance,sourceType:d.sourceType};
 if(d.category)body.category=d.category;
 if(d.criticality)body.criticality=d.criticality;
 if(mode==="correct")body.clinicalStatus=d.verification==="entered-in-error"?null:d.clinical;else body.clinicalStatus="active";
 if(d.onset)body.onsetOn=d.onset;
 if(d.sourceRef.trim())body.sourceRef=d.sourceRef.trim();
 if(d.reasonCode.trim())body.reasonCode=d.reasonCode.trim();
 if(d.reactions.length)body.reactions=d.reactions.map(r=>({system:r.system.trim(),code:r.code.trim(),...(r.display.trim()?{display:r.display.trim()}:{}),...(r.severity?{severity:r.severity}:{})}));
 return body;
}

function Field({id,label:text,value,onChange,hint}:{id:string;label:string;value:string;onChange:(v:string)=>void;hint?:string}){
 return <label className={styles.field} htmlFor={id}>{text}<input id={id} value={value} spellCheck={false} autoComplete="off" aria-describedby={hint?id+"-hint":undefined} onChange={e=>onChange(e.target.value)}/>{hint&&<span id={id+"-hint"} className={styles.muted}>{hint}</span>}</label>;
}
function Select({id,label:text,value,onChange,options,render,allowEmpty,emptyLabel,disabled}:{id:string;label:string;value:string;onChange:(v:string)=>void;options:string[];render:(v:string)=>string;allowEmpty?:boolean;emptyLabel?:string;disabled?:boolean}){
 return <label className={styles.field} htmlFor={id}>{text}<select id={id} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>{allowEmpty&&<option value="">{emptyLabel}</option>}{options.map(o=><option key={o} value={o}>{render(o)}</option>)}</select></label>;
}

function EntryFields({prefix,d,set,lang,t,mode}:{prefix:string;d:Draft;set:(next:Draft)=>void;lang:Lang;t:(k:Key)=>string;mode:"new"|"correct"}){
 const up=<K extends keyof Draft>(k:K)=>(v:Draft[K])=>set({...d,[k]:v});
 const errorEntry=d.verification==="entered-in-error";
 return <>
  <div className={styles.grid}>
   <Select id={prefix+"-type"} label={t("type")} value={d.type} onChange={up("type")} options={TYPES} render={v=>stateLabel(v,lang)}/>
   <Select id={prefix+"-cat"} label={t("category")} value={d.category} onChange={up("category")} options={CATEGORIES} render={v=>stateLabel(v,lang)} allowEmpty emptyLabel={t("none")}/>
   <Select id={prefix+"-crit"} label={t("criticality")} value={d.criticality} onChange={up("criticality")} options={CRIT} render={v=>stateLabel(v,lang)} allowEmpty emptyLabel={t("none")}/>
   <Select id={prefix+"-ver"} label={t("verification")} value={d.verification} onChange={up("verification")} options={mode==="new"?["unconfirmed","presumed","confirmed"]:VERIF} render={v=>stateLabel(v,lang)}/>
   {mode==="correct"&&<Select id={prefix+"-clin"} label={t("clinical")} value={errorEntry?"":d.clinical} onChange={up("clinical")} options={CLIN} render={v=>stateLabel(v,lang)} disabled={errorEntry} allowEmpty emptyLabel={t("none")}/>}
   <Field id={prefix+"-sys"} label={t("system")} value={d.system} onChange={up("system")}/>
   <Field id={prefix+"-code"} label={t("code")} value={d.code} onChange={up("code")}/>
   <Field id={prefix+"-cver"} label={t("codeVersion")} value={d.codeVersion} onChange={up("codeVersion")}/>
   <Field id={prefix+"-disp"} label={t("display")} value={d.display} onChange={up("display")}/>
   <Field id={prefix+"-text"} label={t("uncoded")} value={d.text} onChange={up("text")}/>
   <Field id={prefix+"-onset"} label={t("onset")} value={d.onset} onChange={up("onset")} hint="YYYY-MM-DD"/>
   <Select id={prefix+"-src"} label={t("sourceType")} value={d.sourceType} onChange={up("sourceType")} options={SRC} render={v=>label(lang,"src",v)}/>
   <Field id={prefix+"-sref"} label={t("sourceRef")} value={d.sourceRef} onChange={up("sourceRef")}/>
   <Field id={prefix+"-reason"} label={t("reasonCode")} value={d.reasonCode} onChange={up("reasonCode")}/>
  </div>
  <fieldset className={styles.details}><legend>{t("reactionsHeading")}</legend>
   {d.reactions.map((r,i)=><div key={i} className={styles.grid}>
    <Field id={prefix+"-rs"+i} label={t("reactionSystem")} value={r.system} onChange={v=>set({...d,reactions:d.reactions.map((x,j)=>j===i?{...x,system:v}:x)})}/>
    <Field id={prefix+"-rc"+i} label={t("reactionCode")} value={r.code} onChange={v=>set({...d,reactions:d.reactions.map((x,j)=>j===i?{...x,code:v}:x)})}/>
    <Field id={prefix+"-rd"+i} label={t("reactionDisplay")} value={r.display} onChange={v=>set({...d,reactions:d.reactions.map((x,j)=>j===i?{...x,display:v}:x)})}/>
    <Select id={prefix+"-rv"+i} label={t("severity")} value={r.severity} onChange={v=>set({...d,reactions:d.reactions.map((x,j)=>j===i?{...x,severity:v}:x)})} options={SEV} render={v=>stateLabel(v,lang)} allowEmpty emptyLabel={t("none")}/>
   </div>)}
   <div className={styles.actions}>
    <button type="button" disabled={d.reactions.length>=20} onClick={()=>set({...d,reactions:[...d.reactions,{system:"",code:"",display:"",severity:""}]})} className="button"><Plus className="icon-md" aria-hidden="true"/>{t("addReaction")}</button>
    <button type="button" disabled={!d.reactions.length} onClick={()=>set({...d,reactions:d.reactions.slice(0,-1)})} className="button"><Minus className="icon-md" aria-hidden="true"/>{t("removeReaction")}</button>
   </div>
  </fieldset>
 </>;
}

function EntryTable({items,lang,t,detail}:{items:Item[];lang:Lang;t:(k:Key)=>string;detail:(id:string,label:string,children:ReactNode)=>ReactNode}){
 return <div className={styles.tableWrap}><table className={styles.table}>
  <caption className={styles.muted}>{t("entries")}</caption>
  <thead><tr><th scope="col">{t("colSubstance")}</th><th scope="col">{t("colType")}</th><th scope="col">{t("colReactions")}</th><th scope="col">{t("colCriticality")}</th><th scope="col">{t("colClinical")}</th>
   <th scope="col">{t("colVerification")}</th><th scope="col">{t("colSource")}</th><th scope="col">{t("colRecorded")}</th><th scope="col">{t("colVersion")}</th></tr></thead>
  <tbody>{items.map(i=><tr key={i.allergyId}>
   <td>{i.substance.system?<>{i.substance.system} | {i.substance.code}{i.substance.version?" | "+i.substance.version:""}{i.substance.display?<><br/>{i.substance.display}</>:null}</>:i.substance.text}</td>
   <td>{stateLabel(i.type,lang)}{i.category?" / "+stateLabel(i.category,lang):""}</td>
   <td>{i.reactions.length?<ul>{i.reactions.map((r,k)=><li key={k}>{r.system} | {r.code}{r.display?" - "+r.display:""}{r.severity?" ("+stateLabel(r.severity,lang)+")":""}</li>)}</ul>:"-"}</td>
   <td>{i.criticality?stateLabel(i.criticality,lang):"-"}</td><td>{i.clinicalStatus?stateLabel(i.clinicalStatus,lang):"-"}</td><td>{stateLabel(i.verificationStatus,lang)}</td>
   <td>{label(lang,"src",i.sourceType)}{i.sourceRef?" "+i.sourceRef:""}</td>
   <td>{i.recordedBy}<br/>{showTime(i.recordedAt)}</td>
   <td>{detail(i.allergyId,t("colDetail")+" "+i.allergyId,<>v{i.version}</>)}</td></tr>)}</tbody>
 </table></div>;
}

export function AllergyWorkbench({screen}:{screen:AllergyScreen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=useCallback((k:Key)=>dict[lang][k],[lang]);
 const [patient,setPatient]=useState(""),[allergy,setAllergy]=useState("");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[state,setState]=useState<"idle"|"ready"|"signin"|"forbidden"|"refused"|"error">("idle"),[refusal,setRefusal]=useState("");
 const [summary,setSummary]=useState<Summary|null>(null),[versions,setVersions]=useState<Item[]>([]),[recons,setRecons]=useState<Recon[]>([]),[reconsFailure,setReconsFailure]=useState<ReadFailure|null>(null);
 const [draft,setDraft]=useState<Draft>(emptyDraft());
 const [assess,setAssess]=useState({kind:"NO_KNOWN_ALLERGIES",reasonCode:"",sourceType:"PATIENT",sourceRef:""});
 const [recon,setRecon]=useState({contextType:"ADMISSION",contextRef:"",declared:"HAS_ALLERGIES",reasonCode:"",sourceType:"EXTERNAL_RECORD",sourceRef:""});
 const [dispositions,setDispositions]=useState<Record<string,{disposition:string;reasonCode:string}>>({}),[incoming,setIncoming]=useState<Draft[]>([]);
 const [decisionReason,setDecisionReason]=useState("");
 useEffect(()=>{
  // Context arrives in memory from the previous M07 screen only; identifiers never travel in the URL.
  const c=takeAllergyContext(),p=c?.patient??"",a=c?.allergy??"";
  if(uuid.test(p))setPatient(p.toLowerCase());if(uuid.test(a))setAllergy(a.toLowerCase());
 },[]);
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 const changeLang=(v:string)=>{const next:Lang=v==="fr"?"fr":"en";setLang(next);};
 const fail=useCallback((status:number,error:string)=>{
  setState(status===401?"signin":status===403&&error==="permission_denied"?"forbidden":isRefusalCode(error)?"refused":"error");setRefusal(error);
  setNotice(error==="offline"?t("offline"):t("denied")+(errorText(lang,error)===error.replaceAll("_"," ")?serverMessage(error,lang):errorText(lang,error)));
 },[lang,t]);
 const patientOk=uuid.test(patient),allergyOk=uuid.test(allergy);
 const loadSummary=useCallback(async()=>{
  if(!uuid.test(patient)){setNotice(t("invalid"));return;}
  const r=await allergyCall<Summary>("GET","summary/"+patient.toLowerCase());
  if(!r.ok){setSummary(null);fail(r.status,r.error);return;}
  setSummary(r.data);setState("ready");setNotice("");
  setDispositions(Object.fromEntries(r.data.entries.filter(e=>e.clinicalStatus==="active"&&e.verificationStatus!=="refuted").map(e=>[e.allergyId,{disposition:"CONFIRM_CURRENT",reasonCode:""}])));
 },[patient,t,fail]);
 const loadRecons=useCallback(async()=>{
  if(!uuid.test(patient))return;
  const r=await allergyCall<{reconciliations:Recon[]}>("GET","reconciliations/"+patient.toLowerCase());
  if(r.ok){setRecons(r.data.reconciliations);setReconsFailure(null);}else{setRecons([]);setReconsFailure({status:r.status,code:r.error});fail(r.status,r.error);}
 },[patient,fail]);
 const loadHistory=useCallback(async()=>{
  if(!uuid.test(allergy)){setNotice(t("invalid"));return;}
  const r=await allergyCall<{versions:Item[];patientId:string}>("GET","history/"+allergy.toLowerCase());
  if(!r.ok){setVersions([]);fail(r.status,r.error);return;}
  setVersions(r.data.versions);setState("ready");setNotice("");
  const cur=r.data.versions[r.data.versions.length-1];
  if(screen==="M07-S05"&&cur)setDraft({type:cur.type,category:cur.category??"",criticality:cur.criticality??"",verification:cur.verificationStatus,clinical:cur.clinicalStatus??"active",system:cur.substance.system??"",code:cur.substance.code??"",
   codeVersion:cur.substance.version??"",display:cur.substance.display??"",text:cur.substance.text??"",onset:cur.onsetOn??"",sourceType:cur.sourceType,sourceRef:cur.sourceRef??"",reasonCode:"",
   reactions:cur.reactions.map(x=>({system:x.system,code:x.code,display:x.display??"",severity:x.severity??""}))});
 },[allergy,t,fail,screen]);
 const run=async(fn:()=>Promise<void>)=>{if(busy)return;setBusy(true);setNotice("");try{await fn();}finally{setBusy(false);}};
 const postThen=async(route:string,body:unknown,after:()=>Promise<void>,ifMatch?:number)=>{
  const r=await allergyCall<Record<string,unknown>>("POST",route,{body,ifMatch});
  if(!r.ok){fail(r.status,r.error);return;}
  setNotice(t("ok"));await after();
 };
 // Same-app navigation that hands the patient or allergy to the next screen in memory (no URL query, no browser storage).
 const go=(s:AllergyScreen,ctx:AllergyContext,children:ReactNode,extra?:{key?:string;label?:string;current?:boolean})=>
  <Link key={extra?.key} className={extra?.key?"button":undefined} href={screenPath(s)} aria-label={extra?.label} aria-current={extra?.current?"page":undefined} onClick={()=>setAllergyContext(ctx)}>{children}</Link>;
 const live=summary?.entries.filter(e=>e.clinicalStatus==="active"&&e.verificationStatus!=="refuted")??[];
 const st=summary?.assessmentState??"NOT_ASSESSED";
 const titleKey=SCREENS.find(s=>s.id===screen)!.key;
 const current=versions[versions.length-1];

 const stateBanner=summary&&<section className={styles.panel} aria-labelledby="al-state"><h2 id="al-state">{t("stateHeading")}</h2>
  <p role="status" data-assessment-state={st} className={styles.warning}><strong>{dict[lang][("state_"+st) as Key]}</strong><br/>{dict[lang][("stateText_"+st) as Key]}</p>
  <div className={styles.details}><dl>
   <div><dt>{t("listVersion")}</dt><dd>{summary.listVersion}</dd></div>
   {summary.assessment&&<><div><dt>{t("basis")}</dt><dd>{label(lang,"basis",summary.assessment.basis)}{summary.assessment.reasonCode?" - "+summary.assessment.reasonCode:""}</dd></div>
    <div><dt>{t("reviewSource")}</dt><dd>{label(lang,"src",summary.assessment.sourceType)}{summary.assessment.sourceRef?" "+summary.assessment.sourceRef:""}</dd></div>
    <div><dt>{t("assessedBy")}</dt><dd>{summary.assessment.recordedBy}</dd></div><div><dt>{t("assessedAt")}</dt><dd>{showTime(summary.assessment.recordedAt)}</dd></div></>}
  </dl></div></section>;

 return <main className={styles.root} lang={lang} data-real-screen-id={screen}>
  <div className={styles.head}><div><h1>{t(titleKey)}</h1></div>
   <OutsideShell><label className={styles.lang}>{t("language")}<select value={lang} onChange={e=>changeLang(e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <nav className={styles.nav} aria-label={t("navLabel")}>{SCREENS.map(s=>{const ScreenIcon=SCREEN_ICONS[s.id];return go(s.id,{...(patientOk?{patient}:{}),...(allergyOk?{allergy}:{})},<><ScreenIcon className="icon-md" aria-hidden="true"/>{t(s.key)}</>,{key:s.id,current:s.id===screen});})}</nav>
  <p className={styles.warning} role="note">{t("banner")}</p>
  <div aria-live="polite" aria-atomic="true">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}{state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}{state==="refused"&&<div role="alert"><RefusalState code={refusal}/></div>}

  {(screen==="M07-S01"||screen==="M07-S02"||screen==="M07-S03")&&<div className={styles.panel}><div className={styles.grid}>
   <Field id="al-patient" label={t("patient")} value={patient} onChange={setPatient}/></div>
   <div className={styles.actions}><button type="button" disabled={busy||!patientOk} onClick={()=>void run(async()=>{await loadSummary();if(screen==="M07-S03")await loadRecons();})} className="button"><RefreshCcw className="icon-md" aria-hidden="true"/>{busy?t("loading"):t("load")}</button></div></div>}

  {screen==="M07-S01"&&<>{stateBanner}
   {summary&&<section className={styles.panel} aria-labelledby="al-entries"><h2 id="al-entries">{t("entries")}</h2>
    {summary.entries.length?<EntryTable items={summary.entries} lang={lang} t={t} detail={(id,l,c)=>go("M07-S04",{allergy:id},c,{label:l})}/>:<p role="status" className={styles.muted}>{t("noEntries")}</p>}
    <div className={styles.actions}>{go("M07-S03",{patient},<button type="button" className="button"><ClipboardCheck className="icon-md" aria-hidden="true"/>{t("startReconciliation")}</button>)}{go("M07-S02",{patient},<button type="button" className="button"><FilePlus2 className="icon-md" aria-hidden="true"/>{t("recordAllergy")}</button>)}</div></section>}
   {summary&&<section className={styles.panel} aria-labelledby="al-assess"><h2 id="al-assess">{t("assessHeading")}</h2>
    {live.length>0&&<p className={styles.warning} role="note">{t("assessBlocked")}</p>}
    <div className={styles.grid}>
     <Select id="al-kind" label={t("assessKind")} value={assess.kind} onChange={v=>setAssess({...assess,kind:v})} options={["NO_KNOWN_ALLERGIES","UNKNOWN"]} render={v=>dict[lang][("kind_"+v) as Key]}/>
     <Field id="al-areason" label={t("declaredReason")} value={assess.reasonCode} onChange={v=>setAssess({...assess,reasonCode:v})}/>
     <Select id="al-asrc" label={t("sourceType")} value={assess.sourceType} onChange={v=>setAssess({...assess,sourceType:v})} options={SRC} render={v=>label(lang,"src",v)}/>
     <Field id="al-asref" label={t("sourceRef")} value={assess.sourceRef} onChange={v=>setAssess({...assess,sourceRef:v})}/></div>
    <div className={styles.actions}><button type="button" disabled={busy||live.length>0||(assess.kind==="UNKNOWN"&&!reasonPattern.test(assess.reasonCode))||(assess.reasonCode!==""&&!reasonPattern.test(assess.reasonCode))} onClick={()=>void run(()=>postThen("assess/"+patient.toLowerCase(),
     {commandId:crypto.randomUUID(),kind:assess.kind,sourceType:assess.sourceType,...(assess.reasonCode?{reasonCode:assess.reasonCode}:{}),...(assess.sourceRef.trim()?{sourceRef:assess.sourceRef.trim()}:{})},loadSummary))} className="button"><Check className="icon-md" aria-hidden="true"/>{t("recordAssessment")}</button></div></section>}
  </>}

  {screen==="M07-S02"&&<section className={styles.panel} aria-labelledby="al-new"><h2 id="al-new">{t("recordAllergy")}</h2>
   <EntryFields prefix="al-n" d={draft} set={setDraft} lang={lang} t={t} mode="new"/>
   <div className={styles.actions}><button type="button" disabled={busy||!patientOk} onClick={()=>{
    const body=entryBody({...draft,clinical:"active"},"new");
    if(!body||!patientOk){setNotice(t("invalid"));return;}
    void run(()=>postThen("record/"+patient.toLowerCase(),{commandId:crypto.randomUUID(),...body},async()=>{setDraft(emptyDraft());await loadSummary();}));
   }} className="button"><FilePlus2 className="icon-md" aria-hidden="true"/>{t("recordAllergy")}</button></div></section>}

  {screen==="M07-S03"&&<>{stateBanner}
   {summary&&<section className={styles.panel} aria-labelledby="al-rec"><h2 id="al-rec">{t("s03")}</h2>
    <p className={styles.warning} role="note">{t("makerChecker")}</p>
    <div className={styles.grid}>
     <Select id="al-ctx" label={t("contextType")} value={recon.contextType} onChange={v=>setRecon({...recon,contextType:v})} options={CTX} render={v=>label(lang,"ctx",v)}/>
     <Field id="al-cref" label={t("contextRef")} value={recon.contextRef} onChange={v=>setRecon({...recon,contextRef:v})}/>
     <Select id="al-decl" label={t("declared")} value={recon.declared} onChange={v=>setRecon({...recon,declared:v})} options={DECL} render={v=>dict[lang][("state_"+v) as Key]}/>
     <Field id="al-dreason" label={t("declaredReason")} value={recon.reasonCode} onChange={v=>setRecon({...recon,reasonCode:v})}/>
     <Select id="al-rsrc" label={t("sourceType")} value={recon.sourceType} onChange={v=>setRecon({...recon,sourceType:v})} options={SRC} render={v=>label(lang,"src",v)}/>
     <Field id="al-rsref" label={t("sourceRef")} value={recon.sourceRef} onChange={v=>setRecon({...recon,sourceRef:v})}/></div>
    <h3>{t("lines")}</h3>
    {live.length===0?<p className={styles.muted}>{t("noEntries")}</p>:<div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th scope="col">{t("colSubstance")}</th><th scope="col">{t("colVerification")}</th><th scope="col">{t("disposition")}</th><th scope="col">{t("reasonCode")}</th></tr></thead>
     <tbody>{live.map(e=>{const d=dispositions[e.allergyId]??{disposition:"CONFIRM_CURRENT",reasonCode:""};return <tr key={e.allergyId}>
      <td>{e.substance.system?e.substance.system+" | "+e.substance.code+(e.substance.display?" - "+e.substance.display:""):e.substance.text}</td><td>{stateLabel(e.verificationStatus,lang)}</td>
      <td><Select id={"al-d-"+e.allergyId} label={t("disposition")} value={d.disposition} onChange={v=>setDispositions({...dispositions,[e.allergyId]:{...d,disposition:v}})} options={DISP} render={v=>label(lang,"disp",v)}/></td>
      <td><Field id={"al-dr-"+e.allergyId} label={t("reasonCode")} value={d.reasonCode} onChange={v=>setDispositions({...dispositions,[e.allergyId]:{...d,reasonCode:v}})}/></td></tr>;})}</tbody></table></div>}
    <h3>{t("incoming")}</h3>
    {incoming.map((d,i)=><fieldset key={i} className={styles.details}><legend>{t("incoming")} {i+1}</legend><EntryFields prefix={"al-in"+i} d={d} set={n=>setIncoming(incoming.map((x,j)=>j===i?n:x))} lang={lang} t={t} mode="new"/></fieldset>)}
    <div className={styles.actions}><button type="button" onClick={()=>setIncoming([...incoming,emptyDraft()])} className="button"><Plus className="icon-md" aria-hidden="true"/>{t("addIncoming")}</button><button type="button" disabled={!incoming.length} onClick={()=>setIncoming(incoming.slice(0,-1))} className="button"><Minus className="icon-md" aria-hidden="true"/>{t("removeIncoming")}</button></div>
    <div className={styles.actions}><button type="button" disabled={busy||!patientOk} onClick={()=>{
     const lines:Record<string,unknown>[]=[];
     for(const e of live){const d=dispositions[e.allergyId]??{disposition:"CONFIRM_CURRENT",reasonCode:""};
      if(["REFUTE","ENTER_IN_ERROR"].includes(d.disposition)&&!reasonPattern.test(d.reasonCode)){setNotice(t("invalid"));return;}
      if(d.reasonCode&&!reasonPattern.test(d.reasonCode)){setNotice(t("invalid"));return;}
      lines.push({disposition:d.disposition,allergyId:e.allergyId,observedVersion:e.version,...(d.reasonCode?{reasonCode:d.reasonCode}:{})});}
     for(const d of incoming){const b=entryBody({...d,clinical:"active"},"new");if(!b){setNotice(t("invalid"));return;}lines.push({disposition:"ADD_INCOMING",incoming:b});}
     if(recon.contextRef&&!uuid.test(recon.contextRef)||(recon.declared==="UNKNOWN"&&!reasonPattern.test(recon.reasonCode))||(recon.reasonCode&&!reasonPattern.test(recon.reasonCode))){setNotice(t("invalid"));return;}
     void run(()=>postThen("prepare/"+patient.toLowerCase(),{commandId:crypto.randomUUID(),contextType:recon.contextType,declaredState:recon.declared,sourceType:recon.sourceType,
      ...(recon.contextRef?{contextRef:recon.contextRef.toLowerCase()}:{}),...(recon.reasonCode?{reasonCode:recon.reasonCode}:{}),...(recon.sourceRef.trim()?{sourceRef:recon.sourceRef.trim()}:{}),lines},async()=>{setIncoming([]);await loadSummary();await loadRecons();}));
    }} className="button"><ClipboardCheck className="icon-md" aria-hidden="true"/>{t("prepare")}</button></div></section>}
   {summary&&<section className={styles.panel} aria-labelledby="al-recs"><h2 id="al-recs">{t("reconciliationsHeading")}</h2>
    <Field id="al-dec-reason" label={t("reasonCode")} value={decisionReason} onChange={setDecisionReason}/>
    {reconsFailure?<UnreadList failure={reconsFailure}/>:recons.length===0?<p className={styles.muted} role="status">{t("noReconciliations")}</p>:<div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th scope="col">{t("contextType")}</th><th scope="col">{t("status")}</th><th scope="col">{t("basisVersion")}</th><th scope="col">{t("declared")}</th><th scope="col">{t("preparedBy")}</th><th scope="col">{t("decidedBy")}</th><th scope="col">{t("confirm")}</th></tr></thead>
     <tbody>{recons.map(r=><tr key={r.reconciliationId}><td>{label(lang,"ctx",r.contextType)}</td><td>{label(lang,"rs",r.status)}</td><td>{r.basisListVersion}</td><td>{dict[lang][("state_"+r.declaredState) as Key]}</td><td>{r.preparedBy}</td><td>{r.decidedBy??"-"}</td>
      <td>{r.status==="SUBMITTED"&&<div className={styles.actions}>
       {(["CONFIRM","REJECT","CANCEL"] as const).map(dc=><button key={dc} type="button" disabled={busy||(dc==="REJECT"&&!reasonPattern.test(decisionReason))}
        onClick={()=>void run(()=>postThen("decide/"+r.reconciliationId,{commandId:crypto.randomUUID(),decision:dc,...(decisionReason?{reasonCode:decisionReason}:{})},async()=>{await loadSummary();await loadRecons();}))} className="button">
        {dc==="CONFIRM"?<Check className="icon-md" aria-hidden="true"/>:<X className="icon-md" aria-hidden="true"/>}{dc==="CONFIRM"?t("confirm"):dc==="REJECT"?t("reject"):t("cancel")}</button>)}</div>}</td></tr>)}</tbody></table></div>}
   </section>}
  </>}

  {(screen==="M07-S04"||screen==="M07-S05")&&<div className={styles.panel}><div className={styles.grid}><Field id="al-allergy" label={t("allergy")} value={allergy} onChange={setAllergy}/></div>
   <div className={styles.actions}><button type="button" disabled={busy||!allergyOk} onClick={()=>void run(loadHistory)} className="button"><RefreshCcw className="icon-md" aria-hidden="true"/>{busy?t("loading"):t("load")}</button></div></div>}

  {screen==="M07-S04"&&versions.length>0&&<section className={styles.panel} aria-labelledby="al-hist"><h2 id="al-hist">{t("historyHeading")}</h2>
   <EntryTable items={versions} lang={lang} t={t} detail={(_id,l,c)=><a href="#al-hist" aria-label={l}>{c}</a>}/>
   <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t("colVersion")}</th><th scope="col">{t("reason")}</th><th scope="col">{t("assessedBy")}</th><th scope="col">{t("assessedAt")}</th></tr></thead>
    <tbody>{versions.map(v=><tr key={v.version}><td>{v.version}</td><td>{v.reasonCode??"-"}</td><td>{v.recordedBy}</td><td>{showTime(v.recordedAt)}</td></tr>)}</tbody></table></div>
   {current&&current.verificationStatus!=="entered-in-error"&&<div className={styles.actions}>{go("M07-S05",{allergy},<button type="button" className="button"><PenLine className="icon-md" aria-hidden="true"/>{t("requestCorrection")}</button>)}</div>}</section>}

  {screen==="M07-S05"&&current&&<section className={styles.panel} aria-labelledby="al-fix"><h2 id="al-fix">{t("s05")}</h2>
   <p className={styles.warning} role="note">{t("correctionNote")}</p>
   <p>{t("currentVersion")}: <strong>{current.version}</strong> · {stateLabel(current.verificationStatus,lang)} · {current.clinicalStatus?stateLabel(current.clinicalStatus,lang):"-"}</p>
   {current.verificationStatus==="entered-in-error"?<p role="alert">{errorText(lang,"entry_closed")}</p>:<>
    {draft.verification==="entered-in-error"&&<p className={styles.muted} role="note">{t("errorNoClinical")}</p>}
    <EntryFields prefix="al-c" d={draft} set={setDraft} lang={lang} t={t} mode="correct"/>
    <div className={styles.actions}><button type="button" disabled={busy||!allergyOk} onClick={()=>{
     const body=entryBody(draft,"correct");
     if(!body){setNotice(t("invalid"));return;}
     void run(()=>postThen("correct/"+allergy.toLowerCase(),{commandId:crypto.randomUUID(),...body},loadHistory,current.version));
    }} className="button"><Check className="icon-md" aria-hidden="true"/>{t("submitCorrection")}</button></div></>}</section>}
  <p className={styles.footer}>{t("footer")}</p>
 </main>;
}
