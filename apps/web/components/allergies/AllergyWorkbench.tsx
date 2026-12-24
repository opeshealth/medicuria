"use client";
/** Allergy screens of the clinical area (/workforce/clinical/M07-S01 to M07-S05): record, details, reconciliation and correction of a patient's
 * allergies. Calls the allergy service through /api/allergies/proxy (lib/allergies/client). "Not assessed" is never shown as "no allergy". */
import {useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {DateInput} from "../ui/DateInput";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {isRefusalCode} from "../../lib/app-shell/module-status.mjs";
import {RefusalState} from "../app-shell/RefusalState";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import Link from "next/link";
import {setAllergyContext,takeAllergyContext,type AllergyContext} from "./allergy-context";
import {uuid,reason as reasonPattern} from "../../lib/clinical-bff";
import {allergyCall} from "../../lib/allergies/client";
import {createCommandIntents} from "../../lib/allergies/command-intent";
import {SubstancePicker} from "./SubstancePicker";
import {MoreDetails} from "../lab/MoreDetails";
import {dict,errorText,label,type Lang,type Key} from "./allergy-i18n";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {Field as KitField,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {EncounterPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {PatientContextBar,takeHandedPatient} from "../encounters/PatientContext";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import actions from "../shared-pickers/actions.module.css";
import {Check,ClipboardCheck,FilePlus2,History,ListChecks,Minus,PenLine,Plus,RefreshCcw,TriangleAlert,X} from "lucide-react";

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
export type Draft={type:string;category:string;criticality:string;verification:string;clinical:string;system:string;code:string;codeVersion:string;display:string;text:string;onset:string;sourceType:string;sourceRef:string;reasonCode:string;reactions:{system:string;code:string;display:string;severity:string}[]};
const TYPES=["allergy","intolerance"],CATEGORIES=["food","medication","environment","biologic"],CRIT=["low","high","unable-to-assess"],VERIF=["unconfirmed","presumed","confirmed","refuted","entered-in-error"],CLIN=["active","inactive","resolved"];
const SEV=["mild","moderate","severe"],SRC=["PATIENT","CAREGIVER","CLINICIAN","EXTERNAL_RECORD","TRANSFER_DOCUMENT"],CTX=["ADMISSION","TRANSFER","DISCHARGE"],DECL=["UNKNOWN","NO_KNOWN_ALLERGIES","HAS_ALLERGIES"];
const DISP=["CONFIRM_CURRENT","RESOLVE","REFUTE","ENTER_IN_ERROR"];
const SCREENS:{id:AllergyScreen;key:Key}[]=[{id:"M07-S01",key:"s01"},{id:"M07-S02",key:"s02"},{id:"M07-S03",key:"s03"},{id:"M07-S04",key:"s04"},{id:"M07-S05",key:"s05"}];
const SCREEN_ICONS={"M07-S01":ListChecks,"M07-S02":FilePlus2,"M07-S03":ClipboardCheck,"M07-S04":History,"M07-S05":PenLine} as const;
export const emptyDraft=():Draft=>({type:"allergy",category:"",criticality:"",verification:"unconfirmed",clinical:"active",system:"",code:"",codeVersion:"",display:"",text:"",onset:"",sourceType:"PATIENT",sourceRef:"",reasonCode:"",reactions:[]});

/** Closed entry body for the BFF; null when the draft is not valid. Mirrors the server contract, which stays authoritative. */
export function entryBody(d:Draft,mode:"new"|"correct"):Record<string,unknown>|null{
 const coded=d.system.trim()!==""||d.code.trim()!=="";
 if(coded&&(!d.system.trim()||!d.code.trim()))return null;
 if(!coded&&!d.text.trim())return null;
 const substance:Record<string,string>=coded?{system:d.system.trim(),code:d.code.trim(),...(d.text.trim()?{text:d.text.trim()}:{})}:{text:d.text.trim()};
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

function Field({id,label:text,value,onChange,hint,lang,required,type,max}:{id:string;label:string;value:string;onChange:(v:string)=>void;hint?:string;lang:Lang;required?:boolean;type?:string;max?:number}){
 return <KitField label={text} lang={lang} required={required} hint={hint}><DateInput id={id} type={type} maxLength={max} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></KitField>;
}
function Select({id,label:text,value,onChange,options,render,allowEmpty,emptyLabel,disabled,lang,required}:{id:string;label:string;value:string;onChange:(v:string)=>void;options:string[];render:(v:string)=>string;allowEmpty?:boolean;emptyLabel?:string;disabled?:boolean;lang:Lang;required?:boolean}){
 return <KitField label={text} lang={lang} required={required}><select id={id} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>{allowEmpty&&<option value="">{emptyLabel}</option>}{options.map(o=><option key={o} value={o}>{render(o)}</option>)}</select></KitField>;
}
const substanceName=(i:Item)=>i.substance.display??i.substance.text??(i.substance.system+" | "+i.substance.code);

/** `short`: the form over the consultation asks the substance and the risk; the same other fields wait under More details, with their usual answers. */
export function EntryFields({prefix,d,set,lang,t,mode,short=false}:{prefix:string;d:Draft;set:(next:Draft)=>void;lang:Lang;t:(k:Key)=>string;mode:"new"|"correct";short?:boolean}){
 const up=<K extends keyof Draft>(k:K)=>(v:Draft[K])=>set({...d,[k]:v});
 const errorEntry=d.verification==="entered-in-error";
 const risk=<Select lang={lang} id={prefix+"-crit"} label={t("criticality")} value={d.criticality} onChange={up("criticality")} options={CRIT} render={v=>stateLabel(v,lang)} allowEmpty emptyLabel={t("none")}/>;
 const substance=<SubstancePicker id={prefix+"-sub"} lang={lang} value={{system:d.system,code:d.code,display:d.display,text:d.text}}
    onChange={v=>set({...d,...v,codeVersion:v.system===d.system&&v.code===d.code?d.codeVersion:""})}/>;
 const rest=<>
  <FormSection legend={t("sectionClassification")} columns={2}>
   <Select lang={lang} required id={prefix+"-type"} label={t("type")} value={d.type} onChange={up("type")} options={TYPES} render={v=>stateLabel(v,lang)}/>
   <Select lang={lang} id={prefix+"-cat"} label={t("category")} value={d.category} onChange={up("category")} options={CATEGORIES} render={v=>stateLabel(v,lang)} allowEmpty emptyLabel={t("none")}/>
   {!short&&risk}
   <Select lang={lang} required id={prefix+"-ver"} label={t("verification")} value={d.verification} onChange={up("verification")} options={mode==="new"?["unconfirmed","presumed","confirmed"]:VERIF} render={v=>stateLabel(v,lang)}/>
   {mode==="correct"&&<Select lang={lang} id={prefix+"-clin"} label={t("clinical")} value={errorEntry?"":d.clinical} onChange={up("clinical")} options={CLIN} render={v=>stateLabel(v,lang)} disabled={errorEntry} allowEmpty emptyLabel={t("none")}/>}
  </FormSection>
  {!short&&<FormSection legend={t("sectionSubstance")} columns={2}>{substance}</FormSection>}
  <FormSection legend={t("sectionSource")} columns={2}>
   <Field lang={lang} id={prefix+"-onset"} label={t("onset")} value={d.onset} onChange={up("onset")} type="date"/>
   <Select lang={lang} required id={prefix+"-src"} label={t("sourceType")} value={d.sourceType} onChange={up("sourceType")} options={SRC} render={v=>label(lang,"src",v)}/>
   <Field lang={lang} id={prefix+"-sref"} label={t("sourceRef")} value={d.sourceRef} onChange={up("sourceRef")}/>
   <Field lang={lang} id={prefix+"-reason"} label={t("reasonCode")} value={d.reasonCode} onChange={up("reasonCode")} required={mode==="correct"} hint={t("reasonHint")}/>
  </FormSection>
  <fieldset className="form-section"><legend>{t("reactionsHeading")}</legend>
   {d.reactions.map((r,i)=><div key={i} className={styles.grid}>
    <Field lang={lang} id={prefix+"-rs"+i} label={t("reactionSystem")} value={r.system} onChange={v=>set({...d,reactions:d.reactions.map((x,j)=>j===i?{...x,system:v}:x)})}/>
    <Field lang={lang} id={prefix+"-rc"+i} label={t("reactionCode")} value={r.code} onChange={v=>set({...d,reactions:d.reactions.map((x,j)=>j===i?{...x,code:v}:x)})}/>
    <Field lang={lang} id={prefix+"-rd"+i} label={t("reactionDisplay")} value={r.display} onChange={v=>set({...d,reactions:d.reactions.map((x,j)=>j===i?{...x,display:v}:x)})}/>
    <Select lang={lang} id={prefix+"-rv"+i} label={t("severity")} value={r.severity} onChange={v=>set({...d,reactions:d.reactions.map((x,j)=>j===i?{...x,severity:v}:x)})} options={SEV} render={v=>stateLabel(v,lang)} allowEmpty emptyLabel={t("none")}/>
   </div>)}
   <div className={styles.actions}>
    <button type="button" disabled={d.reactions.length>=20} onClick={()=>set({...d,reactions:[...d.reactions,{system:"",code:"",display:"",severity:""}]})} className={actions.secondary}><Plus className="icon-md" aria-hidden="true"/>{t("addReaction")}</button>
    <button type="button" disabled={!d.reactions.length} onClick={()=>set({...d,reactions:d.reactions.slice(0,-1)})} className={actions.secondary}><Minus className="icon-md" aria-hidden="true"/>{t("removeReaction")}</button>
   </div>
  </fieldset>
 </>;
 return short?<><FormSection legend={t("sectionSubstance")} columns={2}>{substance}{risk}</FormSection><MoreDetails lang={lang}>{rest}</MoreDetails></>:rest;
}

function EntryTable({items,lang,t,detail,who}:{who:(id:string|null)=>string;items:Item[];lang:Lang;t:(k:Key)=>string;detail:(id:string,label:string,children:ReactNode)=>ReactNode}){
 return <div className={styles.tableWrap}><table className={styles.table}>
  <caption className={styles.muted}>{t("entries")}</caption>
  <thead><tr><th scope="col">{t("colSubstance")}</th><th scope="col">{t("colType")}</th><th scope="col">{t("colReactions")}</th><th scope="col">{t("colCriticality")}</th><th scope="col">{t("colClinical")}</th>
   <th scope="col">{t("colVerification")}</th><th scope="col">{t("colSource")}</th><th scope="col">{t("colRecorded")}</th><th scope="col">{t("colVersion")}</th></tr></thead>
  <tbody>{items.map(i=><tr key={i.allergyId}>
   <td>{i.substance.system?<>{i.substance.display?<>{i.substance.display}<br/></>:null}{i.substance.system} | {i.substance.code}{i.substance.version?" | "+i.substance.version:""}</>
    :<>{i.substance.text}<br/><strong><TriangleAlert className="icon-md" aria-hidden="true"/> {t("uncodedBadge")}</strong></>}{i.onsetOn?<><br/>{t("onsetShort")}: {i.onsetOn}</>:null}</td>
   <td>{stateLabel(i.type,lang)}{i.category?" / "+stateLabel(i.category,lang):""}</td>
   <td>{i.reactions.length?<ul>{i.reactions.map((r,k)=><li key={k}>{r.system} | {r.code}{r.display?" - "+r.display:""}{r.severity?" ("+stateLabel(r.severity,lang)+")":""}</li>)}</ul>:"-"}</td>
   <td>{i.criticality?stateLabel(i.criticality,lang):"-"}</td><td>{i.clinicalStatus?stateLabel(i.clinicalStatus,lang):"-"}</td><td>{stateLabel(i.verificationStatus,lang)}</td>
   <td>{label(lang,"src",i.sourceType)}{i.sourceRef?" "+i.sourceRef:""}</td>
   <td>{who(i.recordedBy)}<br/>{showTime(i.recordedAt)}</td>
   <td>{detail(i.allergyId,t("colDetail")+" "+substanceName(i),<>v{i.version}</>)}</td></tr>)}</tbody>
 </table></div>;
}

/** Refusals that mean the record moved on since it was read (SY-08); anything else is a plain refusal. */
const STALE=["stale_version","stale_revision","stale_basis","conflict","reconciliation_closed"];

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
 const staff=useStaffNames(),who=(id:string|null)=>staffName(staff,id,lang);
 const [options,setOptions]=useState<Item[]>([]);
 const [arrived,setArrived]=useState("");
 // SY-09: a read answers only for the patient and entry it was asked for; a late reply for an earlier choice is dropped.
 const patientNow=useRef(patient),allergyNow=useRef(allergy),historySeq=useRef(0);
 patientNow.current=patient;allergyNow.current=allergy;
 // SY-08: the server refuses a change made from an outdated version (412 / 409); the screen then shows the latest version and says so.
 const [conflict,setConflict]=useState(false);
 type Pending={reconciliationId:string;patientId:string;contextType:string;basisListVersion:number;declaredState:string;preparedBy:string;preparedAt:string;lineCount:number;preparedByMe:boolean};
 const [queue,setQueue]=useState<{k:"idle"|"ready"|"denied"|"fail";rows:Pending[]}>({k:"idle",rows:[]});
 const queueNames=usePatientIdentities(queue.rows.map(r=>r.patientId));
 useEffect(()=>{
  const c=takeAllergyContext(),handed=takeHandedPatient();
  const p=c?.patient??handed?.patient??"";
  const a=c?.allergy??"";
  if(uuid.test(a))setArrived(a.toLowerCase());
  if(uuid.test(p))setPatient(p.toLowerCase());if(uuid.test(a))setAllergy(a.toLowerCase());
 },[]);
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 const changeLang=(v:string)=>{const next:Lang=v==="fr"?"fr":"en";setLang(next);};
 const fail=useCallback((status:number,error:string)=>{
  setState(status===401?"signin":status===403&&error==="permission_denied"?"forbidden":isRefusalCode(error)?"refused":"error");setRefusal(error);
  setNotice(error==="offline"?t("offline"):t("denied")+errorText(lang,error));
 },[lang,t]);
 useForgetOnNewPerson(()=>choosePatient(""));
 const patientOk=uuid.test(patient),allergyOk=uuid.test(allergy);
 const loadSummary=useCallback(async()=>{
  if(!uuid.test(patient)){setNotice(t("invalid"));return;}
  const asked=patient;
  const r=await allergyCall<Summary>("GET","summary/"+patient.toLowerCase());
  if(patientNow.current!==asked)return;
  if(!r.ok){if(r.status!==401)setSummary(null);fail(r.status,r.error);return;}
  setSummary(r.data);setState("ready");setNotice("");
  setDispositions(Object.fromEntries(r.data.entries.filter(e=>e.clinicalStatus==="active"&&e.verificationStatus!=="refuted").map(e=>[e.allergyId,{disposition:"CONFIRM_CURRENT",reasonCode:""}])));
 },[patient,t,fail]);
 const loadRecons=useCallback(async()=>{
  if(!uuid.test(patient))return;
  const asked=patient;
  const r=await allergyCall<{reconciliations:Recon[]}>("GET","reconciliations/"+patient.toLowerCase());
  if(patientNow.current!==asked)return;
  if(r.ok){setRecons(r.data.reconciliations);setReconsFailure(null);}else{if(r.status!==401)setRecons([]);setReconsFailure({status:r.status,code:r.error});fail(r.status,r.error);}
 },[patient,fail]);
 const loadHistory=useCallback(async(keepDraft=false)=>{
  if(!uuid.test(allergy)){setNotice(t("invalid"));return;}
  const asked=allergy,seq=++historySeq.current;
  const r=await allergyCall<{versions:Item[];patientId:string}>("GET","history/"+allergy.toLowerCase());
  if(allergyNow.current!==asked||historySeq.current!==seq)return;
  if(!r.ok){if(r.status!==401)setVersions([]);fail(r.status,r.error);return;}
  setVersions(r.data.versions);setState("ready");setNotice("");
  const cur=r.data.versions[r.data.versions.length-1];
  if(screen==="M07-S05"&&cur&&!keepDraft)setDraft({type:cur.type,category:cur.category??"",criticality:cur.criticality??"",verification:cur.verificationStatus,clinical:cur.clinicalStatus??"active",system:cur.substance.system??"",code:cur.substance.code??"",
   codeVersion:cur.substance.version??"",display:cur.substance.display??"",text:cur.substance.text??"",onset:cur.onsetOn??"",sourceType:cur.sourceType,sourceRef:cur.sourceRef??"",reasonCode:"",
   reactions:cur.reactions.map(x=>({system:x.system,code:x.code,display:x.display??"",severity:x.severity??""}))});
 },[allergy,t,fail,screen]);
 // R-W3-02: the checker's worklist of reconciliations waiting for a second person, across patients of this facility.
 const loadQueue=useCallback(async()=>{
  const r=await allergyCall<{reconciliations:Pending[]}>("GET","pending");
  setQueue(r.ok?{k:"ready",rows:r.data.reconciliations}:{k:r.status===403?"denied":"fail",rows:[]});
 },[]);
 useEffect(()=>{if(screen==="M07-S03")void loadQueue();},[screen,loadQueue]);
// Choosing a patient clears the previous patient's data and shows the new patient's current record and pending reconciliations.
 const choosePatient=(id:string)=>{if(id===patient)return;intents.clear();setConflict(false);setPatient(id);setAllergy("");setVersions([]);setDraft(emptyDraft());setIncoming([]);setRecons([]);setReconsFailure(null);setDecisionReason("");setNotice("");setState("idle");
  setAssess({kind:"NO_KNOWN_ALLERGIES",reasonCode:"",sourceType:"PATIENT",sourceRef:""});setRecon({contextType:"ADMISSION",contextRef:"",declared:"HAS_ALLERGIES",reasonCode:"",sourceType:"EXTERNAL_RECORD",sourceRef:""});};
 const detailScreen=screen==="M07-S04"||screen==="M07-S05";
 useEffect(()=>{
  setSummary(null);setOptions([]);setDispositions({});
  if(!uuid.test(patient))return;
  let live=true;
  void (async()=>{
   const r=await allergyCall<Summary>("GET","summary/"+patient.toLowerCase());
   if(!live)return;
   if(!r.ok){fail(r.status,r.error);return;}
   setSummary(r.data);setOptions(r.data.entries);setState("ready");
   setDispositions(Object.fromEntries(r.data.entries.filter(e=>e.clinicalStatus==="active"&&e.verificationStatus!=="refuted").map(e=>[e.allergyId,{disposition:"CONFIRM_CURRENT",reasonCode:""}])));
   if(screen==="M07-S03")await loadRecons();
  })();
  return()=>{live=false;};
 },[patient]);
 // An entry handed over from the previous screen opens at once.
 useEffect(()=>{if(detailScreen&&uuid.test(allergy))void loadHistory();else setVersions([]);},[allergy]);
 const run=async(fn:()=>Promise<void>)=>{if(busy)return;setBusy(true);setNotice("");try{await fn();}finally{setBusy(false);}};
 // One command id per intent (W3-08): a retry with the same values reuses it, so a lost reply cannot record an allergy twice.
 const intents=useRef(createCommandIntents()).current;
 /** Sends one change and then reads again. The command id is kept until the service confirms, so a retry never records an allergy twice. When the entry
  * moved on since it was read, nothing is sent again: the latest version is loaded and the person decides anew. */
 const postThen=async(route:string,body:Record<string,unknown>,after:()=>Promise<void>,ifMatch?:number)=>{
  const key=route+(ifMatch===undefined?"":"@"+ifMatch);
  const r=await allergyCall<Record<string,unknown>>("POST",route,{body:{commandId:intents.id(key,body),...body},ifMatch});
  if(!r.ok&&(r.status===412||(r.status===409&&STALE.includes(r.error)))){
   intents.done(key);setConflict(true);setNotice("");
   await loadSummary();if(detailScreen&&uuid.test(allergy))await loadHistory(true);if(screen==="M07-S03"){await loadRecons();await loadQueue();}
   return;
  }
  if(!r.ok){fail(r.status,r.error);return;}
  intents.done(key);setConflict(false);setNotice(t("ok"));await after();
 };
 // Same-app navigation that hands the patient or allergy to the next screen in memory (no URL query, no browser storage).
 const go=(s:AllergyScreen,ctx:AllergyContext,children:ReactNode,extra?:{key?:string;label?:string;current?:boolean;className?:string})=>
  <Link key={extra?.key} className={extra?.className??(extra?.key?"button":undefined)} href={screenPath(s)} aria-label={extra?.label} aria-current={extra?.current?"page":undefined} onClick={()=>setAllergyContext(ctx)}>{children}</Link>;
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
    <div><dt>{t("assessedBy")}</dt><dd>{who(summary.assessment.recordedBy)}</dd></div><div><dt>{t("assessedAt")}</dt><dd>{showTime(summary.assessment.recordedAt)}</dd></div></>}
  </dl></div></section>;

 return <section className={styles.root} lang={lang} data-real-screen-id={screen}>
  <div className={styles.head}><div><h1>{t(titleKey)}</h1></div>
   <OutsideShell><label className={styles.lang}>{t("language")}<select value={lang} onChange={e=>changeLang(e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <OutsideShell><nav className={styles.nav} aria-label={t("navLabel")}>{SCREENS.map(s=>{const ScreenIcon=SCREEN_ICONS[s.id];return go(s.id,{...(patientOk?{patient}:{}),...(allergyOk?{allergy}:{})},<><ScreenIcon className="icon-md" aria-hidden="true"/>{t(s.key)}</>,{key:s.id,current:s.id===screen});})}</nav></OutsideShell>
  <RequiredNote lang={lang}/>
  <div aria-live="polite" aria-atomic="true">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {conflict&&<p role="alert" className={styles.warning} data-conflict><TriangleAlert className="icon-md" aria-hidden="true"/> {t("conflict")}</p>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}{state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}{state==="refused"&&<div role="alert"><RefusalState code={refusal}/></div>}

  {screen==="M07-S03"&&queue.k!=="idle"&&queue.k!=="denied"&&<section className={styles.panel} aria-labelledby="al-queue"><h2 id="al-queue">{t("queueHeading")}</h2>
   <p className={styles.muted}>{t("queueHint")}</p>
   {queue.k==="fail"?<p role="alert">{t("queueFail")}</p>:queue.rows.length===0?<p role="status" className={styles.muted}>{t("queueEmpty")}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th scope="col">{t("queuePatient")}</th><th scope="col">{t("contextType")}</th><th scope="col">{t("declared")}</th><th scope="col">{t("queueLines")}</th><th scope="col">{t("preparedBy")}</th><th scope="col">{t("queuePrepared")}</th><th scope="col"><span className="visually-hidden">{t("queueOpen")}</span></th></tr></thead>
    <tbody>{queue.rows.map(r=><tr key={r.reconciliationId} aria-current={r.patientId===patient?"true":undefined}><td>{patientLabel(queueNames[r.patientId],lang)}</td><td>{label(lang,"ctx",r.contextType)}</td><td>{dict[lang][("state_"+r.declaredState) as Key]}</td><td>{r.lineCount}</td>
     <td>{who(r.preparedBy)}{r.preparedByMe&&<><br/><span className={styles.muted}>{t("queueMine")}</span></>}</td><td>{showTime(r.preparedAt)}</td>
     <td><button type="button" className={actions.secondary} disabled={busy||r.patientId===patient} onClick={()=>choosePatient(r.patientId)}><ClipboardCheck className="icon-md" aria-hidden="true"/>{t("queueOpen")}</button></td></tr>)}</tbody></table></div>}
   <div className={styles.actions}><button type="button" className={actions.secondary} disabled={busy} onClick={()=>void run(loadQueue)}><RefreshCcw className="icon-md" aria-hidden="true"/>{t("queueRefresh")}</button></div>
  </section>}
  {screen==="M07-S03"&&queue.k==="denied"&&<p className={styles.muted} role="note">{t("queueDenied")}</p>}

  <PatientContextBar idPrefix="al" lang={lang} patient={patient} encounter="" visitRequired={false} disabled={busy} onChange={next=>choosePatient(next.patient)}/>
  {patientOk&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(detailScreen)void run(loadHistory);else void run(async()=>{await loadSummary();if(screen==="M07-S03")await loadRecons();});}}>
   {detailScreen&&<FormSection legend={t("allergy")}>
    <KitField label={t("allergy")} lang={lang} required hint={t("allergyHint")}><select id="al-allergy" disabled={busy} value={allergy} onChange={e=>setAllergy(e.target.value)}>
     <option value="">{t("choose")}</option>
     {allergy&&!options.some(o=>o.allergyId===allergy)&&<option value={allergy}>{allergy===arrived?t("fromPrevious"):t("selectedEntry")}</option>}
     {options.map(o=><option key={o.allergyId} value={o.allergyId}>{substanceName(o)} · {stateLabel(o.verificationStatus,lang)}</option>)}</select></KitField>
   </FormSection>}
   <div className="form-actions"><button type="submit" disabled={busy||!(detailScreen?allergyOk:patientOk)} className={actions.secondary}><RefreshCcw className="icon-md" aria-hidden="true"/>{busy?t("loading"):detailScreen?t("load"):t("reload")}</button></div>
  </form>}

  {screen==="M07-S01"&&<>{stateBanner}
   {summary&&<section className={styles.panel} aria-labelledby="al-entries"><h2 id="al-entries">{t("entries")}</h2>
    {live.some(e=>!e.substance.system)&&<p className={styles.warning} role="note"><TriangleAlert className="icon-md" aria-hidden="true"/> {t("uncodedWarning")}</p>}
    {summary.entries.length?<EntryTable who={who} items={summary.entries} lang={lang} t={t} detail={(id,l,c)=>go("M07-S04",{patient,allergy:id},c,{label:l})}/>:<p role="status" className={styles.muted}>{t("noEntries")}</p>}
    <div className={styles.actions}>
     {live.length===0&&st!=="NO_KNOWN_ALLERGIES"&&<button type="button" disabled={busy||!patientOk} onClick={()=>void run(()=>postThen("assess/"+patient.toLowerCase(),{kind:"NO_KNOWN_ALLERGIES",sourceType:"CLINICIAN"},loadSummary))} className="button"><Check className="icon-md" aria-hidden="true"/>{lang==="fr"?"Confirmer : aucune allergie connue (NKA)":"Confirm No Known Allergies (NKA)"}</button>}
     {go("M07-S03",{patient},<><ClipboardCheck className="icon-md" aria-hidden="true"/>{t("startReconciliation")}</>,{className:"button"})}{go("M07-S02",{patient},<><FilePlus2 className="icon-md" aria-hidden="true"/>{t("recordAllergy")}</>,{className:"button"})}
    </div></section>}
   {summary&&<section className={styles.panel} aria-labelledby="al-assess"><h2 id="al-assess">{t("assessHeading")}</h2>
    {live.length>0&&<p className={styles.warning} role="note">{t("assessBlocked")}</p>}
    <FormSection legend={t("assessKind")} columns={2}>
     <Select lang={lang} required id="al-kind" label={t("assessKind")} value={assess.kind} onChange={v=>setAssess({...assess,kind:v})} options={["NO_KNOWN_ALLERGIES","UNKNOWN"]} render={v=>dict[lang][("kind_"+v) as Key]}/>
     <Field lang={lang} id="al-areason" label={t("declaredReason")} value={assess.reasonCode} onChange={v=>setAssess({...assess,reasonCode:v})} required={assess.kind==="UNKNOWN"} hint={t("reasonHint")}/>
     <Select lang={lang} id="al-asrc" label={t("sourceType")} value={assess.sourceType} onChange={v=>setAssess({...assess,sourceType:v})} options={SRC} render={v=>label(lang,"src",v)}/>
     <Field lang={lang} id="al-asref" label={t("sourceRef")} value={assess.sourceRef} onChange={v=>setAssess({...assess,sourceRef:v})}/></FormSection>
    <div className={styles.actions}><button type="button" disabled={busy||live.length>0||(assess.kind==="UNKNOWN"&&!reasonPattern.test(assess.reasonCode))||(assess.reasonCode!==""&&!reasonPattern.test(assess.reasonCode))} onClick={()=>void run(()=>postThen("assess/"+patient.toLowerCase(),
     {kind:assess.kind,sourceType:assess.sourceType,...(assess.reasonCode?{reasonCode:assess.reasonCode}:{}),...(assess.sourceRef.trim()?{sourceRef:assess.sourceRef.trim()}:{})},loadSummary))} className="button"><Check className="icon-md" aria-hidden="true"/>{t("recordAssessment")}</button></div></section>}
  </>}

  {screen==="M07-S02"&&<section className={styles.panel} aria-labelledby="al-new"><h2 id="al-new">{t("recordAllergy")}</h2>
   <EntryFields prefix="al-n" d={draft} set={setDraft} lang={lang} t={t} mode="new"/>
   <div className={styles.actions}><button type="button" disabled={busy||!patientOk} onClick={()=>{
    const body=entryBody({...draft,clinical:"active"},"new");
    if(!body||!patientOk){setNotice(t("invalid"));return;}
    void run(()=>postThen("record/"+patient.toLowerCase(),{...body},async()=>{setDraft(emptyDraft());await loadSummary();}));
   }} className="button"><FilePlus2 className="icon-md" aria-hidden="true"/>{t("recordAllergy")}</button></div></section>}

  {screen==="M07-S03"&&<>{stateBanner}
   {summary&&<section className={styles.panel} aria-labelledby="al-rec"><h2 id="al-rec">{t("s03")}</h2>
    <p className={styles.warning} role="note">{t("makerChecker")}</p>
    <FormSection legend={t("contextHeading")} columns={2}>
     <Select lang={lang} required id="al-ctx" label={t("contextType")} value={recon.contextType} onChange={v=>setRecon({...recon,contextType:v})} options={CTX} render={v=>label(lang,"ctx",v)}/>
     <EncounterPicker id="al-cref" lang={lang} label={t("contextRef")} patient={patient} value={recon.contextRef} onChange={v=>setRecon(c=>({...c,contextRef:v}))}/>
     <Select lang={lang} id="al-decl" label={t("declared")} value={recon.declared} onChange={v=>setRecon({...recon,declared:v})} options={DECL} render={v=>dict[lang][("state_"+v) as Key]}/>
     <Field lang={lang} id="al-dreason" label={t("declaredReason")} value={recon.reasonCode} onChange={v=>setRecon({...recon,reasonCode:v})} required={recon.declared==="UNKNOWN"} hint={t("reasonHint")}/>
     <Select lang={lang} id="al-rsrc" label={t("sourceType")} value={recon.sourceType} onChange={v=>setRecon({...recon,sourceType:v})} options={SRC} render={v=>label(lang,"src",v)}/>
     <Field lang={lang} id="al-rsref" label={t("sourceRef")} value={recon.sourceRef} onChange={v=>setRecon({...recon,sourceRef:v})}/></FormSection>
    <h3>{t("lines")}</h3>
    {live.length===0?<p className={styles.muted}>{t("noEntries")}</p>:live.map(e=>{const d=dispositions[e.allergyId]??{disposition:"CONFIRM_CURRENT",reasonCode:""};return <FormSection key={e.allergyId} columns={2} legend={substanceName(e)+" · "+stateLabel(e.verificationStatus,lang)}>
     <Select lang={lang} required id={"al-d-"+e.allergyId} label={t("disposition")} value={d.disposition} onChange={v=>setDispositions({...dispositions,[e.allergyId]:{...d,disposition:v}})} options={DISP} render={v=>label(lang,"disp",v)}/>
     <Field lang={lang} id={"al-dr-"+e.allergyId} label={t("reasonCode")} required={d.disposition==="REFUTE"||d.disposition==="ENTER_IN_ERROR"} hint={t("reasonHint")} value={d.reasonCode} onChange={v=>setDispositions({...dispositions,[e.allergyId]:{...d,reasonCode:v}})}/></FormSection>;})}
    <h3>{t("incoming")}</h3>
    {incoming.map((d,i)=><fieldset key={i} className="form-section"><legend>{t("incoming")} {i+1}</legend><EntryFields prefix={"al-in"+i} d={d} set={n=>setIncoming(incoming.map((x,j)=>j===i?n:x))} lang={lang} t={t} mode="new"/></fieldset>)}
    <div className={styles.actions}><button type="button" onClick={()=>setIncoming([...incoming,emptyDraft()])} className={actions.secondary}><Plus className="icon-md" aria-hidden="true"/>{t("addIncoming")}</button><button type="button" disabled={!incoming.length} onClick={()=>setIncoming(incoming.slice(0,-1))} className={actions.secondary}><Minus className="icon-md" aria-hidden="true"/>{t("removeIncoming")}</button></div>
    <div className={styles.actions}><button type="button" disabled={busy||!patientOk} onClick={()=>{
     const lines:Record<string,unknown>[]=[];
     for(const e of live){const d=dispositions[e.allergyId]??{disposition:"CONFIRM_CURRENT",reasonCode:""};
      if(["REFUTE","ENTER_IN_ERROR"].includes(d.disposition)&&!reasonPattern.test(d.reasonCode)){setNotice(t("invalid"));return;}
      if(d.reasonCode&&!reasonPattern.test(d.reasonCode)){setNotice(t("invalid"));return;}
      lines.push({disposition:d.disposition,allergyId:e.allergyId,observedVersion:e.version,...(d.reasonCode?{reasonCode:d.reasonCode}:{})});}
     for(const d of incoming){const b=entryBody({...d,clinical:"active"},"new");if(!b){setNotice(t("invalid"));return;}lines.push({disposition:"ADD_INCOMING",incoming:b});}
     if(recon.contextRef&&!uuid.test(recon.contextRef)||(recon.declared==="UNKNOWN"&&!reasonPattern.test(recon.reasonCode))||(recon.reasonCode&&!reasonPattern.test(recon.reasonCode))){setNotice(t("invalid"));return;}
     void run(()=>postThen("prepare/"+patient.toLowerCase(),{contextType:recon.contextType,declaredState:recon.declared,sourceType:recon.sourceType,
      ...(recon.contextRef?{contextRef:recon.contextRef.toLowerCase()}:{}),...(recon.reasonCode?{reasonCode:recon.reasonCode}:{}),...(recon.sourceRef.trim()?{sourceRef:recon.sourceRef.trim()}:{}),lines},async()=>{setIncoming([]);await loadSummary();await loadRecons();await loadQueue();}));
    }} className="button"><ClipboardCheck className="icon-md" aria-hidden="true"/>{t("prepare")}</button></div></section>}
   {summary&&<section className={styles.panel} aria-labelledby="al-recs"><h2 id="al-recs">{t("reconciliationsHeading")}</h2>
    <Field lang={lang} id="al-dec-reason" label={t("reasonCode")} value={decisionReason} onChange={setDecisionReason} hint={t("reasonHint")}/>
    {reconsFailure?<UnreadList failure={reconsFailure}/>:recons.length===0?<p className={styles.muted} role="status">{t("noReconciliations")}</p>:<div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th scope="col">{t("contextType")}</th><th scope="col">{t("status")}</th><th scope="col">{t("basisVersion")}</th><th scope="col">{t("declared")}</th><th scope="col">{t("preparedBy")}</th><th scope="col">{t("decidedBy")}</th><th scope="col">{t("confirm")}</th></tr></thead>
     <tbody>{recons.map(r=><tr key={r.reconciliationId}><td>{label(lang,"ctx",r.contextType)}</td><td>{label(lang,"rs",r.status)}</td><td>{r.basisListVersion}</td><td>{dict[lang][("state_"+r.declaredState) as Key]}</td><td>{who(r.preparedBy)}</td><td>{who(r.decidedBy)}</td>
      <td>{r.status==="SUBMITTED"&&<div className={styles.actions}>
       {(["CONFIRM","REJECT","CANCEL"] as const).map(dc=><button key={dc} type="button" disabled={busy||(dc==="REJECT"&&!reasonPattern.test(decisionReason))}
        onClick={()=>void run(()=>postThen("decide/"+r.reconciliationId,{decision:dc,...(decisionReason?{reasonCode:decisionReason}:{})},async()=>{await loadSummary();await loadRecons();await loadQueue();}))} className={dc==="CONFIRM"?"button":actions.secondary}>
        {dc==="CONFIRM"?<Check className="icon-md" aria-hidden="true"/>:<X className="icon-md" aria-hidden="true"/>}{dc==="CONFIRM"?t("confirm"):dc==="REJECT"?t("reject"):t("cancel")}</button>)}</div>}</td></tr>)}</tbody></table></div>}
   </section>}
  </>}

  {screen==="M07-S04"&&versions.length>0&&<section className={styles.panel} aria-labelledby="al-hist"><h2 id="al-hist">{t("historyHeading")}</h2>
   <EntryTable who={who} items={versions} lang={lang} t={t} detail={(_id,l,c)=><a href="#al-hist" aria-label={l}>{c}</a>}/>
   <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t("colVersion")}</th><th scope="col">{t("reason")}</th><th scope="col">{t("assessedBy")}</th><th scope="col">{t("assessedAt")}</th></tr></thead>
    <tbody>{versions.map(v=><tr key={v.version}><td>{v.version}</td><td>{v.reasonCode??"-"}</td><td>{who(v.recordedBy)}</td><td>{showTime(v.recordedAt)}</td></tr>)}</tbody></table></div>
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
     void run(()=>postThen("correct/"+allergy.toLowerCase(),{...body},loadHistory,current.version));
    }} className="button"><Check className="icon-md" aria-hidden="true"/>{t("submitCorrection")}</button></div></>}</section>}
 </section>;
}
