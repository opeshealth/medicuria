"use client";
import {RefreshCw,Save} from "lucide-react";
import {useCallback,useEffect,useId,useRef,useState} from "react";
import {parseCodes,readSettings,saveSetting,showCodes,type Code,type Setting,type SettingsView} from "../../lib/settings/client";
import styles from "./settings.module.css";

type Lang="en"|"fr";
const TEXT={
 en:{title:"Hospital settings",intro:"Each change applies to this hospital at once and is recorded with your name and reason.",loading:"Loading settings",
  retry:"Try again",unavailable:"Settings are not available now.",denied:"Your role cannot view these settings.",readOnly:"Your role can view these settings, not change them.",
  shipped:"Default",range:"Allowed",list:"One entry per line: CODE | English | French",locked:"These codes must stay",reason:"Reason for the change (5 to 300 characters)",
  save:"Save",saved:"Saved.",invalid:"Check the value and the reason.",stale:"Another person changed this setting. The latest value is shown; check it and save again.",
  order:"The warning or first value must not be higher than the critical or longest value.",failed:"Not saved. You can try again."},
 fr:{title:"Paramètres de l'hôpital",intro:"Chaque modification s'applique aussitôt à cet hôpital et est enregistrée avec votre nom et le motif.",loading:"Chargement des paramètres",
  retry:"Réessayer",unavailable:"Les paramètres ne sont pas disponibles.",denied:"Votre rôle ne permet pas de voir ces paramètres.",readOnly:"Votre rôle permet de voir ces paramètres, pas de les modifier.",
  shipped:"Valeur par défaut",range:"Autorisé",list:"Une entrée par ligne : CODE | anglais | français",locked:"Ces codes doivent rester",reason:"Motif de la modification (5 à 300 caractères)",
  save:"Enregistrer",saved:"Enregistré.",invalid:"Vérifiez la valeur et le motif.",stale:"Une autre personne a modifié ce paramètre. La dernière valeur est affichée ; vérifiez-la puis enregistrez.",
  order:"La valeur d'alerte ou la première valeur ne doit pas dépasser la valeur critique ou maximale.",failed:"Non enregistré. Vous pouvez réessayer."}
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
  {problem==="denied"&&<p role="alert">{t.denied}</p>}
  {problem==="unavailable"&&<p role="alert">{t.unavailable} <button type="button" onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.retry}</button></p>}
  {!problem&&!view&&<p role="status">{t.loading}…</p>}
  {!problem&&view&&<>
   {!view.canEdit&&<p className={styles.hint}>{t.readOnly}</p>}
   {view.settings.map(s=><Row key={s.key+"@"+s.version} base={base} lang={lang} setting={s} canEdit={view.canEdit} onView={setView} reload={load}
    notice={notes[s.key]??""} setNotice={n=>setNotes(o=>({...o,[s.key]:n}))}/>)}
  </>}
 </details>;
}
function shown(value:number|Code[],lang:Lang){return typeof value==="number"?String(value):value.map(x=>x[lang]).join(", ");}
function Row({base,lang,setting:s,canEdit,onView,reload,notice,setNotice}:{base:string;lang:Lang;setting:Setting;canEdit:boolean;onView:(v:SettingsView)=>void;reload:()=>Promise<void>;notice:string;setNotice:(n:string)=>void}){
 const t=TEXT[lang];const id=useId();
 const initial=typeof s.value==="number"?String(s.value):showCodes(s.value);
 const [draft,setDraft]=useState(initial);const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);
 const attempt=useRef<{content:string;id:string}|null>(null);
 const label=lang==="fr"?s.labelFr:s.labelEn;
 const value=s.type==="INTEGER"?(/^\d{1,9}$/.test(draft.trim())?Number(draft):null):parseCodes(draft);
 const valid=value!==null&&(typeof value==="number"?value>=s.min&&value<=s.max:
  value.every(x=>x.code.length>=s.min&&x.code.length<=s.max)&&s.locked.every(c=>value.some(x=>x.code===c)))&&reason.trim().length>=5;
 const save=async()=>{
  if(value===null||!valid){setNotice(t.invalid);return;}
  const content=JSON.stringify([value,s.version,reason.trim()]);
  if(attempt.current?.content!==content)attempt.current={content,id:crypto.randomUUID()};
  setBusy(true);setNotice("");
  const r=await saveSetting(base,s.key,value,s.version,reason.trim(),attempt.current.id);
  setBusy(false);
  if(r.ok){setNotice(t.saved);onView(r.view);return;}
  if(r.code==="stale_version"){setNotice(t.stale);await reload();return;}
  setNotice(r.code==="setting_order_invalid"?t.order:r.code==="invalid_setting_value"?t.invalid:r.status===403?t.readOnly:t.failed);
 };
 return <div className={styles.row}>
  <label htmlFor={id}>{label}
   {s.type==="INTEGER"
    ?<input id={id} inputMode="numeric" value={draft} disabled={!canEdit||busy} aria-describedby={id+"-h"} onChange={e=>setDraft(e.target.value)}/>
    :<textarea id={id} rows={Math.min(10,draft.split("\n").length+1)} value={draft} disabled={!canEdit||busy} aria-describedby={id+"-h"} onChange={e=>setDraft(e.target.value)}/>}
  </label>
  <p className={styles.hint} id={id+"-h"}>{t.shipped}: {shown(s.default,lang)}.{" "}
   {s.type==="INTEGER"?t.range+": "+s.min+" – "+s.max+".":t.list+"."+(s.locked.length?" "+t.locked+": "+s.locked.join(", ")+".":"")}</p>
  {canEdit&&draft!==initial&&<>
   <label htmlFor={id+"-r"}>{t.reason}<input id={id+"-r"} value={reason} maxLength={300} disabled={busy} onChange={e=>setReason(e.target.value)}/></label>
   <button type="button" disabled={busy||!valid} aria-label={t.save+": "+label} onClick={()=>void save()}><Save aria-hidden="true"/>{t.save}</button>
  </>}
  <p className={styles.notice} role="status" aria-live="polite">{notice}</p>
 </div>;
}
