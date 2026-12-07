"use client";
import {Check,Save,Send,Trash2,X} from "lucide-react";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {operations} from "../../lib/signing/client";
import {useSigning,useStaffNames} from "./Signatures";
import actions from "../shared-pickers/actions.module.css";
import {CheckField,Field,FormActions} from "../dashboards/kit";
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
function Codes({label,value,onChange,lang}:{label:string;value:string[];onChange:(v:string[])=>void;lang:"en"|"fr"}){
 const [text,setText]=useState(value.join(", "));
 return <Field label={label} lang={lang}><input value={text} autoComplete="off" maxLength={1400} onChange={e=>{setText(e.target.value);onChange(codes(e.target.value));}}/></Field>;
}
/** M31-S05, for the approving officer: who signs which document, countersignatures, provider and print branding of this facility. */
export function SigningSettings(){
 useFacilityProfile();
 const {locale,t,busy,notice,run}=useSigning();
 const [view,setView]=useState<View|null>(null);
 const [draft,setDraft]=useState<Settings|null>(null);
 const [print,setPrint]=useState<Print|null>(null);
 const who=useStaffNames();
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
   <p style={{overflowWrap:"anywhere"}}>{t.proposedBy}: {view.pending.mine?t.mine:who(view.pending.proposedBy)} · {showTime(view.pending.proposedAt)}</p>
   <dl>{facts(view.pending.settings).map(([k,v],i)=><div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
   {view.pending.mine?<p>{t.otherApproves}</p>:<><button type="button" disabled={busy} onClick={()=>void decide(view.pending!.version,true)}><Check aria-hidden="true"/>{t.approveSettings}</button>{" "}
    <button type="button" className={actions.secondary} disabled={busy} onClick={()=>void decide(view.pending!.version,false)}><X aria-hidden="true"/>{t.reject}</button></>}</section>}
  <form className="form-stack" key={view.version} onSubmit={e=>{e.preventDefault();void save();}}><fieldset className="form-section" disabled={busy}><legend>{t.settings}</legend>
   <CheckField lang={locale} label={t.allowNative} checked={draft.nativeProvider} onChange={v=>set({nativeProvider:v})}/>
   <CheckField lang={locale} label={t.allowExternal} checked={draft.externalProvider} onChange={v=>set({externalProvider:v})}/>
   <Field label={t.keyDaysMax} lang={locale}><input type="number" required min={1} max={365} step={1} inputMode="numeric" value={draft.keyDaysMax} onChange={e=>set({keyDaysMax:Number(e.target.value)})}/></Field>
   <Codes lang={locale} label={t.operativeCodes} value={draft.operativePrivileges} onChange={v=>set({operativePrivileges:v})}/>
   <Codes lang={locale} label={t.keyReasonCodes} value={draft.keyRevocationReasons??[...KEY_REASONS]} onChange={v=>set({keyRevocationReasons:v})}/>
   <Codes lang={locale} label={t.signatureReasonCodes} value={draft.signatureRevocationReasons??[...SIGNATURE_REASONS]} onChange={v=>set({signatureRevocationReasons:v})}/>
   <Field label={t.summaryTitles} lang={locale}><textarea rows={3} maxLength={900} value={(draft.dischargeSummaryTitles??["Discharge summary","Résumé de sortie"]).join(NL)}
    onChange={e=>set({dischargeSummaryTitles:e.target.value.split(NL).map(x=>x.trim()).filter(Boolean)})}/></Field>
   <h3>{t.rules}</h3><p>{t.codesHelp}</p>
   {draft.documentRules.map((r,i)=><fieldset className="form-section field-wide" data-columns="2" key={r.templateRef??"all"}><legend>{name(r)}</legend>
    <Codes lang={locale} label={t.authorCodes} value={r.authorPrivileges} onChange={v=>rule(i,{authorPrivileges:v})}/>
    <Codes lang={locale} label={t.counterCodes} value={r.countersignPrivileges} onChange={v=>rule(i,{countersignPrivileges:v})}/>
    <Field label={t.counterCount} lang={locale}><input type="number" required min={0} max={5} step={1} inputMode="numeric" value={r.countersignatures} onChange={e=>rule(i,{countersignatures:Number(e.target.value)})}/></Field>
    {r.templateRef!==null&&<button type="button" className={actions.secondary} onClick={()=>set({documentRules:draft.documentRules.filter((_,k)=>k!==i)})}><Trash2 aria-hidden="true"/>{t.removeRule}</button>}</fieldset>)}
   {(unused.length>0||!draft.documentRules.some(r=>r.templateRef===null))&&<Field label={t.addRule} lang={locale}><select value="" onChange={e=>{if(e.target.value)set({documentRules:[...draft.documentRules,
     {templateRef:e.target.value==="all"?null:e.target.value,authorPrivileges:[],countersignPrivileges:[],countersignatures:0}]});}}><option value="">{t.select}</option>
     {!draft.documentRules.some(r=>r.templateRef===null)&&<option value="all">{t.ruleAll}</option>}{unused.map(x=><option key={x.templateRef} value={x.templateRef}>{x.title}</option>)}</select></Field>}
   <FormActions primary={t.proposeSettings} busyLabel={t.busy} busy={busy} icon={<Send aria-hidden="true"/>}/></fieldset></form>
  <form className="form-stack" onSubmit={e=>{e.preventDefault();void savePrint();}}><fieldset className="form-section" data-columns="2" disabled={busy}>
   <legend>{t.branding}</legend><p className="form-note field-wide">{t.brandingHelp}</p>
   {BRAND.map(k=><Field key={k} label={t["b_"+k]} lang={locale}><textarea rows={2} maxLength={300} value={print.branding[k]} onChange={e=>setPrint({...print,branding:{...print.branding,[k]:e.target.value}})}/></Field>)}
   <Field label={t.reopenMinutes} lang={locale}><input type="number" required min={1} max={60} step={1} inputMode="numeric" value={print.reopenMinutes} onChange={e=>setPrint({...print,reopenMinutes:Number(e.target.value)})}/></Field>
   <FormActions primary={t.saveSettings} busyLabel={t.busy} busy={busy} icon={<Save aria-hidden="true"/>}/></fieldset></form>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
 </section>;
}
