"use client";
import {Check,Save,Send,Trash2,X} from "lucide-react";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {operations} from "../../lib/signing/client";
import {useSigning} from "./Signatures";
import {KEY_REASONS,SIGNATURE_REASONS} from "../../lib/signing/strings";
const NL=String.fromCharCode(10);

type Rule={templateRef:string|null;authorPrivileges:string[];countersignPrivileges:string[];countersignatures:number};
const BRAND=["nameEn","nameFr","address","contact","footerEn","footerFr"] as const;
type Settings={nativeProvider:boolean;externalProvider:boolean;keyDaysMax:number;operativePrivileges:string[];documentRules:Rule[];keyRevocationReasons?:string[]|null;signatureRevocationReasons?:string[]|null;dischargeSummaryTitles?:string[]|null};
type Print={branding:Record<typeof BRAND[number],string>;reopenMinutes:number};
type Pending={version:number;settings:Settings;mine:boolean;proposedBy:string;proposedAt:string};
type View={version:number;canEdit:boolean;configured:boolean;settings:Settings;pending:Pending|null;printVersion:number;print:Print;templates:{templateRef:string;title:string}[]};
/** A list of codes typed with commas; the server checks each code. */
const codes=(v:string)=>v.split(",").map(x=>x.trim()).filter(Boolean);
function Codes({label,value,onChange}:{label:string;value:string[];onChange:(v:string[])=>void}){
 const [text,setText]=useState(value.join(", "));
 return <label className={styles.opsField}><span>{label}</span><input value={text} autoComplete="off" maxLength={1400} onChange={e=>{setText(e.target.value);onChange(codes(e.target.value));}}/></label>;
}
/** M31-S05, for the approving officer: who signs which document, countersignatures, provider and print branding of this facility. */
export function SigningSettings(){
 useFacilityProfile();
 const {locale,t,busy,notice,run}=useSigning();
 const [view,setView]=useState<View|null>(null);
 const [draft,setDraft]=useState<Settings|null>(null);
 const [print,setPrint]=useState<Print|null>(null);
 const load=useCallback(async()=>{
  try{const v=await operations<View>("M31/signing-settings");if(!Array.isArray(v.settings?.documentRules))throw Error();setView(v);setDraft(v.settings);setPrint(v.print);}catch{setView(null);setDraft(null);setPrint(null);}
 },[]);
 useEffect(()=>{void load();},[load]);
 if(!view||!draft||!print||!view.canEdit)return null;
 const set=(x:Partial<Settings>)=>setDraft({...draft,...x});
 const rule=(i:number,x:Partial<Rule>)=>set({documentRules:draft.documentRules.map((r,k)=>k===i?{...r,...x}:r)});
 const unused=view.templates.filter(x=>!draft.documentRules.some(r=>r.templateRef===x.templateRef));
 const name=(r:Rule)=>r.templateRef===null?t.ruleAll:view.templates.find(x=>x.templateRef===r.templateRef)?.title??r.templateRef;
 const save=async()=>{
  const body={expectedVersion:view.version,settings:draft};
  if(await run("settings"+JSON.stringify(body),commandId=>operations("M31/signing-settings",{...body,commandId}),t.settingsProposed))await load();
 };
 const savePrint=async()=>{
  const body={expectedVersion:view.printVersion,settings:print};
  if(await run("print"+JSON.stringify(body),commandId=>operations("M31/print-settings",{...body,commandId}),t.settingsSaved))await load();
 };
 const decide=async(version:number,approve:boolean)=>{
  await run("decide"+version+approve,commandId=>operations("M31/signing-settings/"+version+"/decision",{approve,commandId}),approve?t.settingsSaved:t.settingsRejected);await load();
 };
 const list=(v:string[])=>v.join(", ")||t.nobody,yes=(v:boolean)=>v?t.allowed:t.notAllowed;
 const facts=(s:Settings):[string,string][]=>[[t.allowNative,yes(s.nativeProvider)],[t.allowExternal,yes(s.externalProvider)],[t.keyDaysMax,String(s.keyDaysMax)],[t.operativeCodes,list(s.operativePrivileges)],
  ...s.documentRules.map((r):[string,string]=>[name(r),t.authorCodes+": "+list(r.authorPrivileges)+"; "+t.counterCodes+": "+list(r.countersignPrivileges)+"; "+t.counterCount+": "+r.countersignatures])];
 return <section className={styles.opsPanel} aria-labelledby="signing-settings" lang={locale}><h2 id="signing-settings">{t.settings}</h2><p>{t.settingsIntro}</p>
  <p>{t.secretStore}: <strong>{view.configured?t.secretSet:t.secretMissing}</strong> · {t.version} {view.version}</p>
  {view.pending&&<section aria-labelledby="pending-settings"><h3 id="pending-settings">{t.pending} ({t.version} {view.pending.version})</h3>
   <p style={{overflowWrap:"anywhere"}}>{t.proposedBy}: {view.pending.mine?t.mine:view.pending.proposedBy} · {showTime(view.pending.proposedAt)}</p>
   <dl>{facts(view.pending.settings).map(([k,v],i)=><div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
   {view.pending.mine?<p>{t.otherApproves}</p>:<><button type="button" disabled={busy} onClick={()=>void decide(view.pending!.version,true)}><Check aria-hidden="true"/>{t.approveSettings}</button>{" "}
    <button type="button" disabled={busy} onClick={()=>void decide(view.pending!.version,false)}><X aria-hidden="true"/>{t.reject}</button></>}</section>}
  <form key={view.version} onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={busy}>
   <p><label><input type="checkbox" checked={draft.nativeProvider} onChange={e=>set({nativeProvider:e.target.checked})}/> {t.allowNative}</label></p>
   <p><label><input type="checkbox" checked={draft.externalProvider} onChange={e=>set({externalProvider:e.target.checked})}/> {t.allowExternal}</label></p>
   <label className={styles.opsField}><span>{t.keyDaysMax}</span><input type="number" required min={1} max={365} value={draft.keyDaysMax} onChange={e=>set({keyDaysMax:Number(e.target.value)})}/></label>
   <Codes label={t.operativeCodes} value={draft.operativePrivileges} onChange={v=>set({operativePrivileges:v})}/>
   <Codes label={t.keyReasonCodes} value={draft.keyRevocationReasons??[...KEY_REASONS]} onChange={v=>set({keyRevocationReasons:v})}/>
   <Codes label={t.signatureReasonCodes} value={draft.signatureRevocationReasons??[...SIGNATURE_REASONS]} onChange={v=>set({signatureRevocationReasons:v})}/>
   <label className={styles.opsField}><span>{t.summaryTitles}</span><textarea rows={3} maxLength={900} value={(draft.dischargeSummaryTitles??["Discharge summary","Résumé de sortie"]).join(NL)}
    onChange={e=>set({dischargeSummaryTitles:e.target.value.split(NL).map(x=>x.trim()).filter(Boolean)})}/></label>
   <h3>{t.rules}</h3><p>{t.codesHelp}</p>
   {draft.documentRules.map((r,i)=><fieldset key={r.templateRef??"all"}><legend>{name(r)}</legend><div className={styles.opsFields}>
    <Codes label={t.authorCodes} value={r.authorPrivileges} onChange={v=>rule(i,{authorPrivileges:v})}/>
    <Codes label={t.counterCodes} value={r.countersignPrivileges} onChange={v=>rule(i,{countersignPrivileges:v})}/>
    <label className={styles.opsField}><span>{t.counterCount}</span><input type="number" required min={0} max={5} value={r.countersignatures} onChange={e=>rule(i,{countersignatures:Number(e.target.value)})}/></label></div>
    {r.templateRef!==null&&<button type="button" onClick={()=>set({documentRules:draft.documentRules.filter((_,k)=>k!==i)})}><Trash2 aria-hidden="true"/>{t.removeRule}</button>}</fieldset>)}
   {(unused.length>0||!draft.documentRules.some(r=>r.templateRef===null))&&<label className={styles.opsField}><span>{t.addRule}</span><select value="" onChange={e=>{if(e.target.value)set({documentRules:[...draft.documentRules,
     {templateRef:e.target.value==="all"?null:e.target.value,authorPrivileges:[],countersignPrivileges:[],countersignatures:0}]});}}><option value="">{t.select}</option>
     {!draft.documentRules.some(r=>r.templateRef===null)&&<option value="all">{t.ruleAll}</option>}{unused.map(x=><option key={x.templateRef} value={x.templateRef}>{x.title}</option>)}</select></label>}
   <button type="submit" className={styles.opsPrimary}><Send aria-hidden="true"/>{busy?t.busy:t.proposeSettings}</button></fieldset></form>
  <form onSubmit={e=>{e.preventDefault();void savePrint();}}><fieldset disabled={busy}>
   <h3>{t.branding}</h3><p>{t.brandingHelp}</p>
   <div className={styles.opsFields}>{BRAND.map(k=><label key={k} className={styles.opsField}><span>{t["b_"+k]}</span><textarea rows={2} maxLength={300} value={print.branding[k]} onChange={e=>setPrint({...print,branding:{...print.branding,[k]:e.target.value}})}/></label>)}</div>
   <label className={styles.opsField}><span>{t.reopenMinutes}</span><input type="number" required min={1} max={60} value={print.reopenMinutes} onChange={e=>setPrint({...print,reopenMinutes:Number(e.target.value)})}/></label>
   <button type="submit" className={styles.opsPrimary}><Save aria-hidden="true"/>{busy?t.busy:t.saveSettings}</button></fieldset></form>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
 </section>;
}
