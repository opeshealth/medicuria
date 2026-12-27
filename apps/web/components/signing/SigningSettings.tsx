"use client";
import {Check,Plus,Save,Send,Trash2,X} from "lucide-react";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {clinical,operations} from "../../lib/signing/client";
import {choicesFrom,codeFromWords} from "../../lib/signing/codes";
import {mayRead} from "../../lib/app-shell/viewer-access";
import {useSigning,useStaffNames} from "./Signatures";
import actions from "../shared-pickers/actions.module.css";
import {CheckField,Field,FormActions} from "../dashboards/kit";
import {KEY_REASONS,SIGNATURE_REASONS,say} from "../../lib/signing/strings";
const NL=String.fromCharCode(10);

type Rule={templateRef:string|null;authorPrivileges:string[];countersignPrivileges:string[];countersignatures:number};
const BRAND=["nameEn","nameFr","address","contact","footerEn","footerFr"] as const;
type Settings={nativeProvider:boolean;externalProvider:boolean;keyDaysMax:number;operativePrivileges:string[];documentRules:Rule[];keyRevocationReasons?:string[]|null;signatureRevocationReasons?:string[]|null;dischargeSummaryTitles?:string[]|null};
type Print={branding:Record<typeof BRAND[number],string>;reopenMinutes:number};
type Pending={version:number;settings:Settings;mine:boolean;proposedBy:string;proposedAt:string};
type View={version:number;canEdit:boolean;configured:boolean;settings:Settings;pending:Pending|null;printVersion:number;print:Print;templates:{templateRef:string;title:string}[]};
/** Ticks by name. A name that is not in the list yet is written in words and added; the server checks each choice. fixed: this one always stays. */
function Choices({label,value,options,say,onChange,lang,max,fixed}:{label:string;value:string[];options:string[];say:(code:string)=>string;onChange:(v:string[])=>void;lang:"en"|"fr";max:number;fixed?:string}){
 const [typed,setTyped]=useState(""),code=codeFromWords(typed,max),w=ADD[lang];
 const add=()=>{if(!code)return;if(!value.includes(code))onChange([...value,code]);setTyped("");};
 return <fieldset className="form-section field-wide" data-columns="2"><legend>{label}</legend>
  {choicesFrom(say,options,value).map(c=><div className="field-check" key={c}><label><input type="checkbox" checked={value.includes(c)} disabled={c===fixed} onChange={e=>onChange(e.target.checked?[...value,c]:value.filter(x=>x!==c))}/><span>{say(c)}</span></label></div>)}
  <Field label={w.other} lang={lang} hint={w.hint}><input value={typed} maxLength={max} autoComplete="off" onChange={e=>setTyped(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();add();}}}/></Field>
  <div><button type="button" className={actions.secondary} disabled={!code} aria-label={w.add+": "+label} onClick={add}><Plus aria-hidden="true"/>{w.add}</button></div></fieldset>;
}
const ADD={en:{other:"Not in the list",hint:"Write its name, then add it.",add:"Add"},fr:{other:"Absent de la liste",hint:"Écrivez son nom, puis ajoutez-le.",add:"Ajouter"}};
/** The privileges people hold in the practitioner registry (the first 60 people, as on the registry page). Empty when the reader may not see the registry. */
async function registryPrivileges():Promise<string[]>{
 if(!mayRead("staffNames"))return [];
 try{
  const people=((await clinical<{practitioners?:{practitionerId:string}[]}>("practitioners/all")).practitioners??[]).slice(0,60),found:string[]=[];
  for(let i=0;i<people.length;i+=4)
   for(const d of await Promise.all(people.slice(i,i+4).map(p=>clinical<{privileges?:{privilegeCode:string}[]}>("practitioner/"+p.practitionerId).catch(()=>null))))found.push(...(d?.privileges??[]).map(x=>x.privilegeCode));
  return [...new Set(found)];
 }catch{return [];}
}
/** M31-S05, for the approving officer: who signs which document, countersignatures, provider and print branding of this facility. */
export function SigningSettings({onSaved}:{onSaved?:()=>void}={}){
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
 const [held,setHeld]=useState<string[]>([]),mayEdit=!!view?.canEdit;
 useEffect(()=>{if(!mayEdit)return;let live=true;void registryPrivileges().then(v=>{if(live)setHeld(v);});return()=>{live=false;};},[mayEdit]);
 if(!view||!draft||!print||!view.canEdit)return null;
 const set=(x:Partial<Settings>)=>setDraft({...draft,...x});
 const rule=(i:number,x:Partial<Rule>)=>set({documentRules:draft.documentRules.map((r,k)=>k===i?{...r,...x}:r)});
 const unused=view.templates.filter(x=>!draft.documentRules.some(r=>r.templateRef===x.templateRef));
 const name=(r:Rule)=>r.templateRef===null?t.ruleAll:view.templates.find(x=>x.templateRef===r.templateRef)?.title??r.templateRef;
 const save=async()=>{
  const body={expectedVersion:view.version,settings:draft};
  if(await run("settings"+JSON.stringify(body),commandId=>operations("M31/signing-settings",{...body,commandId}),t.settingsProposed)){await load();onSaved?.();}
 };
 const savePrint=async()=>{
  const body={expectedVersion:view.printVersion,settings:print};
  if(await run("print"+JSON.stringify(body),commandId=>operations("M31/print-settings",{...body,commandId}),t.settingsSaved)){await load();onSaved?.();}
 };
 const decide=async(version:number,approve:boolean)=>{
  const ok=await run("decide"+version+approve,commandId=>operations("M31/signing-settings/"+version+"/decision",{approve,commandId}),approve?t.settingsSaved:t.settingsRejected);await load();if(ok)onSaved?.();
 };
 const lang=locale==="fr"?"fr":"en",word=(c:string)=>say(t,c);
 // Every privilege this page knows: held in the registry, in force, or chosen in the draft.
 const used=(s:Settings)=>[...s.operativePrivileges,...s.documentRules.flatMap(r=>[...r.authorPrivileges,...r.countersignPrivileges])],privileges=[...held,...used(view.settings),...used(draft)];
 const list=(v:string[])=>v.map(word).join(", ")||t.nobody,yes=(v:boolean)=>v?t.allowed:t.notAllowed;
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
   <Choices lang={lang} max={64} options={privileges} say={word} label={t.operativeCodes} value={draft.operativePrivileges} onChange={v=>set({operativePrivileges:v})}/>
   <Choices lang={lang} max={40} options={[...KEY_REASONS]} fixed="KEY_COMPROMISE" say={word} label={t.keyReasonCodes} value={draft.keyRevocationReasons??[...KEY_REASONS]} onChange={v=>set({keyRevocationReasons:v})}/>
   <Choices lang={lang} max={40} options={[...SIGNATURE_REASONS]} say={word} label={t.signatureReasonCodes} value={draft.signatureRevocationReasons??[...SIGNATURE_REASONS]} onChange={v=>set({signatureRevocationReasons:v})}/>
   <Field label={t.summaryTitles} lang={locale}><textarea rows={3} maxLength={900} value={(draft.dischargeSummaryTitles??["Discharge summary","Résumé de sortie"]).join(NL)}
    onChange={e=>set({dischargeSummaryTitles:e.target.value.split(NL).map(x=>x.trim()).filter(Boolean)})}/></Field>
   <h3>{t.rules}</h3><p>{t.codesHelp}</p>
   {draft.documentRules.map((r,i)=><fieldset className="form-section field-wide" data-columns="2" key={r.templateRef??"all"}><legend>{name(r)}</legend>
    <Choices lang={lang} max={64} options={privileges} say={word} label={t.authorCodes} value={r.authorPrivileges} onChange={v=>rule(i,{authorPrivileges:v})}/>
    <Choices lang={lang} max={64} options={privileges} say={word} label={t.counterCodes} value={r.countersignPrivileges} onChange={v=>rule(i,{countersignPrivileges:v})}/>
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
