"use client";
import {History,Ban,ChevronRight,ClipboardCheck,List,RefreshCw,Save,Send,Syringe,UserCheck} from "lucide-react";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {isRefusalCode} from "../../lib/app-shell/module-status.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useState} from "react";
import {uuid} from "../../lib/clinical-bff";
import {medicationCall} from "../../lib/dose-administration/client";
import {dict,errorText,type Lang,type Key} from "./dose-administration-i18n";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";

/**
 * M09-S01..S05 [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]. Talks only to /api/dose-administration/proxy (503 module_not_authorized / cell_not_integrated until enabled and integrated).
 * Status is always words, never colour alone. Every clinical field starts EMPTY: there is no default dose, unit, route, time, reason or witness, and dose_id is typed or opened from the order owner's list, never generated here.
 */
export type DoseAdministrationScreen="M09-S01"|"M09-S02"|"M09-S03"|"M09-S04"|"M09-S05";
type Dose={doseId:string;orderVersion:number;medication:string;medicationDisplay:string|null;doseValue:string|null;unit:string|null;route:string|null;scheduledAt:string|null;status:string;late:boolean;record:{occurredAt:string}|null};
type Mar={patientId:string;doses:Dose[];safety:{revision:number;complete:boolean;missingInputIds:string[];staleInputIds:string[]}};
type Hist={record:Record<string,unknown>;corrections:Record<string,unknown>[]};
const NAV_ICONS={"M09-S01":List,"M09-S02":ClipboardCheck,"M09-S03":Syringe,"M09-S04":Ban,"M09-S05":History} as const;
const SCREENS:{id:DoseAdministrationScreen;key:Key}[]=[{id:"M09-S01",key:"s01"},{id:"M09-S02",key:"s02"},{id:"M09-S03",key:"s03"},{id:"M09-S04",key:"s04"},{id:"M09-S05",key:"s05"}];
const EMPTY={patient:"",dose:"",orderVersion:"",safetyRev:"",identityMethod:"",scanRef:"",scanReason:"",medSystem:"",medCode:"",doseValue:"",unitSystem:"",unitCode:"",routeSystem:"",routeCode:"",siteSystem:"",siteCode:"",checkId:"",attestationId:"",occurredAt:"",entryMode:"",lateReason:"",downtimeRef:"",outcome:"",reasonCode:"",escalationRef:"",reviewAt:"",correctionSeq:"",kind:"",purpose:""};
type Form=typeof EMPTY;
const clean=(o:Record<string,unknown>)=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==""&&v!==undefined&&v!==null));
const newCommand=()=>crypto.randomUUID().toLowerCase();
const num=(s:string)=>/^[1-9][0-9]*$/.test(s)?Number(s):NaN;
function codedOf(system:string,code:string){return system.trim()||code.trim()?{system:system.trim(),code:code.trim()}:undefined;}

function NavIcon({id}:{id:DoseAdministrationScreen}){const Icon=NAV_ICONS[id];return <Icon className="icon-md" aria-hidden="true"/>;}
function Field({id,text,value,set}:{id:string;text:string;value:string;set:(v:string)=>void}){
 return <label className={styles.field} htmlFor={id}>{text}<input id={id} value={value} spellCheck={false} autoComplete="off" onChange={e=>set(e.target.value)}/></label>;
}
function Choice({id,text,value,set,options,render,empty}:{id:string;text:string;value:string;set:(v:string)=>void;options:string[];render:(v:string)=>string;empty:string}){
 return <label className={styles.field} htmlFor={id}>{text}<select id={id} value={value} onChange={e=>set(e.target.value)}><option value="">{empty}</option>{options.map(o=><option key={o} value={o}>{render(o)}</option>)}</select></label>;
}

export function DoseAdministrationWorkbench({screen}:{screen:DoseAdministrationScreen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=useCallback((k:Key)=>dict[lang][k],[lang]);
 const [f,setF]=useState<Form>(EMPTY);const up=(k:keyof Form)=>(v:string)=>setF(x=>({...x,[k]:v}));
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState(""),[refusal,setRefusal]=useState("");
 const [mar,setMar]=useState<Mar|null>(null),[hist,setHist]=useState<Hist|null>(null),[witnessInfo,setWitnessInfo]=useState<boolean|null>(null);
 const changeLang=(l:Lang)=>{setLang(l);};
 const fail=(code:string)=>{setNotice("");if(isRefusalCode(code)){setRefusal(code);return;}setError(t("denied")+(errorText(lang,code)===code.replaceAll("_"," ")?serverMessage(code,lang):errorText(lang,code)));};
 const invalid=()=>{setNotice("");setError(t("invalid"));};
 async function send(verb:string,subject:string,body:Record<string,unknown>,ifMatch?:number,then?:(d:Record<string,unknown>)=>void){
  if(!uuid.test(subject))return invalid();
  setBusy(true);setError("");setNotice("");
  const r=await medicationCall<Record<string,unknown>>("POST",verb+"/"+subject.toLowerCase(),{body:{commandId:newCommand(),...clean(body)},ifMatch});
  setBusy(false);
  if(r.ok){setNotice(t("ok"));then?.(r.data);}else fail(r.error);
 }
 async function loadMar(){
  if(!uuid.test(f.patient))return invalid();
  setBusy(true);setError("");setNotice("");
  const r=await medicationCall<Mar>("GET","mar/"+f.patient.toLowerCase());
  setBusy(false);if(r.ok)setMar(r.data);else{setMar(null);fail(r.error);}
 }
 async function loadHistory(){
  if(!uuid.test(f.dose))return invalid();
  setBusy(true);setError("");setNotice("");
  const r=await medicationCall<Hist>("GET","history/"+f.dose.toLowerCase());
  setBusy(false);if(r.ok)setHist(r.data);else{setHist(null);fail(r.error);}
 }
 const given=()=>({medication:codedOf(f.medSystem,f.medCode),doseValue:f.doseValue.trim(),unit:codedOf(f.unitSystem,f.unitCode),route:codedOf(f.routeSystem,f.routeCode)});
 const ident=()=>({doseId:f.dose.toLowerCase(),patientId:f.patient.toLowerCase()});
 const confirmChecks=()=>{const v=num(f.orderVersion);if(!v)return invalid();void send("check",f.dose,{...ident(),orderVersion:v,identityMethod:f.identityMethod.trim(),scanRef:f.scanRef.trim(),scanUnavailableReason:f.scanReason,...given()},undefined,d=>{setF(x=>({...x,checkId:String(d.checkId),safetyRev:String(d.safetyRevision)}));setWitnessInfo(d.witnessRequired===true);});};
 const attest=()=>void send("witness",f.dose,{...ident(),purpose:f.purpose,checkId:f.purpose==="ADMINISTRATION"?f.checkId.trim():""},undefined,d=>setF(x=>({...x,attestationId:String(d.attestationId)})));
 const record=()=>{const v=num(f.orderVersion),r=num(f.safetyRev);if(!v||!r||!f.entryMode)return invalid();void send("administer",f.dose,{...ident(),orderVersion:v,safetyRevision:r,checkId:f.checkId.trim(),...given(),site:codedOf(f.siteSystem,f.siteCode),occurredAt:f.occurredAt.trim(),entryMode:f.entryMode,lateReasonCode:f.lateReason.trim(),downtimeRef:f.downtimeRef.trim(),witnessAttestationId:f.attestationId.trim()});};
 const recordOutcome=()=>{const v=num(f.orderVersion);if(!v||!f.outcome)return invalid();void send("outcome",f.dose,{...ident(),orderVersion:v,outcome:f.outcome,reasonCode:f.reasonCode.trim(),occurredAt:f.occurredAt.trim(),escalationRef:f.escalationRef.trim(),reviewAt:f.reviewAt.trim()});};
 const correct=()=>{if(!/^[0-9]+$/.test(f.correctionSeq)||!f.kind)return invalid();void send("correct",f.dose,{kind:f.kind,reasonCode:f.reasonCode.trim(),doseValue:f.doseValue.trim(),unit:codedOf(f.unitSystem,f.unitCode),route:codedOf(f.routeSystem,f.routeCode),site:codedOf(f.siteSystem,f.siteCode),occurredAt:f.occurredAt.trim(),witnessAttestationId:f.attestationId.trim()},Number(f.correctionSeq),()=>void loadHistory());};
 const statusText=(s:string)=>(dict[lang] as Record<string,string>)["st_"+s]??s;
 const givenFields=<>
  <Field id="m09-ms" text={t("medSystem")} value={f.medSystem} set={up("medSystem")}/><Field id="m09-mc" text={t("medCode")} value={f.medCode} set={up("medCode")}/>
  <Field id="m09-dv" text={t("doseValue")} value={f.doseValue} set={up("doseValue")}/><Field id="m09-us" text={t("unitSystem")} value={f.unitSystem} set={up("unitSystem")}/><Field id="m09-uc" text={t("unitCode")} value={f.unitCode} set={up("unitCode")}/>
  <Field id="m09-rs" text={t("routeSystem")} value={f.routeSystem} set={up("routeSystem")}/><Field id="m09-rc" text={t("routeCode")} value={f.routeCode} set={up("routeCode")}/>
 </>;
 const doseFields=<><Field id="m09-pat" text={t("patient")} value={f.patient} set={up("patient")}/><Field id="m09-dose" text={t("dose")} value={f.dose} set={up("dose")}/><Field id="m09-ov" text={t("orderVersion")} value={f.orderVersion} set={up("orderVersion")}/></>;
 const heading=SCREENS.find(s=>s.id===screen)!;
 return <main className={styles.root} lang={lang} data-real-screen-id={screen}>
  <h1>{t(heading.key)}</h1>
  <div className={styles.actions}><OutsideShell><label className={styles.field} htmlFor="m09-lang">{t("language")}<select id="m09-lang" value={lang} onChange={e=>changeLang(e.target.value as Lang)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <nav className={styles.nav} aria-label={t("navLabel")}>{SCREENS.map(s=><a key={s.id} href={screenPath(s.id)} aria-current={s.id===screen?"page":undefined} style={{gap:"var(--space-2)"}}><NavIcon id={s.id}/>{t(s.key)}</a>)}</nav>
  <p role="note" className={styles.muted}>{t("banner")}</p>
  <div aria-live="polite" role="status">{busy?t("loading"):notice}</div>
  {refusal&&<div role="alert"><RefusalState code={refusal}/></div>}<div role="alert">{error}</div>
  {screen==="M09-S01"&&<section className={styles.panel}><div className={styles.grid}><Field id="m09-pat" text={t("patient")} value={f.patient} set={up("patient")}/></div><div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={()=>void loadMar()}><RefreshCw aria-hidden="true"/>{t("load")}</button></div>
   {mar&&<>
    <h2>{t("safetyHeading")}</h2><p data-safety-complete={String(mar.safety.complete)}>{mar.safety.complete?t("safetyComplete"):t("safetyIncomplete")} · {t("safetyRevision")} {mar.safety.revision}{mar.safety.missingInputIds.length?" · "+t("missing")+": "+mar.safety.missingInputIds.join(", "):""}{mar.safety.staleInputIds.length?" · "+t("stale")+": "+mar.safety.staleInputIds.join(", "):""}</p>
    {mar.doses.length===0?<p>{t("noDoses")}</p>:<div className={styles.tableWrap}><table className={styles.table}><caption className={styles.muted}>{t("s01")}</caption>
     <thead><tr><th scope="col">{t("colDose")}</th><th scope="col">{t("colMedication")}</th><th scope="col">{t("colDoseUnit")}</th><th scope="col">{t("colRoute")}</th><th scope="col">{t("colScheduled")}</th><th scope="col">{t("colActual")}</th><th scope="col">{t("colStatus")}</th><th scope="col">{t("colMarkers")}</th></tr></thead>
     <tbody>{mar.doses.map(d=><tr key={d.doseId}><td>{d.doseId}</td><td>{d.medication}{d.medicationDisplay?<><br/>{d.medicationDisplay}</>:null}</td><td>{d.doseValue} {d.unit}</td><td>{d.route}</td><td>{d.scheduledAt?showTime(d.scheduledAt):"-"}</td><td>{d.record?.occurredAt?showTime(d.record.occurredAt):"-"}</td><td data-dose-status={d.status}>{statusText(d.status)}</td><td>{d.late?t("late"):d.status==="HELD"?t("held"):"-"}{d.status==="DUE"&&<><br/><a href={screenPath("M09-S02")}><ChevronRight className="icon-sm" aria-hidden="true"/>{t("open")}</a></>}</td></tr>)}</tbody></table></div>}
   </>}
  </section>}
  {screen==="M09-S02"&&<section className={styles.panel}><p className={styles.muted}>{t("checkHint")}</p><p className={styles.muted}>{t("manualHint")}</p><div className={styles.grid}>{doseFields}<Field id="m09-im" text={t("identityMethod")} value={f.identityMethod} set={up("identityMethod")}/><Field id="m09-scan" text={t("scanRef")} value={f.scanRef} set={up("scanRef")}/><Choice id="m09-scan-why" text={t("scanReason")} value={f.scanReason} set={up("scanReason")} options={["SCANNER_UNAVAILABLE","WRISTBAND_UNREADABLE","PRODUCT_CODE_UNREADABLE","VERIFICATION_SERVICE_UNAVAILABLE"]} render={v=>t(("scan_"+v) as Key)} empty={t("scanMade")}/>{givenFields}</div>
   <div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={confirmChecks}><ClipboardCheck aria-hidden="true"/>{t("confirmChecks")}</button></div>
   {f.checkId&&<p>{t("checkId")}: {f.checkId}</p>}{witnessInfo!==null&&<p>{witnessInfo?t("witnessNeeded"):t("witnessNotNeeded")}</p>}
   <h2>{t("witnessHeading")}</h2><div className={styles.grid}><Choice id="m09-purp" text={t("purpose")} value={f.purpose} set={up("purpose")} options={["ADMINISTRATION","CORRECTION"]} render={v=>t(("purpose_"+v) as Key)} empty={t("select")}/><Field id="m09-chk" text={t("checkId")} value={f.checkId} set={up("checkId")}/></div>
   <div className={styles.actions}><button className="button" type="button" disabled={busy||!f.purpose} onClick={attest}><UserCheck aria-hidden="true"/>{t("attest")}</button></div>{f.attestationId&&<p>{t("attestationId")}: {f.attestationId}</p>}
  </section>}
  {screen==="M09-S03"&&<section className={styles.panel}><div className={styles.grid}>{doseFields}<Field id="m09-sr" text={t("safetyRev")} value={f.safetyRev} set={up("safetyRev")}/><Field id="m09-chk" text={t("checkId")} value={f.checkId} set={up("checkId")}/>{givenFields}<Field id="m09-ss" text={t("siteSystem")} value={f.siteSystem} set={up("siteSystem")}/><Field id="m09-sc" text={t("siteCode")} value={f.siteCode} set={up("siteCode")}/><Field id="m09-at" text={t("occurredAt")} value={f.occurredAt} set={up("occurredAt")}/>
    <Choice id="m09-mode" text={t("entryMode")} value={f.entryMode} set={up("entryMode")} options={["REALTIME","LATE","DOWNTIME"]} render={v=>t(("mode_"+v) as Key)} empty={t("select")}/><Field id="m09-lr" text={t("lateReason")} value={f.lateReason} set={up("lateReason")}/><Field id="m09-dt" text={t("downtimeRef")} value={f.downtimeRef} set={up("downtimeRef")}/><Field id="m09-att" text={t("attestationId")} value={f.attestationId} set={up("attestationId")}/></div>
   <div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={record}><Save aria-hidden="true"/>{t("record")}</button></div></section>}
  {screen==="M09-S04"&&<section className={styles.panel}><div className={styles.grid}>{doseFields}<Choice id="m09-out" text={t("outcome")} value={f.outcome} set={up("outcome")} options={["OMITTED","REFUSED","HELD"]} render={v=>t(("outcome_"+v) as Key)} empty={t("select")}/><Field id="m09-rc2" text={t("reasonCode")} value={f.reasonCode} set={up("reasonCode")}/><Field id="m09-at" text={t("occurredAt")} value={f.occurredAt} set={up("occurredAt")}/><Field id="m09-esc" text={t("escalationRef")} value={f.escalationRef} set={up("escalationRef")}/><Field id="m09-rev" text={t("reviewAt")} value={f.reviewAt} set={up("reviewAt")}/></div>
   <div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={recordOutcome}><Save aria-hidden="true"/>{t("recordOutcome")}</button></div></section>}
  {screen==="M09-S05"&&<section className={styles.panel}><div className={styles.grid}><Field id="m09-dose" text={t("dose")} value={f.dose} set={up("dose")}/></div><div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={()=>void loadHistory()}><RefreshCw aria-hidden="true"/>{t("load")}</button></div>
   {hist&&<><h2>{t("original")}</h2><dl>{Object.entries(hist.record).filter(([,v])=>v!==null).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl>
    <h2>{t("corrections")}</h2>{hist.corrections.length===0?<p>{t("noCorrections")}</p>:<ol>{hist.corrections.map(c=><li key={String(c.correctionId)}>{stateLabel(String(c.kind),lang)} · {String(c.reasonCode)} · {t("actor")} {String(c.actorId)}{c.witnessId?" · "+t("witness")+" "+String(c.witnessId):""} · {t("recordedAt")} {showTime(String(c.recordedAt))}</li>)}</ol>}</>}
   <div className={styles.grid}><Field id="m09-seq" text={t("correctionSeq")} value={f.correctionSeq} set={up("correctionSeq")}/><Choice id="m09-kind" text={t("kind")} value={f.kind} set={up("kind")} options={["AMEND","ENTERED_IN_ERROR"]} render={v=>t(("kind_"+v) as Key)} empty={t("select")}/><Field id="m09-rc2" text={t("reasonCode")} value={f.reasonCode} set={up("reasonCode")}/><Field id="m09-dv" text={t("doseValue")} value={f.doseValue} set={up("doseValue")}/><Field id="m09-us" text={t("unitSystem")} value={f.unitSystem} set={up("unitSystem")}/><Field id="m09-uc" text={t("unitCode")} value={f.unitCode} set={up("unitCode")}/><Field id="m09-rs" text={t("routeSystem")} value={f.routeSystem} set={up("routeSystem")}/><Field id="m09-rcd" text={t("routeCode")} value={f.routeCode} set={up("routeCode")}/><Field id="m09-ss" text={t("siteSystem")} value={f.siteSystem} set={up("siteSystem")}/><Field id="m09-sc" text={t("siteCode")} value={f.siteCode} set={up("siteCode")}/><Field id="m09-at" text={t("occurredAt")} value={f.occurredAt} set={up("occurredAt")}/><Field id="m09-att" text={t("attestationId")} value={f.attestationId} set={up("attestationId")}/></div>
   <div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={correct}><Send aria-hidden="true"/>{t("submitCorrection")}</button></div></section>}
  <p className={styles.muted}>{t("footer")}</p>
 </main>;
}
