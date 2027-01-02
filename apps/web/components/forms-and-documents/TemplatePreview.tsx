"use client";
/** Preview of a saved template on desktop, phone and paper, with its approval (M31-S03). It shows the stored definition, so what is approved is what
 * will be used. */
import {DateInput} from "../ui/DateInput";
import {uuidV4} from "../../lib/uuid";
import {Check,Monitor,Printer,Smartphone,X} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useEffect,useRef,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {PrintFooter,PrintLetterhead,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";
import {printDocument} from "../print/PrintPreview";
import {PagePaper} from "../print/PagePaper";
import {sectionsFrom} from "../print/print-page";
import {proofPaper,proofSections} from "../../app/documents/proof-paper";
import {PrintMark} from "../print-marks/PrintMark";
import {DocumentQrCode} from "../print-marks/DocumentQrCode";
import {CheckField,FacilityDateTimeInput,Field} from "../dashboards/kit";
import {UnreadList} from "../app-shell/ListRead";
import {PREVIEW_MODES,accessibilityChecks,canApprove,nextAction,previewWidth} from "../../lib/forms-and-documents/template-designer";
import type {Item,PreviewMode,StoredDefinition,TemplateField} from "../../lib/forms-and-documents/template-designer";
import {OperationsError,TemplateFrame,TemplateList,call,callOnce,message,useLocale,useTemplates} from "./TemplateFrame";

export function PreviewField({field,lang,value,onChange,idPrefix}:{field:TemplateField;lang:"en"|"fr";value:string;onChange:(v:string)=>void;idPrefix:string}){
 const id=idPrefix+field.key,label=field.label[lang],required=!!field.required;
 if(field.type==="checkbox")return <CheckField id={id} lang={lang} label={label} required={required} checked={value==="true"} onChange={checked=>onChange(String(checked))}/>;
 return <Field lang={lang} label={label} required={required} wide={field.type==="textarea"}>
  {field.type==="select"?<select id={id} value={value} onChange={e=>onChange(e.target.value)}><option value=""></option>{(field.options||[]).map(o=><option key={o.value} value={o.value}>{o.label[lang]}</option>)}</select>:
   field.type==="textarea"?<textarea id={id} rows={3} value={value} onChange={e=>onChange(e.target.value)}/>:
   field.type==="datetime"?<FacilityDateTimeInput id={id} lang={lang} required={required} value={value} onChange={onChange}/>:
   <DateInput id={id} type={field.type} value={value} autoComplete="off" onChange={e=>onChange(e.target.value)}/>}
 </Field>;
}
/** M31-S03: desktop, mobile and print previews of the saved definition, followed by the approval decisions. */
export function TemplatePreview({name,nameFr}:{name:string;nameFr:string}){
 const {locale,setLocale,t}=useLocale();
 const {state,notice,setNotice,items,load}=useTemplates();
 const [selected,setSelected]=useState<Item|null>(null);
 const [stored,setStored]=useState<StoredDefinition|null>(null);
 const [mode,setMode]=useState<PreviewMode>("desktop");
 const [seen,setSeen]=useState<ReadonlySet<PreviewMode>>(new Set(["desktop"]));
 const [lang,setLang]=useShellLanguage();
 const head=usePrintLetterhead(lang,!!selected);
 const [sample,setSample]=useState<Record<string,string>>({});
 const [pending,setPending]=useState(false);
 const [busy,setBusy]=useState(false);
 const [definitionState,setDefinitionState]=useState<"reading"|"ok"|{status:number;code:string}>("ok");
 const confirmRef=useRef<HTMLButtonElement>(null);
 useEffect(()=>{setSelected(old=>old?items.find(i=>i.id===old.id)||null:null);},[items]);
 useEffect(()=>{if(pending)confirmRef.current?.focus();},[pending]);
 const open=async(item:Item)=>{
  setSelected(item);setStored(null);setSample({});setSeen(new Set(["desktop"]));setMode("desktop");setNotice("");setDefinitionState("reading");
  try{setStored(await call<StoredDefinition>("M31/templates/"+item.id+"/definition"));setDefinitionState("ok");}
  catch(e){if(e instanceof OperationsError&&e.status===404)setDefinitionState("ok");else{setDefinitionState({status:e instanceof OperationsError?e.status:0,code:e instanceof Error?e.message:""});setNotice(message(e));}}
 };
 const show=(m:PreviewMode)=>{setMode(m);setSeen(old=>new Set([...old,m]));};
 const action=selected?nextAction(selected.status):null;
 const ready=action==="APPROVE"?canApprove(stored,seen):!!action;
 /** Sends the approval step for the version shown; `callOnce` keeps the command id for a retry. */
 const decide=async()=>{
  if(!selected||!action)return;
  setBusy(true);setNotice("");
  try{await callOnce("M31/items/"+selected.id+"/transitions",{method:"POST",body:{action,expectedVersion:selected.version,commandId:uuidV4(),fields:{}}});
   setPending(false);setNotice(t.done);await load();}
  catch(e){setPending(false);setNotice(t.failed+message(e));}finally{setBusy(false);}
 };
 const columns=stored?.definition.layout?.columns===2&&mode!=="mobile"?2:1;
 const modeLabel=(m:PreviewMode)=>m==="desktop"?t.desktop:m==="mobile"?t.mobile:t.print;
 const actionLabel=action?(t as Record<string,string>)["action_"+action]:"";
 /** The saved template on the hospital's paper with what was typed as a sample; nothing of it is issued. */
 const samplePaper=()=>{
  if(!selected||!stored)return null;
  const title=String(selected.fields?.title||selected.fields?.templateName||"Clinical Template");
  const said=(f:TemplateField)=>{const v=sample[f.key]||"";return f.type==="checkbox"?(v==="true"?"[x]":"[ ]"):f.type==="select"?f.options?.find(o=>o.value===v)?.label[lang]??v:v;};
  return proofPaper({id:selected.id,title,lang,media:"a4",kind:"preview",status:t.sample,warnings:[],meta:[["Version",String(selected.version)]],record:{kind:"TEMPLATE_PROOF",ref:selected.id,version:selected.version,title},
   sections:[...proofSections(stored.definition.sections.map(s=>({title:s.title[lang],fields:s.fields.map(f=>({label:f.label[lang]+(f.required?" *":""),value:said(f)}))}))),
    ...sectionsFrom(<DocumentQrCode templateId={selected.id} title={title} reference={"v"+selected.version} digest={stored.contentDigest} mode="preview" locale={lang}/>).sections]});
 };
 const print=()=>{const paper=samplePaper();if(paper)printDocument(paper,lang);};
 return <TemplateFrame screenId="M31-S03" name={name} nameFr={nameFr} locale={locale} setLocale={setLocale} t={t} state={state} notice={notice} onRefresh={load}>
  <div className={styles.opsColumns}>
   <TemplateList items={items} selected={selected?.id||null} onSelect={open} empty={t.none} title={t.templates}/>
   <section className={styles.opsPanel} aria-label={t.preview}>
    {!selected?<p>{t.select}</p>:definitionState!=="ok"?<UnreadList failure={definitionState==="reading"?null:definitionState} reading={definitionState==="reading"}/>:!stored?<p>{t.noDefinition}</p>:<>
     <div className={styles.opsActions}>
      <div role="tablist" aria-label={t.preview} style={{display:"inline-flex",gap:6,flexWrap:"wrap"}}>
       {PREVIEW_MODES.map((m,i)=><button key={m} id={`m31-preview-tab-${m}`} type="button" role="tab" aria-selected={mode===m} aria-controls="m31-preview-panel" tabIndex={mode===m?0:-1} onClick={()=>show(m)} onKeyDown={e=>{if(e.key!=="ArrowRight"&&e.key!=="ArrowLeft")return;e.preventDefault();const n=(i+(e.key==="ArrowRight"?1:-1)+PREVIEW_MODES.length)%PREVIEW_MODES.length;show(PREVIEW_MODES[n]!);(e.currentTarget.parentElement?.children[n] as HTMLElement|undefined)?.focus();}}>{m==="desktop"?<Monitor aria-hidden="true"/>:m==="mobile"?<Smartphone aria-hidden="true"/>:<Printer aria-hidden="true"/>}{modeLabel(m)}</button>)}
      </div>
      <label className={styles.opsField}><span>EN / FR</span><select value={lang} onChange={e=>setLang(e.target.value as "en"|"fr")}><option value="en">English</option><option value="fr">Français</option></select></label>
      {mode==="print"&&<button type="button" aria-haspopup="dialog" onClick={print}><Printer aria-hidden="true"/>{t.printNow}</button>}
     </div>
     <h3>{t.sample}</h3><PagePaper make={samplePaper} lang={lang}/>
     {/* The repeating PREVIEW mark is the panel's first child so it heads every printed page, before the branding header. */}
     <div id="m31-preview-panel" role="tabpanel" aria-labelledby={`m31-preview-tab-${mode}`} data-preview-mode={mode} className="mc-lh-paper print-marked" style={{width:previewWidth[mode],maxWidth:"100%",background:mode==="print"?"#fff":undefined,color:mode==="print"?"#000":undefined,padding:16,border:"1px solid currentColor"}}>
      <PrintMark id="M31" title="Template preview" titleFr="Aperçu du modèle" locale={lang} kind="preview" reference={selected.id+" v"+selected.version}/>
      {/* Universal letterhead (owner's drawing), from the hospital settings; the template name and version line stays. */}
      <PrintWatermark model={head}/>
      <PrintLetterhead model={head} paper={mode==="mobile"?"receipt-80mm":"a4"} lang={lang}/>
      <p style={{margin:"0 0 12px"}}><small style={{fontSize:11,color:"var(--neutral-fg)"}}>{String(selected.fields?.title||selected.fields?.templateName||"Clinical Template")} · v{selected.version}</small></p>
      {stored.definition.sections.map(s=><section key={s.key} aria-label={s.title[lang]}>
       <h4>{s.title[lang]}</h4>
       <div style={{display:"grid",gridTemplateColumns:"repeat("+columns+",minmax(0,1fr))",gap:12}}>
        {s.fields.map(f=><PreviewField key={f.key} field={f} lang={lang} idPrefix={"preview-"+mode+"-"} value={sample[f.key]||""} onChange={v=>setSample(old=>({...old,[f.key]:v}))}/>)}
       </div>
      </section>)}
      <div style={{marginTop:16,display:"flex",justifyContent:"flex-end"}}>
       <DocumentQrCode templateId={selected.id} title={String(selected.fields?.title||selected.fields?.templateName||"Template")} reference={"v"+selected.version} digest={stored.contentDigest} mode="preview" locale={lang} compact={mode==="mobile"}/>
      </div>
      <PrintFooter model={head} paper={mode==="mobile"?"receipt-80mm":"a4"} lang={lang}/>
     </div>
     <h3>{t.checks}</h3>
     <ul>{accessibilityChecks(stored.definition).map(c=><li key={c.id}>{c.ok?"✓":"✗"} {(t as Record<string,string>)["check_"+c.id]}</li>)}</ul>
     <p className={styles.caption}>{t.digest}: {stored.contentDigest}</p>
     {action==="APPROVE"&&!PREVIEW_MODES.every(m=>seen.has(m))&&<p role="status">{t.viewAll}</p>}
     {action&&<button type="button" className={styles.opsPrimary} disabled={busy||!ready} onClick={()=>setPending(true)}><Check aria-hidden="true"/>{actionLabel}</button>}
     {pending&&selected&&<div role="alertdialog" aria-labelledby="m31-confirm-title" aria-describedby="m31-confirm-body">
      <strong id="m31-confirm-title">{t.confirmTitle}</strong>
      <p id="m31-confirm-body">{t.confirmBody.replace("{version}",String(selected.version))}</p>
      <button type="button" ref={confirmRef} disabled={busy} onClick={decide}><Check aria-hidden="true"/>{busy?t.busy:t.confirm}</button>{" "}
      <button type="button" disabled={busy} onClick={()=>setPending(false)}><X aria-hidden="true"/>{t.cancel}</button>
     </div>}
    </>}
   </section>
  </div>
 </TemplateFrame>;
}
