"use client";
// Administrator editor of the hospital areas (hospital settings, Organisation section). The service checks m29:settings_manage, the
// version, the reason and the limits again; one command id is kept per save intent and renewed only after a success or a change of input.
import {Eye,MapPin,Pencil,Plus,RefreshCw,Save,Trash2} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {csrfHeader} from "../../lib/clinical-bff";
import {call as hrCall} from "../../lib/hr/client";
import {uuidV4} from "../../lib/uuid";
import {KINDS,MAX_AREAS,codeFromName,firstProblem,readSettings,type Area,type AreaKind} from "../../lib/hospital-areas/areas.mjs";
import {Badge,Field,StateMessage} from "../dashboards/kit";
import {DetailPanel} from "../ui/DetailPanel";
import {AREAS_PATH,SETTINGS_PATH,getJson} from "./data";
import {TEXT,type Lang,type Text} from "./text";
import styles from "./hospital-areas.module.css";

type Option={id:string;label:string};
type Options={phase:"loading"|"ready"|"failed";items:Option[]};
const lower=(v:unknown)=>String(v??"").toLowerCase();

function useOptions(read:()=>Promise<Option[]|null>):[Options,()=>void]{
 const [state,setState]=useState<Options>({phase:"loading",items:[]});
 const [tick,setTick]=useState(0);
 useEffect(()=>{let live=true;setState({phase:"loading",items:[]});
  void read().then(items=>{if(live)setState(items?{phase:"ready",items}:{phase:"failed",items:[]});});
  return()=>{live=false;};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[tick]);
 return [state,useCallback(()=>setTick(n=>n+1),[])];
}
const readWards=async()=>{const r=await getJson<{wards?:{wardId?:unknown;name?:unknown;ward?:unknown}[]}>("/api/beds/proxy/occupancy");
 return r.ok&&Array.isArray(r.data.wards)?r.data.wards.map(w=>({id:lower(w.wardId),label:String(w.name||w.ward||"")})):null;};
const readPoints=async(lang:Lang)=>{const r=await getJson<{points?:{pointId?:unknown;nameEn?:unknown;nameFr?:unknown;active?:unknown}[]}>("/api/clinical/triage/consultation/points");
 return r.ok&&Array.isArray(r.data.points)?r.data.points.map(p=>({id:lower(p.pointId),label:String((lang==="fr"?p.nameFr:p.nameEn)??"")})):null;};
const readDepartments=async()=>{const r=await hrCall<{departments?:{id?:unknown;name?:unknown;code?:unknown}[]}>("GET","organisation");
 return r.ok&&Array.isArray(r.data.departments)?r.data.departments.map(d=>({id:lower(d.id),label:String(d.name||d.code||"")})):null;};

function LinkGroup({legend,options,selected,onChange,retry,disabled,t,lang}:{legend:string;options:Options;selected:string[];onChange:(ids:string[])=>void;retry:()=>void;disabled:boolean;t:Text;lang:Lang}){
 const unknown=selected.filter(id=>!options.items.some(o=>o.id===id));
 const toggle=(id:string,on:boolean)=>onChange(on?[...selected,id]:selected.filter(x=>x!==id));
 return <fieldset className={styles.linkGroup} disabled={disabled}>
  <legend>{legend}</legend>
  <p className={styles.note}>{t.linksHint}</p>
  {options.phase==="loading"&&<StateMessage kind="loading" lang={lang} message={t.loading}/>}
  {options.phase==="failed"&&<StateMessage kind="unavailable" lang={lang} message={t.listFailed} onRetry={retry} retryLabel={t.retry}/>}
  {options.phase==="ready"&&options.items.length===0&&<p className={styles.note}>{t.noneToLink}</p>}
  {options.items.map(o=><label key={o.id} className={styles.check}><input type="checkbox" checked={selected.includes(o.id)} onChange={e=>toggle(o.id,e.target.checked)}/>{o.label||o.id}</label>)}
  {options.phase!=="loading"&&unknown.map(id=><label key={id} className={styles.check}><input type="checkbox" checked onChange={()=>toggle(id,false)}/>{t.wardUnknown}</label>)}
 </fieldset>;
}

/** The hospital areas section of the hospital settings. */
export function HospitalAreasEditor({locale}:{locale:Lang}){
 const t=TEXT[locale];
 const [loaded,setLoaded]=useState<{phase:"loading"}|{phase:"failed";denied:boolean}|{phase:"ready";version:number;canEdit:boolean;saved:Set<string>}>({phase:"loading"});
 const [draft,setDraft]=useState<Area[]>([]);
 const [reason,setReason]=useState("");
 const [status,setStatus]=useState<{kind:"none"|"saving"|"saved"|"stale"|"refused"|"failed";problem?:string;index?:number}>({kind:"none"});
 const [dirty,setDirty]=useState(false);
 // The area being edited opens in front of the list, not as a form at the end of it.
 const [openIndex,setOpenIndex]=useState<number|null>(null);
 const command=useRef(uuidV4());
 const [wards,retryWards]=useOptions(readWards);
 const [points,retryPoints]=useOptions(()=>readPoints(locale));
 const [departments,retryDepartments]=useOptions(readDepartments);
 const load=useCallback(async()=>{
  setLoaded({phase:"loading"});
  const r=await getJson<unknown>(SETTINGS_PATH);
  const v=r.ok?readSettings(r.data):null;
  if(!v){setLoaded({phase:"failed",denied:!r.ok&&(r.status===401||r.status===403)});return;}
  setLoaded({phase:"ready",version:v.version,canEdit:v.canEdit,saved:new Set(v.areas.map(a=>a.code))});
  setDraft(v.areas);setDirty(false);setStatus({kind:"none"});setOpenIndex(null);command.current=uuidV4();
 },[]);
 useEffect(()=>{void load();},[load]);
 const edit=(next:Area[])=>{setDraft(next);setDirty(true);command.current=uuidV4();if(status.kind!=="saving")setStatus({kind:"none"});};
 const patch=(i:number,p:Partial<Area>)=>edit(draft.map((a,j)=>j===i?{...a,...p}:a));
 if(loaded.phase==="loading")return <section className={styles.editor} aria-labelledby="areas-editor"><h3 id="areas-editor">{t.editorTitle}</h3><StateMessage kind="loading" lang={locale} message={t.loading}/></section>;
 if(loaded.phase==="failed")return <section className={styles.editor} aria-labelledby="areas-editor"><h3 id="areas-editor">{t.editorTitle}</h3>
  {loaded.denied?<StateMessage kind="denied" lang={locale} message={t.cannotEdit}/>:<StateMessage kind="unavailable" lang={locale} message={t.failed} onRetry={()=>void load()} retryLabel={t.retry}/>}</section>;
 const canEdit=loaded.canEdit,busy=status.kind==="saving";
 const save=async()=>{
  const problem=firstProblem(draft);
  if(problem){setStatus({kind:"refused",problem:"problem_"+problem.field,index:problem.index});if(problem.index!==undefined&&problem.index<draft.length)setOpenIndex(problem.index);return;}
  const why=reason.trim();
  if(why.length<5||why.length>300){setStatus({kind:"refused",problem:"problem_reason"});return;}
  setStatus({kind:"saving"});
  try{
   const res=await fetch(AREAS_PATH,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
    headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
    body:JSON.stringify({areas:draft,expectedVersion:loaded.version,reason:why,commandId:command.current})});
   const body=await res.json().catch(()=>null);
   const v=res.ok?readSettings(body):null;
   if(v){setLoaded({phase:"ready",version:v.version,canEdit:v.canEdit,saved:new Set(v.areas.map(a=>a.code))});setDraft(v.areas);setDirty(false);setReason("");
    command.current=uuidV4();setStatus({kind:"saved"});return;}
   setStatus({kind:res.status===409?"stale":res.status===400?"refused":"failed"});
  }catch{setStatus({kind:"failed"});}
 };
 const message=status.kind==="saved"?t.saved:status.kind==="stale"?t.stale:status.kind==="refused"?(status.problem?t[status.problem as keyof Text]:t.refused)+(status.index!==undefined&&status.index<draft.length?" ("+t.areaN+" "+(status.index+1)+")":""):status.kind==="failed"?t.failed:status.kind==="saving"?t.saving:"";
 return <section className={styles.editor} aria-labelledby="areas-editor">
  <div className={styles.blockHead}><h3 id="areas-editor"><MapPin aria-hidden="true"/>{t.editorTitle}</h3>{dirty&&<Badge tone="warning">{t.unsaved}</Badge>}</div>
  <p className={styles.note}>{t.editorNote}</p>
  {!canEdit&&<StateMessage kind="denied" lang={locale} message={t.cannotEdit}/>}
  {draft.length===0&&<StateMessage kind="empty" lang={locale} message={t.empty}/>}
  {draft.map((a,i)=>{const bad=status.kind==="refused"&&status.index===i?status.problem:undefined;
   const name=(locale==="fr"?a.nameFr:a.nameEn)||(locale==="fr"?a.nameEn:a.nameFr)||t.unnamed;const kind=KINDS.find(k=>k.kind===a.kind);
   return <div key={i} className={styles.areaRow} data-inactive={!a.active||undefined}>
    <div className={styles.blockHead}><strong>{name}</strong><Badge tone={a.active?"good":undefined}>{a.active?t.active:t.inactive}</Badge>{bad&&<Badge tone="warning">{t.refused}</Badge>}</div>
    <p className={styles.note}>{kind?(locale==="fr"?kind.fr:kind.en):a.kind}{a.code?" · "+a.code:""} · {t.departments}: {a.departmentIds.length} · {t.points}: {a.pointIds.length} · {t.wards}: {a.wardIds.length}</p>
    <div className={styles.rowActions}>
     <button type="button" className="button-open" aria-haspopup="dialog" aria-label={(canEdit?t.edit:t.view)+": "+name} onClick={()=>setOpenIndex(i)}>{canEdit?<Pencil aria-hidden="true"/>:<Eye aria-hidden="true"/>}{canEdit?t.edit:t.view}</button>
     {canEdit&&<button type="button" className="button-secondary" disabled={busy} aria-label={t.remove+": "+name} onClick={()=>edit(draft.filter((_,j)=>j!==i))}><Trash2 aria-hidden="true"/>{t.remove}</button>}
    </div>
   </div>;})}
  {(()=>{const i=openIndex??-1,a=openIndex!==null?draft[openIndex]:undefined;
   const fixed=!!a&&loaded.saved.has(a.code);const bad=status.kind==="refused"&&status.index===i?status.problem:undefined;
   return <DetailPanel open={!!a} onClose={()=>setOpenIndex(null)} closeLabel={t.close} wide
    title={a?(locale==="fr"?a.nameFr:a.nameEn)||(locale==="fr"?a.nameEn:a.nameFr)||t.unnamed:t.editorTitle}>
   {a&&<fieldset className={styles.areaRow} data-inactive={!a.active||undefined} disabled={!canEdit||busy} aria-label={t.areaN+" "+(i+1)}>
    <div className={styles.fields}>
     <Field lang={locale} label={t.nameEn} required error={bad==="problem_nameEn"?t.problem_nameEn:null}>
      <input value={a.nameEn} maxLength={80} onChange={e=>patch(i,{nameEn:e.target.value,...(!fixed&&(!a.code||a.code===codeFromName(a.nameEn))?{code:codeFromName(e.target.value)}:{})})}/></Field>
     <Field lang={locale} label={t.nameFr} required error={bad==="problem_nameFr"?t.problem_nameFr:null}>
      <input value={a.nameFr} maxLength={80} onChange={e=>patch(i,{nameFr:e.target.value})}/></Field>
     <Field lang={locale} label={t.kind} required>
      <select value={a.kind} onChange={e=>patch(i,{kind:e.target.value as AreaKind})}>{KINDS.map(k=><option key={k.kind} value={k.kind}>{locale==="fr"?k.fr:k.en}</option>)}</select></Field>
     <Field lang={locale} label={t.code} required hint={t.codeHint} error={bad==="problem_code"?t.problem_code:null}>
      <input value={a.code} maxLength={32} readOnly={fixed} autoCapitalize="characters" spellCheck={false} onChange={e=>patch(i,{code:e.target.value.toUpperCase()})}/></Field>
    </div>
    <label className={styles.check}><input type="checkbox" checked={a.active} onChange={e=>patch(i,{active:e.target.checked})}/>{t.active}</label>
    <div className={styles.links}>
     <LinkGroup legend={t.departments} options={departments} selected={a.departmentIds} onChange={ids=>patch(i,{departmentIds:ids})} retry={retryDepartments} disabled={!canEdit||busy} t={t} lang={locale}/>
     <LinkGroup legend={t.points} options={points} selected={a.pointIds} onChange={ids=>patch(i,{pointIds:ids})} retry={retryPoints} disabled={!canEdit||busy} t={t} lang={locale}/>
     <LinkGroup legend={t.wards} options={wards} selected={a.wardIds} onChange={ids=>patch(i,{wardIds:ids})} retry={retryWards} disabled={!canEdit||busy} t={t} lang={locale}/>
    </div>
    {bad==="problem_links"&&<p className={styles.status} role="alert">{t.problem_links}</p>}
    <div className={styles.rowActions}><button type="button" className="button-secondary" onClick={()=>{edit(draft.filter((_,j)=>j!==i));setOpenIndex(null);}}><Trash2 aria-hidden="true"/>{t.remove}</button></div>
   </fieldset>}
   </DetailPanel>;})()}
  {canEdit&&<>
   <div className={styles.rowActions}><button type="button" className="button-secondary" disabled={busy||draft.length>=MAX_AREAS}
    onClick={()=>{edit([...draft,{code:"",kind:"OTHER",nameEn:"",nameFr:"",active:true,wardIds:[],pointIds:[],departmentIds:[]}]);setOpenIndex(draft.length);}}><Plus aria-hidden="true"/>{t.add}</button></div>
   <Field lang={locale} label={t.reason} required hint={t.reasonHint} error={status.kind==="refused"&&status.problem==="problem_reason"?t.problem_reason:null}>
    <textarea value={reason} maxLength={300} rows={2} disabled={busy} onChange={e=>{setReason(e.target.value);command.current=uuidV4();}}/></Field>
   <div className={styles.rowActions}>
    <button type="button" className="button-primary" disabled={busy||!dirty} onClick={()=>void save()}><Save aria-hidden="true"/>{busy?t.saving:t.save}</button>
    {status.kind==="stale"&&<button type="button" className="button-secondary" onClick={()=>void load()}><RefreshCw aria-hidden="true"/>{t.reload}</button>}
   </div>
  </>}
  <p className={styles.status} role="status" aria-live="polite">{message}</p>
 </section>;
}
