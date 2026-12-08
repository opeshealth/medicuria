"use client";
import {Plus,RefreshCw,Save,Trash2} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {checkedValue,codeRule,parseCodes,readSettings,saveSetting,showCodes,type Code,type Setting,type SettingsView,type Value} from "../../lib/settings/client";
import {Badge,ConfirmDialog,Field,FormActions,FormError,FormSection,StateMessage} from "../dashboards/kit";
import styles from "./settings.module.css";

type Lang="en"|"fr";
const TEXT={
 en:{title:"Hospital settings",intro:"Each change applies to this hospital at once and is recorded with your name and reason.",loading:"Loading settings",
  retry:"Try again",unavailable:"Settings are not available now.",denied:"Your role cannot view these settings.",readOnly:"Your role can view these settings, not change them.",
  shipped:"Default",range:"Allowed",list:"Codes use capital letters, digits and underscores. Both names are required.",locked:"These codes must stay",code:"Code",en:"Name in English",fr:"Name in French",add:"Add entry",remove:"Remove",entry:"Entry",
  badCode:"Use capital letters, digits or underscores, starting with a letter, with no duplicate.",badName:"Enter a name without the | sign.",badNumber:"Enter a whole number in the allowed range.",badReason:"Give a reason of at least 5 characters.",reason:"Reason for the change (5 to 300 characters)",
  save:"Save",saved:"Saved.",changed:"Changed, not saved",confirm:"Save this change?",confirmBody:"{name}: {from} → {to}. It applies to this hospital at once and is recorded with your name and reason.",cancel:"Cancel",invalid:"Check the value and the reason.",stale:"Another person changed this setting. The latest value is shown; check it and save again.",
  order:"The warning or first value must not be higher than the critical or longest value.",failed:"Not saved. You can try again.",
  ownCodes:"Codes as the hospital writes them: letters, digits, dots, underscores or hyphens. Both names are required.",badOwnCode:"Use the allowed characters only, with no duplicate.",
  badText:"Use at most {max} characters, in the form shown.",textRule:"At most {max} characters. Leave empty if not used.",badChoice:"Choose one of the options.",choose:"Choose",empty:"Not set"},
 fr:{title:"Paramètres de l'hôpital",intro:"Chaque modification s'applique aussitôt à cet hôpital et est enregistrée avec votre nom et le motif.",loading:"Chargement des paramètres",
  retry:"Réessayer",unavailable:"Les paramètres ne sont pas disponibles.",denied:"Votre rôle ne permet pas de voir ces paramètres.",readOnly:"Votre rôle permet de voir ces paramètres, pas de les modifier.",
  shipped:"Valeur par défaut",range:"Autorisé",list:"Les codes utilisent des majuscules, des chiffres et le tiret bas. Les deux noms sont obligatoires.",locked:"Ces codes doivent rester",code:"Code",en:"Nom en anglais",fr:"Nom en français",add:"Ajouter une entrée",remove:"Retirer",entry:"Entrée",
  badCode:"Utilisez des majuscules, des chiffres ou le tiret bas, en commençant par une lettre, sans doublon.",badName:"Saisissez un nom sans le signe |.",badNumber:"Saisissez un nombre entier dans la plage autorisée.",badReason:"Indiquez un motif d’au moins 5 caractères.",reason:"Motif de la modification (5 à 300 caractères)",
  save:"Enregistrer",saved:"Enregistré.",changed:"Modifié, non enregistré",confirm:"Enregistrer cette modification ?",confirmBody:"{name} : {from} → {to}. Elle s'applique aussitôt à cet hôpital et est enregistrée avec votre nom et le motif.",cancel:"Annuler",invalid:"Vérifiez la valeur et le motif.",stale:"Une autre personne a modifié ce paramètre. La dernière valeur est affichée ; vérifiez-la puis enregistrez.",
  order:"La valeur d'alerte ou la première valeur ne doit pas dépasser la valeur critique ou maximale.",failed:"Non enregistré. Vous pouvez réessayer.",
  ownCodes:"Codes tels que l'hôpital les écrit : lettres, chiffres, points, tirets bas ou tirets. Les deux noms sont obligatoires.",badOwnCode:"Utilisez uniquement les caractères autorisés, sans doublon.",
  badText:"Utilisez au plus {max} caractères, dans la forme indiquée.",textRule:"Au plus {max} caractères. Laissez vide si non utilisé.",badChoice:"Choisissez une des options.",choose:"Choisir",empty:"Non défini"}
} as const;

/** Settings of one module inside its own screen. The service decides who may read or change them. */
export function ModuleSettingsPanel({base,lang}:{base:string;lang:Lang}){
 const t=TEXT[lang];
 const [view,setView]=useState<SettingsView|null>(null);
 const [problem,setProblem]=useState<"denied"|"unavailable"|null>(null);
 const [open,setOpen]=useState(false);const [notes,setNotes]=useState<Record<string,string>>({});
 const load=useCallback(async()=>{
  setProblem(null);
  const r=await readSettings(base);
  if(r.ok)setView(r.view);else setProblem(r.status===401||r.status===403?"denied":"unavailable");
 },[base]);
 useEffect(()=>{if(open)void load();},[open,load]);
 return <details className={styles.panel} lang={lang} onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>{t.title}</summary>
  <p className={styles.hint}>{t.intro}</p>
  {problem==="denied"&&<StateMessage kind="denied" message={t.denied}/>}
  {problem==="unavailable"&&<StateMessage kind="error" message={t.unavailable} action={<button type="button" className="button-secondary" onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>}
  {!problem&&!view&&<StateMessage kind="loading" message={t.loading+"…"}/>}
  {!problem&&view&&<>
   {!view.canEdit&&<p className={styles.hint}>{t.readOnly}</p>}
   {view.settings.map(s=><Row key={s.key+"@"+s.version} base={base} lang={lang} setting={s} canEdit={view.canEdit} onView={setView} reload={load}
    notice={notes[s.key]??""} setNotice={n=>setNotes(o=>({...o,[s.key]:n}))}/>)}
  </>}
 </details>;
}
function shown(value:Value,lang:Lang){return typeof value==="number"?String(value):typeof value==="string"?(value||TEXT[lang].empty):value.length?value.map(x=>x[lang]).join(", "):TEXT[lang].empty;}
function Row({base,lang,setting:s,canEdit,onView,reload,notice,setNotice}:{base:string;lang:Lang;setting:Setting;canEdit:boolean;onView:(v:SettingsView)=>void;reload:()=>Promise<void>;notice:string;setNotice:(n:string)=>void}){
 const t=TEXT[lang];
 const list=s.type==="CODES";
 // A hospital's own list (its ward codes, for example) is written as the hospital writes it; a list of capital-letter codes is typed in capitals.
 const rule=codeRule(s),own=Boolean(s.pattern)&&s.pattern!.replace(/^\^|\$$/g,"")!=="[A-Z][A-Z0-9_]+",fewest=s.minEntries??1;
 const [number,setNumber]=useState(list?"":String(s.value));
 const [entries,setEntries]=useState<Code[]>(list?s.value as Code[]:[]);
 const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);const [tried,setTried]=useState(false);const [asking,setAsking]=useState(false);
 const attempt=useRef<{content:string;id:string}|null>(null);
 const label=lang==="fr"?s.labelFr:s.labelEn;
 const dirty=list?showCodes(entries)!==showCodes(s.value as Code[]):number!==String(s.value);
 const value=list?parseCodes(showCodes(entries),rule,fewest===0):checkedValue(s,number);
 const codeError=(x:Code,i:number)=>!rule.test(x.code)||x.code.length<s.min||x.code.length>s.max||entries.findIndex(y=>y.code===x.code)!==i?(own?t.badOwnCode:t.badCode):null;
 const nameError=(name:string)=>!name.trim()||name.includes("|")||name.trim().length>80?t.badName:null;
 const valueOk=value!==null&&(!Array.isArray(value)||
  entries.every((x,i)=>!codeError(x,i)&&!nameError(x.en)&&!nameError(x.fr))&&s.locked.every(c=>value.some(x=>x.code===c)));
 const reasonOk=reason.trim().length>=5;
 const change=(i:number,part:Partial<Code>)=>setEntries(old=>old.map((x,n)=>n===i?{...x,...part}:x));
 const ask=()=>{
  setTried(true);
  if(value===null||!valueOk||!reasonOk){setNotice(t.invalid);return;}
  setNotice("");setAsking(true);
 };
 const save=async()=>{
  setAsking(false);
  if(value===null||!valueOk||!reasonOk)return;
  const content=JSON.stringify([value,s.version,reason.trim()]);
  if(attempt.current?.content!==content)attempt.current={content,id:crypto.randomUUID()};
  setBusy(true);setNotice("");
  const r=await saveSetting(base,s.key,value,s.version,reason.trim(),attempt.current.id);
  setBusy(false);
  if(r.ok){setNotice(t.saved);onView(r.view);return;}
  if(r.code==="stale_version"){setNotice(t.stale);await reload();return;}
  setNotice(r.code==="setting_order_invalid"?t.order:r.code==="invalid_setting_value"?t.invalid:r.status===403?t.readOnly:t.failed);
 };
 const off=!canEdit||busy;
 const textRule=t.textRule.replace("{max}",String(s.max));
 const rules=list?(own?t.ownCodes:t.list)+(s.locked.length?" "+t.locked+": "+s.locked.join(", ")+".":""):s.type==="TEXT"?textRule:s.type==="CHOICE"?t.range+": "+(s.options??[]).join(", ")+".":t.range+": "+s.min+" – "+s.max+".";
 const standard=t.shipped+": "+shown(s.default,lang)+". "+rules;
 const saved=notice===t.saved||notice===t.stale;
 return <form className={"form-stack "+styles.row} noValidate onSubmit={e=>{e.preventDefault();ask();}}>
  <FormSection legend={label} note={standard}>
   {s.type==="INTEGER"&&<Field label={label} lang={lang} required hint={t.range+": "+s.min+" – "+s.max} error={tried&&!valueOk?t.badNumber:null}>
    <input type="text" inputMode="numeric" autoComplete="off" value={number} disabled={off} onChange={e=>setNumber(e.target.value)}/></Field>}
   {s.type==="TEXT"&&<Field label={label} lang={lang} hint={textRule} error={tried&&!valueOk?t.badText.replace("{max}",String(s.max)):null}>
    <input type="text" autoComplete="off" spellCheck={false} maxLength={s.max} value={number} disabled={off} onChange={e=>setNumber(e.target.value)}/></Field>}
   {s.type==="CHOICE"&&<Field label={label} lang={lang} required error={tried&&!valueOk?t.badChoice:null}>
    <select value={number} disabled={off} onChange={e=>setNumber(e.target.value)}>{!(s.options??[]).includes(number)&&<option value="">{t.choose}</option>}{(s.options??[]).map(o=><option key={o} value={o}>{o}</option>)}</select></Field>}
   {list&&entries.map((x,i)=><div key={i} className={styles.entry} role="group" aria-label={t.entry+" "+(i+1)}>
    <Field label={t.code} lang={lang} required error={tried?codeError(x,i):null}>
     <input value={x.code} maxLength={s.max} disabled={off} readOnly={s.locked.includes(x.code)&&(s.value as Code[]).some(y=>y.code===x.code)} autoComplete="off" spellCheck={false} onChange={e=>change(i,{code:own?e.target.value:e.target.value.toUpperCase()})}/></Field>
    <Field label={t.en} lang={lang} required error={tried?nameError(x.en):null}><input value={x.en} maxLength={80} disabled={off} onChange={e=>change(i,{en:e.target.value})}/></Field>
    <Field label={t.fr} lang={lang} required error={tried?nameError(x.fr):null}><input value={x.fr} maxLength={80} disabled={off} onChange={e=>change(i,{fr:e.target.value})}/></Field>
    {canEdit&&!s.locked.includes(x.code)&&<button type="button" className={"button-secondary "+styles.remove} disabled={busy||entries.length<=Math.max(fewest,0)} aria-label={t.remove+": "+(x.code||t.entry+" "+(i+1))} onClick={()=>setEntries(old=>old.filter((_,n)=>n!==i))}><Trash2 aria-hidden="true"/>{t.remove}</button>}
   </div>)}
   {list&&canEdit&&entries.length<40&&<button type="button" className={"button-secondary "+styles.add} disabled={busy} onClick={()=>setEntries(old=>[...old,{code:"",en:"",fr:""}])}><Plus aria-hidden="true"/>{t.add}</button>}
   {canEdit&&dirty&&<Field label={t.reason} lang={lang} required wide error={tried&&!reasonOk?t.badReason:null}>
    <input value={reason} maxLength={300} disabled={busy} onChange={e=>setReason(e.target.value)}/></Field>}
  </FormSection>
  <FormError message={notice&&!saved?notice:null}/>
  {canEdit&&dirty&&<Badge tone="warning">{t.changed}</Badge>}
  {canEdit&&dirty&&<FormActions primary={t.save} icon={<Save aria-hidden="true"/>} busy={busy}/>}
  <ConfirmDialog open={asking} lang={lang} tone="primary" title={t.confirm} confirmLabel={t.save} cancelLabel={t.cancel}
   message={t.confirmBody.replace("{name}",label).replace("{from}",shown(s.value,lang)).replace("{to}",list?shown(entries,lang):value===null||Array.isArray(value)?number:shown(value,lang))}
   onConfirm={()=>void save()} onCancel={()=>setAsking(false)}/>
  <p className={styles.notice} role="status" aria-live="polite">{saved?notice:""}</p>
 </form>;
}
