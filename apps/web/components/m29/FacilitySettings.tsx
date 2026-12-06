"use client";
import {Check,Save,Send,Trash2} from "lucide-react";
import {screens,screenPath,screenLabel,moduleLabel,specificationLabel,permissionLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {programmePageReference,programmeDisplayText} from "../../lib/programmes/pages";
import {useCallback,useEffect,useRef,useState} from "react";
import type {FormEvent} from "react";
import Link from "next/link";
import styles from "../../app/workforce/operations/operations.module.css";
import {call,csrf,OperationsError} from "../../lib/m29/api";
import register from "../../lib/m29/facility-settings.json";
import {TEXT,changedAt,changedBy,describe,limits,proposal,reviewState,rowsOf,valueAt} from "../../lib/m29/facility-settings";
import type {Profile,ProfileChange,ProfileValues,Setting} from "../../lib/m29/facility-settings";
import type {Locale} from "../../lib/m29/hierarchy";
import {Seal} from "../brand/Brand";
import {showTime} from "../../lib/facility-profile";
import {CheckField,Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit";
import actions from "../shared-pickers/actions.module.css";

const SETTINGS=register as unknown as Setting[];
const CHOICES:Partial<Record<keyof ProfileValues,string[]>>={defaultLanguage:["en","fr"],dateFormat:["DD/MM/YYYY","MM/DD/YYYY","YYYY-MM-DD"],timeFormat:["24H","12H"]};
const PROFILE_FIELDS=["hospitalName","defaultCurrency","defaultLanguage","dateFormat","timeFormat","address","phone","email","city"] as const;
const LENGTH:Record<string,number>={hospitalName:160,defaultCurrency:3,address:400,phone:40,email:160,city:60};
/** Staff identifiers and raw timestamps are not shown to staff. */
const person=(v:string|null|undefined,locale:Locale)=>!v?"":/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(v)?(locale==="fr"?"Membre du personnel":"Staff member"):v;
const stamp=(v:string|null|undefined)=>!v?"":/^\d{4}-\d{2}-\d{2}T/.test(v)&&!Number.isNaN(Date.parse(v))?showTime(v):v;
const problem=(status:number,t:{denied:string;failed:string;unavailable:string})=>status===401||status===403?t.denied:status>=400&&status<500?t.failed:t.unavailable;

/** M29-S01: shared hospital profile and the register of every module's settings. Authorization is decided by each owner service. */
export function FacilitySettings({locale}:{locale:Locale}){
 const t=TEXT[locale];
 const [filter,setFilter]=useState("");
 const q=filter.trim().toLowerCase();
 const rows=SETTINGS.filter(s=>!s.key.startsWith("m29.facilityProfile.")&&(!q||(s.key+" "+s.labelEn+" "+s.labelFr).toLowerCase().includes(q)));
 return <section className={styles.opsPanel} aria-labelledby="m29-settings-heading">
  <h2 id="m29-settings-heading">{t.title}</h2>
  <p>{t.intro}</p>
  <ProfileForm locale={locale}/>
  <h3>{t.modules}</h3>
  <label className={styles.opsField}><span>{t.filter}</span><input type="search" value={filter} maxLength={80} autoComplete="off" onChange={e=>setFilter(e.target.value)}/></label>
  <ul className={styles.opsRecords}>{rows.map(s=><li key={s.key}><SettingRow s={s} locale={locale}/></li>)}</ul>
 </section>;
}

function ProfileForm({locale}:{locale:Locale}){
 const t=TEXT[locale];
 const [profile,setProfile]=useState<Profile|null>(null);
 const [values,setValues]=useState<ProfileValues|null>(null);
 const [history,setHistory]=useState<ProfileChange[]>([]);
 const [reason,setReason]=useState("");
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [historyFailed,setHistoryFailed]=useState(false);
 const command=useRef({content:"",id:""});
 const load=useCallback(async()=>{
  try{const p=await call<Profile>("M29/facility-profile");setProfile(p);setValues(p.values);}
  catch(e){setNotice(problem(e instanceof OperationsError?e.status:0,TEXT[locale]));return;}
  try{setHistory(await call<ProfileChange[]>("M29/facility-profile/history"));setHistoryFailed(false);}catch{setHistory([]);setHistoryFailed(true);}
 },[locale]);
 useEffect(()=>{void load();},[load]);
 const set=(name:keyof ProfileValues,value:string)=>setValues(old=>old&&{...old,[name]:value===""?null:value});
 const pickLogo=async(file?:File)=>{
  if(!file)return;
  if(!["image/png","image/jpeg"].includes(file.type)||file.size>18000){setNotice(t.logoBad);return;}
  const bytes=new Uint8Array(await file.arrayBuffer());
  let binary="";bytes.forEach(b=>{binary+=String.fromCharCode(b);});
  setNotice("");setValues(old=>old&&{...old,logoMediaType:file.type,logoBase64:btoa(binary)});
 };
 const pickSeal=async(file?:File)=>{
  if(!file)return;
  // PNG only: it is the format that keeps a transparent background. The service checks the file again.
  if(file.type!=="image/png"||file.size>64000){setNotice(t.sealBad);return;}
  const bytes=new Uint8Array(await file.arrayBuffer());
  let binary="";bytes.forEach(b=>{binary+=String.fromCharCode(b);});
  setNotice("");setValues(old=>old&&{...old,sealMediaType:"image/png",sealBase64:btoa(binary)});
 };
 const save=async(e:FormEvent)=>{
  e.preventDefault();
  if(!profile||!values)return;
  const content=JSON.stringify([profile.version,reason,values]);
  if(command.current.content!==content)command.current={content,id:crypto.randomUUID()};
  setBusy(true);setNotice("");
  try{
   await call<Profile>("M29/facility-profile",{method:"PUT",body:{expectedVersion:profile.version,commandId:command.current.id,reason:reason.trim(),values}});
   setReason("");await load();setNotice(t.saved);
  }catch(err){
   if(err instanceof OperationsError&&err.message==="stale_version"){await load();setNotice(t.stale);}
   else setNotice(problem(err instanceof OperationsError?err.status:0,t));
  }finally{setBusy(false);}
 };
 return <>
  <h3>{t.profile}</h3>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
  {profile&&values&&<form className="form-stack" noValidate onSubmit={save}>
   {!profile.configured?<p>{t.notConfigured}</p>:<p>{t.version} {profile.version} · {t.by} {person(profile.changedBy,locale)} · {t.at} {stamp(profile.changedAt)}</p>}
   <RequiredNote lang={locale}/>
   <FormSection legend={t.profile} columns={2}>
    {PROFILE_FIELDS.map(name=><Field key={name} lang={locale} label={t[name]} required={name==="hospitalName"||name==="defaultCurrency"} wide={name==="address"}>
     {CHOICES[name]?<select value={values[name]??""} onChange={e=>set(name,e.target.value)}>{CHOICES[name]!.map(o=><option key={o} value={o}>{name==="defaultLanguage"?(o==="fr"?"Français":"English"):o}</option>)}</select>:
      <input value={values[name]??""} maxLength={LENGTH[name]} autoComplete="off" type={name==="email"?"email":"text"}
       onChange={e=>set(name,name==="defaultCurrency"?e.target.value.toUpperCase():e.target.value)}/>}
    </Field>)}
   </FormSection>
   <FormSection legend={t.logo+" · "+t.seal} columns={2}>
    <div className="field">
     <Field lang={locale} label={t.logo}><input type="file" accept="image/png,image/jpeg" onChange={e=>void pickLogo(e.target.files?.[0])}/></Field>
     {values.logoBase64&&values.logoMediaType&&<>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={"data:"+values.logoMediaType+";base64,"+values.logoBase64} alt={t.logo} style={{maxHeight:64,maxWidth:"100%",objectFit:"contain",alignSelf:"flex-start"}}/>
      <button type="button" className={actions.secondary} onClick={()=>setValues({...values,logoMediaType:null,logoBase64:null})}><Trash2 aria-hidden="true"/>{t.removeLogo}</button></>}
    </div>
    <div className="field">
     <Field lang={locale} label={t.seal}><input type="file" accept="image/png" onChange={e=>void pickSeal(e.target.files?.[0])}/></Field>
     <div data-seal-preview={values.sealBase64?"uploaded":"default"}>
      <p>{values.sealBase64?t.sealPreview:t.sealDefault}</p>
      <Seal hospitalName={values.hospitalName} city={values.city} sealMediaType={values.sealMediaType} sealBase64={values.sealBase64} size={132} id="settings-seal"/>
      {values.sealBase64&&<p><button type="button" className={actions.secondary} onClick={()=>setValues({...values,sealMediaType:null,sealBase64:null})}><Trash2 aria-hidden="true"/>{t.removeSeal}</button></p>}
     </div>
    </div>
    <Field lang={locale} label={t.reason} required wide><input value={reason} minLength={3} maxLength={200} onChange={e=>setReason(e.target.value)}/></Field>
   </FormSection>
   <FormActions primary={t.save} primaryClassName={styles.opsPrimary} icon={<Save aria-hidden="true"/>} busy={busy} disabled={reason.trim().length<3||!(values.hospitalName??"").trim()||!(values.defaultCurrency??"").trim()}/>
  </form>}
  {historyFailed&&<p role="status">{t.history}: {t.unavailable}</p>}
  {history.length>0&&<details><summary>{t.history}</summary><div className={styles.opsTableWrap} role="region" aria-label={t.history} tabIndex={0}><table className={styles.opsTable}>
   <thead><tr><th scope="col">{t.version}</th><th scope="col">{t.fields}</th><th scope="col">{t.reason}</th><th scope="col">{t.by}</th><th scope="col">{t.at}</th></tr></thead>
   <tbody>{history.map(h=><tr key={h.version}><td>{h.version}</td><td>{h.changedFields.join(", ")}</td><td>{h.reason}</td><td>{person(h.changedBy,locale)}</td><td>{stamp(h.changedAt)}</td></tr>)}</tbody></table></div></details>}
 </>;
}

async function send(path:string,body:unknown,key:string){
 const res=await fetch(path,{method:"POST",credentials:"same-origin",cache:"no-store",
  headers:{"Accept":"application/json","Content-Type":"application/json","x-synq-ops-csrf":csrf(),"Idempotency-Key":key},body:JSON.stringify(body)});
 return res.status;
}

function SettingRow({s,locale}:{s:Setting;locale:Locale}){
 const t=TEXT[locale];
 const [open,setOpen]=useState(false);
 const [data,setData]=useState<unknown>(undefined);
 const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!s.web.read)return;
  try{
   const res=await fetch(s.web.read,{credentials:"same-origin",cache:"no-store",headers:{"Accept":"application/json"}});
   if(!res.ok){setNotice(problem(res.status>=500?0:res.status===401||res.status===403?res.status:0,t));return;}
   setData(await res.json());
  }catch{setNotice(t.unavailable);}
 },[s,t]);
 const toggle=()=>{setOpen(!open);if(!open){setNotice("");void load();}};
 const decide=async(row:Record<string,unknown>)=>{
  const d=s.web.decision!;
  const status=await send(d.path.replace("{id}",encodeURIComponent(String(row[d.idField]))),{},crypto.randomUUID()).catch(()=>0);
  if(status>=200&&status<300){setNotice(t.saved);await load();}else setNotice(problem(status,t));
 };
 const label=programmeDisplayText(locale==="fr"?s.labelFr:s.labelEn,locale),gap=locale==="fr"?s.gapFr:s.gapEn;
 const owner=screens.some(screen=>screen.id===s.screenId)?{href:screenPath(s.screenId),label:screenLabel(s.screenId,locale)}:programmePageReference(s.screenId,locale);
 const areaName=s.module==="PROGRAMMES"?(locale==="fr"?"Programmes de santé":"Health programmes"):moduleLabel(s.module,locale);
 const rows=data===undefined?[]:s.web.valuePath?[{value:valueAt(data,s.web.valuePath)}]:rowsOf(data);
 const meta=(row:Record<string,unknown>)=>s.web.valuePath&&data&&typeof data==="object"?data as Record<string,unknown>:row;
 return <div>
  <button type="button" className={styles.opsRecord} aria-expanded={open} onClick={toggle}><strong>{label}</strong><small data-module-id={s.module}>{areaName}{s.state==="gap"?" · "+t.gap:""}</small></button>
  {open&&<div>
   <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
   {s.clinical&&<p>{t.clinical}</p>}
   {gap&&<p>{programmeDisplayText(gap,locale)}</p>}
   <dl className={styles.opsDetails}>
    <div><dt>{t.standard}</dt><dd>{s.type==="secret"?t.notReported:describe(s.default,{...t,notSet:t.none})}</dd></div>
    <div><dt>{t.allowed}</dt><dd>{limits(s)||t.ownerOnly}</dd></div>
    <div><dt>{t.permission}</dt><dd>{permissionLabel(s.permission,s.module,locale)}</dd></div>
    <div><dt>{t.basis}</dt><dd lang="en">{programmeDisplayText(s.basis,"en")}</dd></div>
    <div><dt>{t.owner}</dt><dd>{owner?<Link data-screen-id={s.screenId} href={owner.href}>{owner.label}</Link>:<span>{t.ownerOnly}</span>}</dd></div>
   </dl>
   {s.web.read?data!==undefined&&(rows.length===0?<p>{t.current}: {t.empty}</p>:<div className={styles.opsTableWrap} role="region" aria-label={t.current} tabIndex={0}><table className={styles.opsTable}>
    <thead><tr><th scope="col">{t.current}</th><th scope="col">{t.state}</th><th scope="col">{t.by}</th><th scope="col">{t.at}</th></tr></thead>
    <tbody>{rows.slice(0,50).map((row,i)=><tr key={i}><td>{s.type==="secret"?describe(row.value,t,"secret"):describe(s.web.valuePath?row.value:row,t)}</td><td>{reviewState(meta(row))||t.notReported}</td><td>{person(changedBy(meta(row)),locale)||t.notReported}</td><td>{stamp(changedAt(meta(row)))||t.notReported}
     {s.web.decision&&!s.clinical&&row[s.web.decision.statusField]===s.web.decision.statusValue&&<button type="button" onClick={()=>void decide(row)}><Check aria-hidden="true"/>{t.approve}</button>}</td></tr>)}</tbody>
   </table></div>):<p>{t.current}: {t.ownerOnly}</p>}
   {s.web.write&&<ProposalForm s={s} locale={locale} onSent={()=>void load()}/>}
  </div>}
 </div>;
}

function ProposalForm({s,locale,onSent}:{s:Setting;locale:Locale;onSent:()=>void}){
 const t=TEXT[locale],write=s.web.write!;
 const [input,setInput]=useState<Record<string,string|boolean>>({});
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const command=useRef({content:"",id:""});
 const label=(name:string)=>{const f=write.fields.find(x=>x.name===name)!;return locale==="fr"?f.labelFr:f.labelEn;};
 const submit=async(e:FormEvent)=>{
  e.preventDefault();
  const content=JSON.stringify(input);
  if(command.current.content!==content)command.current={content,id:crypto.randomUUID()};
  const made=proposal(write,input,command.current.id);
  if("bad" in made){setNotice(t.bad+" "+label(made.bad));return;}
  setBusy(true);
  const status=await send(write.path,made.body,command.current.id).catch(()=>0);
  setBusy(false);
  if(status>=200&&status<300){setInput({});command.current={content:"",id:""};setNotice(t.proposed);onSent();}else setNotice(problem(status,t));
 };
 return <form className="form-stack" noValidate onSubmit={submit}>
  {write.fields.some(f=>f.required)&&<RequiredNote lang={locale}/>}
  <FormSection legend={t.propose} columns={2}>
   {write.fields.map(f=>f.type==="boolean"?<CheckField key={f.name} lang={locale} label={label(f.name)} checked={input[f.name]===true} onChange={checked=>setInput({...input,[f.name]:checked})}/>:
    <Field key={f.name} lang={locale} label={label(f.name)} required={f.required} hint={f.type==="integer"?limits(f):undefined} wide={f.type==="json"}>
     {f.type==="select"?<select value={String(input[f.name]??"")} onChange={e=>setInput({...input,[f.name]:e.target.value})}><option value="">{t.choose}</option>{f.options!.map(o=><option key={o}>{o}</option>)}</select>:
      f.type==="json"?<textarea rows={5} value={String(input[f.name]??"")} onChange={e=>setInput({...input,[f.name]:e.target.value})}/>:
      <input inputMode={f.type==="integer"?"numeric":undefined} maxLength={f.type==="text"?f.max:undefined} value={String(input[f.name]??"")} autoComplete="off" onChange={e=>setInput({...input,[f.name]:e.target.value})}/>}
    </Field>)}
  </FormSection>
  <FormActions primary={t.propose} primaryClassName={styles.opsPrimary} icon={<Send aria-hidden="true"/>} busy={busy}/>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
 </form>;
}
