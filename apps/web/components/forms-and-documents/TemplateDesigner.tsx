"use client";
/** Editor of document templates (M31-S02). Saves drafts through the document service; a template is used only after its approval on the preview page
 * (TemplatePreview.tsx). */
import {SIGN_IN_AGAIN,useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {uuidV4} from "../../lib/uuid";
import {ArrowDown,ArrowUp,Eye,FilePlus,Plus,Save,Trash2,X} from "lucide-react";
import {containDialogFocus,focusDialogCancel} from "../../lib/ui/dialog";

import {useEffect,useMemo,useRef,useState} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {CheckField} from "../dashboards/kit";
import {PrintMark} from "../print-marks/PrintMark";
import {DocumentQrCode} from "../print-marks/DocumentQrCode";
import {PreviewField} from "./TemplatePreview";
import actions from "../shared-pickers/actions.module.css";
import {FIELD_TYPES,blankDefinition,blankField,blankSection,linesOf,normalise,optionLines,parseLines,parseOptions,problems} from "../../lib/forms-and-documents/template-designer";
import type {Definition,FieldType,Item,Section,StoredDefinition,TemplateField} from "../../lib/forms-and-documents/template-designer";
import {DefinitionRequests,editorValueKey,isStoredDefinition,isTemplateItem,languageLinesComplete} from "../../lib/forms-and-documents/template-editor-state";
import type {DefinitionRequest} from "../../lib/forms-and-documents/template-editor-state";
import {fullAddress,linkAddress} from "../../lib/patient-context/plain-address.ts";
import {OperationsError,TemplateFrame,TemplateList,call,message,useLocale,useTemplates} from "./TemplateFrame";

type PendingAction={kind:"open";item:Item}|{kind:"create"}|{kind:"navigate";href:string};
const COPY={
 en:{dirty:"Unsaved template changes",confirm:"Save this draft before continuing, discard these changes, or cancel to keep editing.",discard:"Discard changes",saveContinue:"Save draft and continue",changed:"Someone else changed this template. Keep these edits open or select the template again to review the current version.",invalidResponse:"The saved template could not be read back. Nothing has been confirmed saved.",unconfirmed:"The save outcome could not be confirmed. Keep these edits and retry the same save or review the saved version.",languageLines:"Complete every language string as key=value and remove duplicate keys before saving."},
 fr:{dirty:"Modifications du modèle non enregistrées",confirm:"Enregistrez ce brouillon avant de continuer, abandonnez ces modifications ou annulez pour poursuivre la saisie.",discard:"Abandonner les modifications",saveContinue:"Enregistrer le brouillon et continuer",changed:"Une autre personne a modifié ce modèle. Conservez ces modifications ou sélectionnez à nouveau le modèle pour examiner la version actuelle.",invalidResponse:"Le modèle enregistré n'a pas pu être relu. Aucun enregistrement n'est confirmé.",unconfirmed:"Le résultat de l'enregistrement n'a pas pu être confirmé. Conservez ces modifications puis réessayez le même enregistrement ou examinez la version enregistrée.",languageLines:"Complétez chaque chaîne sous la forme clé=valeur et retirez les clés en double avant l'enregistrement."}
} as const;
const FIELD_TYPE_WORDS:Record<string,{en:string;fr:string}>={text:{en:"Short text",fr:"Texte court"},textarea:{en:"Long text",fr:"Texte long"},number:{en:"Number",fr:"Nombre"},
 date:{en:"Date",fr:"Date"},datetime:{en:"Date and time",fr:"Date et heure"},select:{en:"List of choices",fr:"Liste de choix"},checkbox:{en:"Tick box",fr:"Case à cocher"},signature:{en:"Signature",fr:"Signature"}};
const optionBuffers=(definition:Definition)=>definition.sections.map(section=>section.fields.map(field=>optionLines(field.options)));
const stringBuffers=(definition:Definition)=>({en:linesOf(definition.strings?.en),fr:linesOf(definition.strings?.fr)});

/** M31-S02 persists only through the existing scoped template API. */
export function TemplateDesigner({name,nameFr,onSaved}:{name:string;nameFr:string;onSaved?:()=>void}){
 const {locale,setLocale,t}=useLocale();
 const {state,notice,setNotice,items,load}=useTemplates();
 const x=COPY[locale];
 const [selected,setSelected]=useState<Item|null>(null);
 const [definition,setDefinition]=useState<Definition>(blankDefinition());
 const [stored,setStored]=useState<StoredDefinition|null>(null);
 const [options,setOptions]=useState<string[][]>(optionBuffers(blankDefinition()));
 const [strings,setStrings]=useState(stringBuffers(blankDefinition()));
 const [baseline,setBaseline]=useState("");
 const [loadedFor,setLoadedFor]=useState<string|null>(null);
 const [title,setTitle]=useState("");
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(false);
 const [denied,setDenied]=useState<"signin"|"forbidden"|null>(null);
 const [pending,setPending]=useState<PendingAction|null>(null);
 const [showPreview,setShowPreview]=useState(false);
 const [sampleValues,setSampleValues]=useState<Record<string,string>>({});
 const requests=useRef(new DefinitionRequests());
 const loadedTicket=useRef<DefinitionRequest|null>(null);
 const busyRef=useRef(false),commandGeneration=useRef(0);
 const pendingSave=useRef<{key:string;commandId:string}|null>(null);
 const pendingCreate=useRef<{title:string;commandId:string}|null>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 const issues=useMemo(()=>problems(definition),[definition]);
 const linesValid=languageLinesComplete(strings.en)&&languageLinesComplete(strings.fr);
 const snapshot=editorValueKey({definition:normalise(definition),options,strings});
 const dirty=loadedFor!==null&&snapshot!==baseline;
 const catalogItem=selected?items.find(item=>item.id===selected.id):null;
 const currentVersion=!!selected&&catalogItem?.version===selected.version;
 const editable=state==="authorized"&&!denied&&!busy&&!loading&&selected?.status==="DRAFT"&&catalogItem?.status==="DRAFT"&&loadedFor===selected.id&&currentVersion;

 const scrub=()=>{
  requests.current.invalidate();loadedTicket.current=null;commandGeneration.current++;busyRef.current=false;
  setSelected(null);setStored(null);setLoadedFor(null);setDefinition(blankDefinition());
  setOptions(optionBuffers(blankDefinition()));setStrings(stringBuffers(blankDefinition()));setBaseline("");
  setTitle("");setBusy(false);setLoading(false);setPending(null);pendingSave.current=null;pendingCreate.current=null;
 };
 const rejectAccess=(error:unknown)=>{
  if(error instanceof OperationsError&&(error.status===401||error.status===403)){
   // An ended sign-in keeps the design as it is; the same person signs in again and saves it.
   if(error.status===401){setNotice(SIGN_IN_AGAIN[locale==="fr"?"fr":"en"]);return true;}
   scrub();setDenied("forbidden");setNotice(t.forbidden);return true;
  }
  return false;
 };
 useEffect(()=>{if(state==="forbidden"){scrub();setDenied(state);}},[state]);
 useForgetOnNewPerson(scrub);
 useEffect(()=>()=>{requests.current.invalidate();commandGeneration.current++;},[]);
 useEffect(()=>{
  const guard=(event:BeforeUnloadEvent)=>{if(dirty||title.trim()||busyRef.current){event.preventDefault();event.returnValue="";}};
  window.addEventListener("beforeunload",guard);
  return()=>window.removeEventListener("beforeunload",guard);
 },[dirty,title]);
 useEffect(()=>{
  const element=dialog.current;
  if(pending&&!element?.open){element?.showModal();focusDialogCancel(element);}
  else if(!pending&&element?.open)element.close();
 },[pending]);
 useEffect(()=>{
  const leave=(event:MouseEvent)=>{
   if((!dirty&&!title.trim()&&!busyRef.current)||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   const anchor=(event.target as Element)?.closest?.("a[href]") as HTMLAnchorElement|null;
   if(!anchor||anchor.target==="_blank"||anchor.hasAttribute("download"))return;
   const target=linkAddress(anchor),current=new URL(fullAddress().href);
   if(!["http:","https:"].includes(target.protocol)||target.href===current.href||(target.origin===current.origin&&target.pathname===current.pathname&&target.search===current.search))return;
   event.preventDefault();event.stopPropagation();if(!busyRef.current)setPending({kind:"navigate",href:target.href});
  };
  document.addEventListener("click",leave,true);
  return()=>document.removeEventListener("click",leave,true);
 },[dirty,title]);

 const installDefinition=(item:Item,next:Definition,found:StoredDefinition|null,ticket:DefinitionRequest)=>{
  if(!requests.current.current(ticket))return;
  const nextOptions=optionBuffers(next),nextStrings=stringBuffers(next);
  setSelected(item);setDefinition(next);setOptions(nextOptions);setStrings(nextStrings);setStored(found);
  setBaseline(editorValueKey({definition:normalise(next),options:nextOptions,strings:nextStrings}));
  loadedTicket.current=ticket;setLoadedFor(item.id);pendingSave.current=null;
 };
 const loadDefinition=async(item:Item)=>{
  const ticket=requests.current.begin(item.id);
  loadedTicket.current=null;setSelected(item);setLoadedFor(null);setStored(null);setDefinition(blankDefinition());
  setOptions(optionBuffers(blankDefinition()));setStrings(stringBuffers(blankDefinition()));setLoading(true);setNotice("");
  try{
   const found=await call<unknown>("M31/templates/"+item.id+"/definition");
   if(!requests.current.current(ticket))return;
   if(!isStoredDefinition(found,item)){setNotice(x.invalidResponse);return;}
   installDefinition(item,found.definition,found,ticket);
  }catch(error){
   if(!requests.current.current(ticket))return;
   if(rejectAccess(error))return;
   if(error instanceof OperationsError&&error.status===404)installDefinition(item,blankDefinition(),null,ticket);
   else setNotice(t.failed+message(error,locale));
  }finally{if(requests.current.current(ticket))setLoading(false);}
 };
 const open=(item:Item)=>{
  if(busyRef.current)return;
  if(item.id===selected?.id&&item.version===selected.version&&loadedFor===item.id&&!loading)return;
  if(dirty||title.trim()){setPending({kind:"open",item});return;}
  void loadDefinition(item);
 };
 const change=(update:(value:Definition)=>Definition)=>{
  if(!editable||busyRef.current||!loadedTicket.current||!requests.current.current(loadedTicket.current))return;
  setNotice("");setDefinition(update);
 };
 const updateSection=(i:number,patch:Partial<Section>)=>change(value=>({...value,sections:value.sections.map((section,index)=>index===i?{...section,...patch}:section)}));
 const updateField=(i:number,j:number,patch:Partial<TemplateField>)=>change(value=>({...value,sections:value.sections.map((section,index)=>index!==i?section:{...section,fields:section.fields.map((field,position)=>position===j?{...field,...patch}:field)})}));
 const swap=<T,>(list:T[],a:number,b:number):T[]=>{const next=[...list];[next[a],next[b]]=[next[b],next[a]];return next;};
 const moveSection=(i:number,delta:-1|1)=>{
  const nextIndex=i+delta;
  if(nextIndex<0||nextIndex>=definition.sections.length)return;
  change(value=>({...value,sections:swap(value.sections,i,nextIndex)}));
  setOptions(previous=>swap(previous,i,nextIndex));
 };
 const moveField=(i:number,j:number,delta:-1|1)=>{
  const sec=definition.sections[i];
  const nextIndex=j+delta;
  if(!sec||nextIndex<0||nextIndex>=sec.fields.length)return;
  updateSection(i,{fields:swap(sec.fields,j,nextIndex)});
  setOptions(previous=>previous.map((rows,idx)=>idx===i?swap(rows,j,nextIndex):rows));
 };
 /** Creates an empty template. The same title keeps its command id until the service confirms, so a retry makes one template. */
 const create=async()=>{
  if(busyRef.current||!title.trim())return;
  const ticket=requests.current.capture(),operation=++commandGeneration.current;
  busyRef.current=true;setBusy(true);setNotice("");
  const currentTitle=title.trim();
  if(pendingCreate.current?.title!==currentTitle)pendingCreate.current={title:currentTitle,commandId:uuidV4()};
  try{
   const item=await call<unknown>("M31/items",{method:"POST",body:{recordType:"TEMPLATE",fields:{title:currentTitle},commandId:pendingCreate.current.commandId}});
   if(!requests.current.current(ticket))return;
   if(!isTemplateItem(item)){setNotice(x.invalidResponse);return;}
   pendingCreate.current=null;setTitle("");await load();onSaved?.();
   if(requests.current.current(ticket))await loadDefinition(item);
  }catch(error){if(requests.current.current(ticket)&&!rejectAccess(error))setNotice(x.unconfirmed);}
  finally{if(operation===commandGeneration.current){busyRef.current=false;setBusy(false);}}
 };
 const requestCreate=()=>{if(busyRef.current)return;if(dirty)setPending({kind:"create"});else void create();};
 /** Saves the draft against the version read. The answer must be the next version, otherwise the save is reported as not confirmed. */
 const save=async():Promise<boolean>=>{
  if(!selected||!editable||busyRef.current||issues.length||!linesValid||!dirty||!loadedTicket.current)return false;
  const item=selected,ticket=loadedTicket.current,operation=++commandGeneration.current;
  const sent=normalise(definition),key=editorValueKey({id:item.id,version:item.version,definition:sent});
  if(pendingSave.current?.key!==key)pendingSave.current={key,commandId:uuidV4()};
  busyRef.current=true;setBusy(true);setNotice("");
  try{
   const acknowledgement=await call<unknown>("M31/templates/"+item.id+"/definition",{method:"POST",body:{definition:sent,expectedVersion:item.version,commandId:pendingSave.current.commandId}});
   if(!requests.current.current(ticket))return false;
   if(!isTemplateItem(acknowledgement,item.id,item.version+1)){setNotice(x.invalidResponse);return false;}
   const found=await call<unknown>("M31/templates/"+item.id+"/definition");
   if(!requests.current.current(ticket))return false;
   if(!isStoredDefinition(found,acknowledgement,true)||editorValueKey(normalise(found.definition))!==editorValueKey(sent)){setNotice(x.unconfirmed);return false;}
   installDefinition(acknowledgement,found.definition,found,ticket);setNotice(t.saved);await load();onSaved?.();return requests.current.current(ticket);
  }catch(error){if(requests.current.current(ticket)&&!rejectAccess(error))setNotice(error instanceof OperationsError&&error.status===409?t.failed+message(error,locale):x.unconfirmed);return false;}
  finally{if(operation===commandGeneration.current){busyRef.current=false;setBusy(false);}}
 };
 const continueAction=async(saveFirst:boolean)=>{
  const action=pending;if(!action||busyRef.current)return;
  if(saveFirst&&!await save())return;
  setPending(null);
  if(action.kind!=="create")setTitle("");
  if(action.kind==="open")await loadDefinition(action.item);
  else if(action.kind==="create")await create();
  else window.location.assign(action.href);
 };
 const refresh=async()=>{if(busyRef.current)return;await load();setDenied(null);};
 const input=(label:string,value:string,onChange:(value:string)=>void,max=200)=>
  <label className={styles.opsField}><span>{label}</span><input type="text" value={value} maxLength={max} autoComplete="off" disabled={!editable} onChange={event=>onChange(event.target.value)}/></label>;

 return <TemplateFrame screenId="M31-S02" name={name} nameFr={nameFr} locale={locale} setLocale={setLocale} t={t} state={denied||state} notice={notice} onRefresh={refresh}>
  <dialog onKeyDown={containDialogFocus} ref={dialog} onCancel={event=>{event.preventDefault();if(!busy)setPending(null);}} aria-labelledby="m31-unsaved-title">
   <h2 id="m31-unsaved-title">{x.dirty}</h2><p>{x.confirm}</p>
   <div className={styles.opsToolbar}>
    <button type="button" disabled={busy||!dirty||!editable||issues.length>0||!linesValid||!!title.trim()&&pending?.kind!=="create"} onClick={()=>void continueAction(true)}><Save aria-hidden="true"/>{x.saveContinue}</button>
    <button type="button" disabled={busy} onClick={()=>void continueAction(false)}><Trash2 aria-hidden="true"/>{x.discard}</button>
    <button type="button" disabled={busy} data-dialog-cancel onClick={()=>setPending(null)}><X aria-hidden="true"/>{t.cancel}</button>
   </div>
  </dialog>
  <div className={styles.opsColumns}>
   <div>
    <TemplateList items={items} selected={selected?.id||null} onSelect={open} empty={t.none} title={t.templates}/>
    <section className={styles.opsPanel} aria-label={t.create}>
     <label className={styles.opsField}><span>{t.newTemplate}</span><input type="text" value={title} maxLength={200} autoComplete="off" disabled={busy} onChange={event=>{setTitle(event.target.value);setNotice("");}}/></label>
     <button type="button" disabled={busy||loading||!title.trim()} onClick={requestCreate}><FilePlus aria-hidden="true"/>{t.create}</button>
    </section>
   </div>
   <section className={styles.opsPanel} aria-label={t.sections} aria-busy={busy||loading}>
    {!selected?<p>{t.select}</p>:loading?<p role="status">{t.loading}</p>:<>
     <div className={styles.opsHeader}>
      <div>
       {selected.status!=="DRAFT"||catalogItem?.status!=="DRAFT"?<p role="status">{t.notDraft}</p>:!currentVersion&&<p role="alert">{x.changed}</p>}
       {dirty&&<p role="status">{x.dirty}</p>}
      </div>
      <button type="button" className={actions.secondary} aria-pressed={showPreview} onClick={()=>setShowPreview(v=>!v)}>
       <Eye aria-hidden="true"/>{showPreview?(locale==="fr"?"Masquer l’aperçu":"Hide live preview"):(locale==="fr"?"Aperçu en direct":"Live preview")}
      </button>
     </div>
     <div className={showPreview?styles.opsSplitPreview:undefined}>
      <div>
       <div className={styles.opsFields}>
        {input(t.schema,definition.schemaVersion,value=>change(previous=>({...previous,schemaVersion:value})),64)}
        <label className={styles.opsField}><span>{t.columns}</span><select value={definition.layout?.columns||1} disabled={!editable} onChange={event=>change(previous=>({...previous,layout:{columns:Number(event.target.value) as 1|2}}))}><option value={1}>1</option><option value={2}>2</option></select></label>
       </div>
       {definition.sections.map((section,i)=><fieldset key={i} className={styles.opsPanel} disabled={!editable}>
        <legend>
         {t.sections} {i+1}
         {editable&&definition.sections.length>1&&<span className={styles.opsOrderBtns}>
          <button type="button" disabled={i===0} aria-label={locale==="fr"?`Monter la section ${i+1}`:`Move section ${i+1} up`} onClick={()=>moveSection(i,-1)}><ArrowUp size={15} aria-hidden="true"/></button>
          <button type="button" disabled={i===definition.sections.length-1} aria-label={locale==="fr"?`Descendre la section ${i+1}`:`Move section ${i+1} down`} onClick={()=>moveSection(i,1)}><ArrowDown size={15} aria-hidden="true"/></button>
         </span>}
        </legend>
        <div className={styles.opsFields}>
         {input(t.sectionKey,section.key,value=>updateSection(i,{key:value}),64)}
         {input(t.titleEn,section.title.en,value=>updateSection(i,{title:{...section.title,en:value}}))}
         {input(t.titleFr,section.title.fr,value=>updateSection(i,{title:{...section.title,fr:value}}))}
        </div>
        {section.fields.map((field,j)=><fieldset key={j} disabled={!editable}>
         <legend>
          {t.fields} {j+1}
          {editable&&section.fields.length>1&&<span className={styles.opsOrderBtns}>
           <button type="button" disabled={j===0} aria-label={locale==="fr"?`Monter le champ ${j+1}`:`Move field ${j+1} up`} onClick={()=>moveField(i,j,-1)}><ArrowUp size={15} aria-hidden="true"/></button>
           <button type="button" disabled={j===section.fields.length-1} aria-label={locale==="fr"?`Descendre le champ ${j+1}`:`Move field ${j+1} down`} onClick={()=>moveField(i,j,1)}><ArrowDown size={15} aria-hidden="true"/></button>
          </span>}
         </legend><div className={styles.opsFields}>
          {input(t.fieldKey,field.key,value=>updateField(i,j,{key:value}),64)}
          <label className={styles.opsField}><span>{t.type}</span><select value={field.type} disabled={!editable} onChange={event=>updateField(i,j,{type:event.target.value as FieldType})}>{FIELD_TYPES.map(value=><option key={value} value={value}>{FIELD_TYPE_WORDS[value]?.[locale]??value}</option>)}</select></label>
          {input(t.labelEn,field.label.en,value=>updateField(i,j,{label:{...field.label,en:value}}))}
          {input(t.labelFr,field.label.fr,value=>updateField(i,j,{label:{...field.label,fr:value}}))}
          {input(t.binding,field.binding||"",value=>updateField(i,j,{binding:value}),128)}
          {input(t.pattern,field.validation?.pattern||"",value=>updateField(i,j,{validation:{...field.validation,pattern:value}}))}
          <CheckField lang={locale} label={t.required} checked={!!field.required} onChange={required=>updateField(i,j,{required})}/>
         </div>
         {field.type==="select"&&<label className={styles.opsField}><span>{t.options}</span><textarea rows={3} value={options[i]?.[j]??optionLines(field.options)} disabled={!editable} onChange={event=>{const value=event.target.value;updateField(i,j,{options:parseOptions(value)});setOptions(previous=>previous.map((rows,index)=>index===i?rows.map((text,position)=>position===j?value:text):rows));}}/></label>}
         {editable&&section.fields.length>1&&<button type="button" className={actions.secondary} onClick={()=>{updateSection(i,{fields:section.fields.filter((_,position)=>position!==j)});setOptions(previous=>previous.map((rows,index)=>index===i?rows.filter((_,position)=>position!==j):rows));}}><Trash2 aria-hidden="true"/>{t.removeField}</button>}
        </fieldset>)}
        {editable&&<button type="button" className={actions.secondary} onClick={()=>{updateSection(i,{fields:[...section.fields,blankField(section.fields.length+1)]});setOptions(previous=>previous.map((rows,index)=>index===i?[...rows,""]:rows));}}><Plus aria-hidden="true"/>{t.addField}</button>}{" "}
        {editable&&definition.sections.length>1&&<button type="button" className={actions.secondary} onClick={()=>{change(previous=>({...previous,sections:previous.sections.filter((_,index)=>index!==i)}));setOptions(previous=>previous.filter((_,index)=>index!==i));}}><Trash2 aria-hidden="true"/>{t.removeSection}</button>}
       </fieldset>)}
       {editable&&<button type="button" className={actions.secondary} onClick={()=>{change(previous=>({...previous,sections:[...previous.sections,blankSection(previous.sections.length+1)]}));setOptions(previous=>[...previous,[""]]);}}><Plus aria-hidden="true"/>{t.addSection}</button>}
       <h3>{t.strings}</h3><div className={styles.opsFields}>
        {(["en","fr"] as const).map(language=><label className={styles.opsField} key={language}><span>{language==="en"?t.stringsEn:t.stringsFr}</span>
         <textarea rows={3} value={strings[language]} disabled={!editable} onChange={event=>{const value=event.target.value;change(previous=>({...previous,strings:{en:previous.strings?.en||{},fr:previous.strings?.fr||{},[language]:parseLines(value)}}));setStrings(previous=>({...previous,[language]:value}));}}/>
        </label>)}
       </div>
       {!linesValid&&<p role="alert">{x.languageLines}</p>}
       {issues.length>0&&editable&&<div role="alert"><p>{t.fix}</p><ul>{issues.slice(0,12).map(issue=><li key={issue}>{issue}</li>)}</ul></div>}
       <button type="button" className={styles.opsPrimary} disabled={!editable||issues.length>0||!linesValid||!dirty} onClick={()=>void save()}><Save aria-hidden="true"/>{busy?t.saving:t.save}</button>
       {stored&&<dl className={styles.opsDetails}>
        <div><dt>{t.digest}</dt><dd>{stored.contentDigest}</dd></div><div><dt>{t.renderVersion}</dt><dd>{stored.renderVersion}</dd></div><div><dt>{t.storageRef}</dt><dd>{stored.storageRef}</dd></div>
       </dl>}
      </div>
      {showPreview&&<aside className="print-marked" aria-label={locale==="fr"?"Aperçu en direct":"Live template preview"} style={{padding:16,border:"1px solid var(--border-strong)",borderRadius:8,background:"var(--surface)"}}>
       <PrintMark id="M31" title={String(selected.fields?.title||"Draft preview")} titleFr={String(selected.fields?.title||"Aperçu brouillon")} locale={locale} kind="preview" reference={selected.id+" v"+selected.version}/>
       {definition.sections.map((section,si)=><section key={section.key||si} aria-label={section.title[locale]||section.key} style={{marginBottom:14}}>
        <h4>{section.title[locale]||section.key||`${t.sections} ${si+1}`}</h4>
        <div style={{display:"grid",gridTemplateColumns:`repeat(${definition.layout?.columns===2?2:1},minmax(0,1fr))`,gap:10}}>
         {section.fields.map((field,fi)=><PreviewField key={field.key||`${si}-${fi}`} field={{...field,label:{en:field.label.en||field.key||"Field",fr:field.label.fr||field.key||"Champ"}}} lang={locale} idPrefix={`live-${si}-${fi}-`} value={sampleValues[field.key]||""} onChange={v=>setSampleValues(old=>({...old,[field.key]:v}))}/>)}
        </div>
       </section>)}
       <div style={{marginTop:14,display:"flex",justifyContent:"flex-end"}}>
        <DocumentQrCode templateId={selected.id} title={String(selected.fields?.title||"Template")} reference={"v"+selected.version} digest={stored?.contentDigest} mode="preview" locale={locale} compact/>
       </div>
      </aside>}
     </div>
    </>}
   </section>
  </div>
 </TemplateFrame>;
}
