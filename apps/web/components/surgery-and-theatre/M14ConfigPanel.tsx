"use client";
import {Archive,Check,RefreshCw,Send} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {Badge,CheckField,Field,FormActions,FormSection,Panel,PanelAction,RequiredNote,StateMessage,useConfirmDialog} from "../dashboards/kit";
import {useStaffNames} from "../notes/use-staff-names";
import {stateLabel} from "../../lib/clinical/server-message";
import {LoadFence,CONFIG_CODE,CONFIG_KINDS,CONFIG_PHASES,configKindLabel,errorText,intentKeys,missingConfig,type Locale,type ScreenId} from "../../lib/surgery-and-theatre/theatre-workflow";

/**
 * Theatre configuration (W3-03): rooms, procedures, surgical safety checklist items, monitoring fields, counts, recovery
 * criteria, destinations and emergency reasons. The service ships EMPTY and nothing clinical is seeded here: one authorised
 * person proposes each entry, and a different person approves it before any theatre screen can use it (maker/checker,
 * enforced by M14Service). The service decides who may read, propose or approve; this panel only shows what it returns.
 */
type Entry={kind:string;code:string;phase:string|null;labelEn:string;labelFr:string;requiresLaterality:boolean;status:string;createdBy?:string|null;approvedBy?:string|null};
const base="/api/operations/proxy/M14/";
const T={
 en:{title:"Theatre configuration",intro:"Each entry is proposed by one person and approved by a second person. Only approved entries appear on the theatre screens. Nothing is pre-filled.",
  loading:"Loading theatre configuration…",unavailable:"The theatre configuration could not be loaded. Nothing was changed.",retry:"Retry",refresh:"Refresh",
  denied:"Your role cannot view theatre configuration. Ask your administrator.",cannotChange:"Your role cannot change theatre configuration. Ask your administrator.",
  empty:"Nothing is configured yet. Before the theatre screens can be used, propose and have a second person approve:",missing:"Still needed before every theatre screen can be used:",
  kind:"Type",code:"Code",phase:"Checklist phase",labelEn:"Name in English",labelFr:"Name in French",laterality:"This procedure needs a side (left, right…)",
  status:"Status",proposedBy:"Proposed by",approvedBy:"Approved by",action:"Action",propose:"Propose entry",approve:"Approve (second person)",retire:"Retire",
  retireTitle:"Retire this entry?",retireBody:"It will no longer be offered on the theatre screens. Records that already use it are kept.",confirm:"Retire",cancel:"Cancel",
  codeHint:"Capital letters, digits and underscores, starting with a letter. It cannot be changed later.",badCode:"Use capital letters, digits and underscores, starting with a letter.",
  badLabel:"Enter both names (up to 200 characters).",choosePhase:"Choose the checklist phase.",chooseKind:"Choose the type.",
  saved:"Recorded.",notSaved:"Not recorded: ",choose:"Choose…",nameMissing:"Name not available",none:"Nothing in this list yet."},
 fr:{title:"Configuration du bloc opératoire",intro:"Chaque entrée est proposée par une personne et approuvée par une seconde personne. Seules les entrées approuvées apparaissent sur les écrans du bloc. Rien n’est pré-rempli.",
  loading:"Chargement de la configuration du bloc…",unavailable:"La configuration du bloc n’a pas pu être chargée. Rien n’a été modifié.",retry:"Réessayer",refresh:"Actualiser",
  denied:"Votre rôle ne permet pas de voir la configuration du bloc. Adressez-vous à votre administrateur.",cannotChange:"Votre rôle ne permet pas de modifier la configuration du bloc. Adressez-vous à votre administrateur.",
  empty:"Rien n’est encore configuré. Avant d’utiliser les écrans du bloc, proposez puis faites approuver par une seconde personne :",missing:"Encore nécessaire avant que tous les écrans du bloc soient utilisables :",
  kind:"Type",code:"Code",phase:"Phase de la liste",labelEn:"Nom en anglais",labelFr:"Nom en français",laterality:"Cette intervention exige un côté (gauche, droite…)",
  status:"État",proposedBy:"Proposé par",approvedBy:"Approuvé par",action:"Action",propose:"Proposer l’entrée",approve:"Approuver (seconde personne)",retire:"Retirer",
  retireTitle:"Retirer cette entrée ?",retireBody:"Elle ne sera plus proposée sur les écrans du bloc. Les dossiers qui l’utilisent déjà sont conservés.",confirm:"Retirer",cancel:"Annuler",
  codeHint:"Majuscules, chiffres et tiret bas, en commençant par une lettre. Il ne pourra plus être modifié.",badCode:"Utilisez des majuscules, des chiffres et le tiret bas, en commençant par une lettre.",
  badLabel:"Saisissez les deux noms (200 caractères au maximum).",choosePhase:"Choisissez la phase de la liste.",chooseKind:"Choisissez le type.",
  saved:"Enregistré.",notSaved:"Non enregistré : ",choose:"Choisir…",nameMissing:"Nom non disponible",none:"Rien dans cette liste."}
} as const;
class CallError extends Error{constructor(code:string,public status:number){super(code);}}
function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.slice("__Host-synq_ops_csrf=".length)):"";
}
async function call<V>(path:string,body?:unknown,signal?:AbortSignal):Promise<V>{
 const res=await fetch(base+path,{method:body===undefined?"GET":"POST",credentials:"same-origin",cache:"no-store",signal,
  headers:{Accept:"application/json",...(body===undefined?{}:{"Content-Type":"application/json","x-synq-ops-csrf":csrf()})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 let value:unknown=null;try{value=await res.json();}catch{/* below */}
 if(!res.ok)throw new CallError(value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable",res.status);
 return value as V;
}
const ALL_SCREENS:ScreenId[]=["M14-S01","M14-S02","M14-S03","M14-S04","M14-S05","M14-S06"];
export function M14ConfigPanel({lang,onChanged}:{lang:Locale;onChanged?:()=>void}){
 const t=T[lang];const {ask,dialog}=useConfirmDialog(lang);const staff=useStaffNames();
 const [state,setState]=useState<"loading"|"ready"|"denied"|"unavailable">("loading");
 const [entries,setEntries]=useState<Entry[]>([]),[status,setStatus]=useState<Record<string,number>|null>(null);
 const [notice,setNotice]=useState<{ok:boolean;text:string}|null>(null),[busy,setBusy]=useState(false);
 const [form,setForm]=useState({kind:"",code:"",phase:"",labelEn:"",labelFr:"",lat:false});const [tried,setTried]=useState(false);
 const intents=useRef(intentKeys());
 // SY-03: only the newest read may change the lists; an older, slower reply is aborted and ignored.
 const reads=useRef(new LoadFence());
 const load=useCallback(async()=>{
  const read=reads.current.begin();
  try{const [list,st]=await Promise.all([call<Entry[]>("config",undefined,read.signal),call<Record<string,number>>("config/status",undefined,read.signal)]);
   if(!read.current())return;setEntries(Array.isArray(list)?list:[]);setStatus(st);setState("ready");}
  catch(e){if(!read.current())return;setState(e instanceof CallError&&(e.status===401||e.status===403)?"denied":"unavailable");}
 },[]);
 useEffect(()=>{void load();const fence=reads.current;return()=>fence.cancel();},[load]);
 const name=(id:unknown)=>typeof id==="string"&&id?staff.people.find(p=>p.practitionerId.toLowerCase()===id.toLowerCase())?.displayName??t.nameMissing:"—";
 const run=async(path:string,body:Record<string,unknown>,after?:()=>void)=>{
  if(busy)return;setBusy(true);setNotice(null);
  const intent=intents.current.key(path,body);
  try{await call(path,{...body,commandId:intent.key});intents.current.done(intent.sig);setNotice({ok:true,text:t.saved});after?.();await load();onChanged?.();}
  catch(e){setNotice({ok:false,text:e instanceof CallError&&e.status===403?t.cannotChange:errorText(e instanceof Error?e.message:"operations_unavailable",lang)});}
  finally{setBusy(false);}
 };
 const codeBad=!CONFIG_CODE.test(form.code),labelBad=!form.labelEn.trim()||!form.labelFr.trim()||form.labelEn.length>200||form.labelFr.length>200;
 const phaseBad=form.kind==="CHECKLIST_ITEM"&&!form.phase;
 const propose=()=>{
  setTried(true);
  if(!form.kind||codeBad||labelBad||phaseBad)return;
  void run("config",{kind:form.kind,code:form.code,...(form.kind==="CHECKLIST_ITEM"?{phase:form.phase}:{}),labelEn:form.labelEn.trim(),labelFr:form.labelFr.trim(),requiresLaterality:form.kind==="PROCEDURE"&&form.lat},
   ()=>{setTried(false);setForm(f=>({...f,code:"",labelEn:"",labelFr:"",lat:false}));});
 };
 const decide=(e:Entry,activate:boolean)=>run("config/decision",{kind:e.kind,code:e.code,activate});
 const stillNeeded=[...new Set(ALL_SCREENS.flatMap(s=>missingConfig(s,status)))];
 const label=(e:Entry)=>lang==="fr"?e.labelFr:e.labelEn;
 if(state==="loading")return <Panel title={t.title}><StateMessage kind="loading" message={t.loading}/></Panel>;
 if(state==="denied")return <Panel title={t.title}><StateMessage kind="denied" message={t.denied}/></Panel>;
 if(state==="unavailable")return <Panel title={t.title}><StateMessage kind="unavailable" message={t.unavailable} onRetry={()=>{setState("loading");void load();}} retryLabel={t.retry} lang={lang}/></Panel>;
 return <Panel title={t.title} action={<PanelAction icon={RefreshCw} onClick={()=>void load()}>{t.refresh}</PanelAction>}>
  <p>{t.intro}</p>
  {stillNeeded.length>0&&<div role="status"><p>{entries.length===0?t.empty:t.missing}</p><ul>{stillNeeded.map(k=><li key={k}>{configKindLabel(k,lang)}</li>)}</ul></div>}
  <div role="status" aria-live="polite">{notice&&(notice.ok?<p>{notice.text}</p>:<StateMessage kind="error" message={notice.text}/>)}</div>
  {CONFIG_KINDS.map(kind=>{const rows=entries.filter(e=>e.kind===kind);return <section key={kind} aria-labelledby={"m14cfg-"+kind}>
   <h3 id={"m14cfg-"+kind}>{configKindLabel(kind,lang)}</h3>
   {rows.length===0?<StateMessage kind="empty" message={t.none}/>:<div role="region" aria-labelledby={"m14cfg-"+kind} tabIndex={0} style={{overflowX:"auto"}}><table>
    <thead><tr><th scope="col">{t.labelEn.replace(/ in English| en anglais/,"")}</th><th scope="col">{t.code}</th>{kind==="CHECKLIST_ITEM"&&<th scope="col">{t.phase}</th>}<th scope="col">{t.status}</th><th scope="col">{t.proposedBy}</th><th scope="col">{t.approvedBy}</th><th scope="col">{t.action}</th></tr></thead>
    <tbody>{rows.map(e=><tr key={e.kind+e.code}><td>{label(e)}</td><td>{e.code}</td>{kind==="CHECKLIST_ITEM"&&<td>{stateLabel(e.phase,lang)}</td>}
     <td><Badge tone={e.status==="ACTIVE"?"good":e.status==="DRAFT"?"warning":undefined}>{stateLabel(e.status==="DRAFT"?"PROPOSED":e.status,lang)}</Badge></td>
     <td>{name(e.createdBy)}</td><td>{name(e.approvedBy)}</td>
     <td>{e.status==="DRAFT"&&<button type="button" className="button button-secondary" disabled={busy} onClick={()=>void decide(e,true)}><Check aria-hidden="true"/>{t.approve}</button>}
      {e.status==="ACTIVE"&&<button type="button" className="button button-secondary" disabled={busy} onClick={()=>void ask({title:t.retireTitle,message:label(e)+". "+t.retireBody,confirmLabel:t.confirm,cancelLabel:t.cancel,tone:"danger"}).then(ok=>{if(ok)void decide(e,false);})}><Archive aria-hidden="true"/>{t.retire}</button>}</td></tr>)}</tbody></table></div>}
  </section>;})}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();propose();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.propose} columns={2}>
    <Field label={t.kind} lang={lang} required error={tried&&!form.kind?t.chooseKind:null}><select value={form.kind} onChange={e=>setForm(f=>({...f,kind:e.target.value,phase:"",lat:false}))}>
     <option value="">{t.choose}</option>{CONFIG_KINDS.map(k=><option key={k} value={k}>{configKindLabel(k,lang)}</option>)}</select></Field>
    {form.kind==="CHECKLIST_ITEM"&&<Field label={t.phase} lang={lang} required error={tried&&phaseBad?t.choosePhase:null}><select value={form.phase} onChange={e=>setForm(f=>({...f,phase:e.target.value}))}>
     <option value="">{t.choose}</option>{CONFIG_PHASES.map(p=><option key={p} value={p}>{configKindLabel("CHECKLIST_"+p,lang)}</option>)}</select></Field>}
    <Field label={t.code} lang={lang} required hint={t.codeHint} error={tried&&codeBad?t.badCode:null}><input value={form.code} maxLength={80} spellCheck={false} autoComplete="off" onChange={e=>setForm(f=>({...f,code:e.target.value.toUpperCase()}))}/></Field>
    <Field label={t.labelEn} lang={lang} required error={tried&&labelBad&&!form.labelEn.trim()?t.badLabel:null}><input value={form.labelEn} maxLength={200} autoComplete="off" onChange={e=>setForm(f=>({...f,labelEn:e.target.value}))}/></Field>
    <Field label={t.labelFr} lang={lang} required error={tried&&labelBad&&!form.labelFr.trim()?t.badLabel:null}><input value={form.labelFr} maxLength={200} autoComplete="off" onChange={e=>setForm(f=>({...f,labelFr:e.target.value}))}/></Field>
    {form.kind==="PROCEDURE"&&<CheckField label={t.laterality} lang={lang} checked={form.lat} onChange={v=>setForm(f=>({...f,lat:v}))}/>}
   </FormSection>
   <FormActions primary={t.propose} icon={<Send aria-hidden="true"/>} busy={busy}/>
  </form>
  {dialog}
 </Panel>;
}
