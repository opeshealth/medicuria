"use client";
import {useEffect,useMemo,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {FIELD_TYPES,blankDefinition,blankField,blankSection,linesOf,normalise,optionLines,parseLines,parseOptions,problems} from "../../lib/m31/template-designer";
import type {Definition,FieldType,Item,Section,StoredDefinition,TemplateField} from "../../lib/m31/template-designer";
import {OperationsError,TemplateFrame,TemplateList,call,message,useLocale,useTemplates} from "./TemplateFrame";

/** M31-S02: structured template designer. Digests and the storage reference are computed by the server on save. */
export function TemplateDesigner({name,nameFr}:{name:string;nameFr:string}){
 const {locale,setLocale,t}=useLocale();
 const {state,notice,setNotice,items,load}=useTemplates();
 const [selected,setSelected]=useState<Item|null>(null);
 const [definition,setDefinition]=useState<Definition>(blankDefinition());
 const [stored,setStored]=useState<StoredDefinition|null>(null);
 const [title,setTitle]=useState("");
 const [busy,setBusy]=useState(false);
 const issues=useMemo(()=>problems(definition),[definition]);
 const editable=selected?.status==="DRAFT";
 const open=async(item:Item)=>{
  setSelected(item);setStored(null);setNotice("");
  try{const found=await call<StoredDefinition>("M31/templates/"+item.id+"/definition");setStored(found);setDefinition(found.definition);}
  catch(e){if(e instanceof OperationsError&&e.status===404)setDefinition(blankDefinition());else setNotice(message(e));}
 };
 useEffect(()=>{setSelected(old=>old?items.find(i=>i.id===old.id)||null:null);},[items]);
 const updateSection=(i:number,patch:Partial<Section>)=>setDefinition(d=>({...d,sections:d.sections.map((s,x)=>x===i?{...s,...patch}:s)}));
 const updateField=(i:number,j:number,patch:Partial<TemplateField>)=>setDefinition(d=>({...d,sections:d.sections.map((s,x)=>x!==i?s:{...s,fields:s.fields.map((f,y)=>y===j?{...f,...patch}:f)})}));
 const create=async()=>{
  setBusy(true);setNotice("");
  try{const item=await call<Item>("M31/items",{method:"POST",body:{recordType:"TEMPLATE",fields:{title:title.trim()},commandId:crypto.randomUUID()}});
   setTitle("");await load();await open(item);}
  catch(e){setNotice(t.failed+message(e));}finally{setBusy(false);}
 };
 const save=async()=>{
  if(!selected||!editable||issues.length)return;
  setBusy(true);setNotice("");
  try{await call("M31/templates/"+selected.id+"/definition",{method:"POST",body:{definition:normalise(definition),expectedVersion:selected.version,commandId:crypto.randomUUID()}});
   await load();
   const found=await call<StoredDefinition>("M31/templates/"+selected.id+"/definition");setStored(found);
   setNotice(t.saved);
  }catch(e){setNotice(t.failed+message(e));}finally{setBusy(false);}
 };
 const input=(label:string,value:string,change:(v:string)=>void,extra?:{id?:string;max?:number})=>
  <label className={styles.opsField}><span>{label}</span><input type="text" value={value} maxLength={extra?.max||200} autoComplete="off" disabled={!editable} onChange={e=>change(e.target.value)}/></label>;
 return <TemplateFrame screenId="M31-S02" name={name} nameFr={nameFr} locale={locale} setLocale={setLocale} t={t} state={state} notice={notice} onRefresh={load}>
  <div className={styles.opsColumns}>
   <div>
    <TemplateList items={items} selected={selected?.id||null} onSelect={open} empty={t.none} title={t.templates}/>
    <section className={styles.opsPanel} aria-label={t.create}>
     <label className={styles.opsField}><span>{t.newTemplate}</span><input type="text" value={title} maxLength={200} autoComplete="off" onChange={e=>setTitle(e.target.value)}/></label>
     <button type="button" disabled={busy||!title.trim()} onClick={create}>{t.create}</button>
    </section>
   </div>
   <section className={styles.opsPanel} aria-label={t.sections}>
    {!selected?<p>{t.select}</p>:<>
     {!editable&&<p role="status">{t.notDraft}</p>}
     <div className={styles.opsFields}>
      {input(t.schema,definition.schemaVersion,v=>setDefinition(d=>({...d,schemaVersion:v})),{max:64})}
      <label className={styles.opsField}><span>{t.columns}</span>
       <select value={definition.layout?.columns||1} disabled={!editable} onChange={e=>setDefinition(d=>({...d,layout:{columns:Number(e.target.value) as 1|2}}))}><option value={1}>1</option><option value={2}>2</option></select></label>
     </div>
     {definition.sections.map((s,i)=><fieldset key={i} className={styles.opsPanel}>
      <legend>{t.sections} {i+1}</legend>
      <div className={styles.opsFields}>
       {input(t.sectionKey,s.key,v=>updateSection(i,{key:v}),{max:64})}
       {input(t.titleEn,s.title.en,v=>updateSection(i,{title:{...s.title,en:v}}))}
       {input(t.titleFr,s.title.fr,v=>updateSection(i,{title:{...s.title,fr:v}}))}
      </div>
      {s.fields.map((f,j)=><fieldset key={j}>
       <legend>{t.fields} {j+1}</legend>
       <div className={styles.opsFields}>
        {input(t.fieldKey,f.key,v=>updateField(i,j,{key:v}),{max:64})}
        <label className={styles.opsField}><span>{t.type}</span><select value={f.type} disabled={!editable} onChange={e=>updateField(i,j,{type:e.target.value as FieldType})}>{FIELD_TYPES.map(x=><option key={x}>{x}</option>)}</select></label>
        {input(t.labelEn,f.label.en,v=>updateField(i,j,{label:{...f.label,en:v}}))}
        {input(t.labelFr,f.label.fr,v=>updateField(i,j,{label:{...f.label,fr:v}}))}
        {input(t.binding,f.binding||"",v=>updateField(i,j,{binding:v}),{max:128})}
        {input(t.pattern,f.validation?.pattern||"",v=>updateField(i,j,{validation:{...f.validation,pattern:v}}))}
        <label className={styles.opsField}><span>{t.required}</span><input type="checkbox" checked={!!f.required} disabled={!editable} onChange={e=>updateField(i,j,{required:e.target.checked})}/></label>
       </div>
       {f.type==="select"&&<label className={styles.opsField}><span>{t.options}</span><textarea rows={3} defaultValue={optionLines(f.options)} disabled={!editable} onBlur={e=>updateField(i,j,{options:parseOptions(e.target.value)})}/></label>}
       {editable&&s.fields.length>1&&<button type="button" onClick={()=>updateSection(i,{fields:s.fields.filter((_,y)=>y!==j)})}>{t.removeField}</button>}
      </fieldset>)}
      {editable&&<button type="button" onClick={()=>updateSection(i,{fields:[...s.fields,blankField(s.fields.length+1)]})}>{t.addField}</button>}{" "}
      {editable&&definition.sections.length>1&&<button type="button" onClick={()=>setDefinition(d=>({...d,sections:d.sections.filter((_,x)=>x!==i)}))}>{t.removeSection}</button>}
     </fieldset>)}
     {editable&&<button type="button" onClick={()=>setDefinition(d=>({...d,sections:[...d.sections,blankSection(d.sections.length+1)]}))}>{t.addSection}</button>}
     <h3>{t.strings}</h3>
     <div className={styles.opsFields}>
      {(["en","fr"] as const).map(lang=><label className={styles.opsField} key={lang}><span>{lang==="en"?t.stringsEn:t.stringsFr}</span>
       <textarea rows={3} key={selected.id+lang} defaultValue={linesOf(definition.strings?.[lang])} disabled={!editable}
        onBlur={e=>setDefinition(d=>({...d,strings:{en:d.strings?.en||{},fr:d.strings?.fr||{},[lang]:parseLines(e.target.value)}}))}/></label>)}
     </div>
     {issues.length>0&&editable&&<div role="alert"><p>{t.fix}</p><ul>{issues.slice(0,12).map(x=><li key={x}>{x}</li>)}</ul></div>}
     <button type="button" className={styles.opsPrimary} disabled={busy||!editable||issues.length>0} onClick={save}>{busy?t.saving:t.save}</button>
     {stored&&<dl className={styles.opsDetails}>
      <div><dt>{t.digest}</dt><dd>{stored.contentDigest}</dd></div>
      <div><dt>{t.renderVersion}</dt><dd>{stored.renderVersion}</dd></div>
      <div><dt>{t.storageRef}</dt><dd>{stored.storageRef}</dd></div>
     </dl>}
    </>}
   </section>
  </div>
 </TemplateFrame>;
}
