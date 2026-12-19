"use client";
import {Archive,Check,Flame,RefreshCw,Send,Settings,ShieldCheck,Stethoscope,Clock} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {StateMessage,useConfirmDialog} from "../dashboards/kit";
import {Pill} from "../drawn-work/DrawnWork";
import {NotConnected} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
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
 en:{title:"Theatre configuration",intro:"Chosen at installation; changed here afterwards. A second person approves.",
  loading:"Loading theatre configuration…",unavailable:"The theatre configuration could not be loaded. Nothing was changed.",retry:"Retry",refresh:"Refresh",
  denied:"Your role cannot view theatre configuration. Ask your administrator.",cannotChange:"Your role cannot change theatre configuration. Ask your administrator.",
  empty:"Nothing is configured yet. Before the theatre screens can be used, propose and have a second person approve:",missing:"Still needed before every theatre screen can be used:",
  kind:"Type",code:"Code",phase:"Checklist phase",labelEn:"Name in English",labelFr:"Name in French",laterality:"This procedure needs a side (left, right…)",
  status:"Status",proposedBy:"Proposed by",approvedBy:"Approved by",action:"Action",propose:"Propose entry",approve:"Approve (second person)",retire:"Retire",
  retireTitle:"Retire this entry?",retireBody:"It will no longer be offered on the theatre screens. Records that already use it are kept.",confirm:"Retire",cancel:"Cancel",
  codeHint:"Capital letters, digits and underscores, starting with a letter. It cannot be changed later.",badCode:"Use capital letters, digits and underscores, starting with a letter.",
  badLabel:"Enter both names (up to 200 characters).",choosePhase:"Choose the checklist phase.",chooseKind:"Choose the type.",
  saved:"Recorded.",notSaved:"Not recorded: ",choose:"Choose…",nameMissing:"Name not available",none:"Nothing in this list yet."},
 fr:{title:"Configuration du bloc opératoire",intro:"Choisis à l’installation ; modifiables ici avec approbation.",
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
const SECTIONS:{id:string;en:string;icon:typeof Settings;kinds:readonly string[]}[]=[
 {id:"rooms",en:"Rooms and hours",icon:Clock,kinds:["ROOM"]},
 {id:"procs",en:"Procedures",icon:Stethoscope,kinds:["PROCEDURE"]},
 {id:"recovery",en:"Recovery and consent",icon:ShieldCheck,kinds:["RECOVERY_CRITERION","DESTINATION","EMERGENCY_REASON"]},
 {id:"steril",en:"Sterilisation",icon:Flame,kinds:[]},
 {id:"safety",en:"Safety rules",icon:ShieldCheck,kinds:["CHECKLIST_ITEM","COUNT_ITEM","MONITORING_FIELD"]},
];
export function M14ConfigPanel({lang,onChanged}:{lang:Locale;onChanged?:()=>void}){
  const t=T[lang];const w=(k:string)=>w13(lang,k);const {ask,dialog}=useConfirmDialog(lang);const staff=useStaffNames();
  const [state,setState]=useState<"loading"|"ready"|"denied"|"unavailable">("loading");
  const [entries,setEntries]=useState<Entry[]>([]),[status,setStatus]=useState<Record<string,number>|null>(null);
  const [notice,setNotice]=useState<{ok:boolean;text:string}|null>(null),[busy,setBusy]=useState(false);
  const [form,setForm]=useState({kind:"",code:"",phase:"",labelEn:"",labelFr:"",lat:false});const [tried,setTried]=useState(false);
  const [section,setSection]=useState("rooms");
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
  const head=<div className="cx-head"><div className="cx-title"><span className="cx-mark" aria-hidden="true"><Settings/></span><div><h2>{w("Theatre settings")}</h2><p>{t.intro}</p></div></div>
   <div className="cx-acts"><button type="button" className="button-secondary b" onClick={()=>void load()}><RefreshCw aria-hidden="true"/><span>{t.refresh}</span></button></div></div>;
  if(state==="loading")return <>{head}<StateMessage kind="loading" message={t.loading}/></>;
  if(state==="denied")return <>{head}<StateMessage kind="denied" message={t.denied}/></>;
  if(state==="unavailable")return <>{head}<StateMessage kind="unavailable" message={t.unavailable} onRetry={()=>{setState("loading");void load();}} retryLabel={t.retry} lang={lang}/></>;
  const sec=SECTIONS.find(x=>x.id===section)??SECTIONS[0];
  const kinds=sec.kinds;
  const reasonLine=lang==="fr"?"Le service de stérilisation n’existe pas encore : durée de stérilité, test biologique et programmes ne peuvent pas être réglés ici.":"There is no sterilisation service yet: the sterile shelf life, the biological test and the steriliser programmes cannot be set here.";
  return <>
   {head}
   {stillNeeded.length>0&&<div className="tbb" role="status"><div><b>{entries.length===0?t.empty:t.missing}</b>{" "}<span>{stillNeeded.map(k=>configKindLabel(k,lang)).join(" · ")}</span></div></div>}
   <div role="status" aria-live="polite">{notice&&(notice.ok?<p className="fnote">{notice.text}</p>:<StateMessage kind="error" message={notice.text}/>)}</div>
   <div className="su">
    <nav className="su-nav" aria-label={w("Settings sections")}>{SECTIONS.map(x=><button key={x.id} type="button" style={{justifyContent:"flex-start",textAlign:"start"}} aria-current={x.id===sec.id} onClick={()=>setSection(x.id)}><x.icon aria-hidden="true"/><span>{w(x.en)}</span></button>)}</nav>
    <div className="su-body">
     <section className="cx-card su-panel"><header><h2>{w(sec.en)}</h2></header>
      <M14SettingRows section={sec.id} lang={lang}/>
      {kinds.length===0&&!SECTION_SETTINGS[sec.id]&&<NotConnected lang={lang} why={reasonLine}/>}
      {kinds.map(kind=>{const rows=entries.filter(e=>e.kind===kind);return <div key={kind} role="group" aria-labelledby={"m14cfg-"+kind}>
       <h3 id={"m14cfg-"+kind}>{configKindLabel(kind,lang)}</h3>
       {rows.length===0?<div className="cx-empty" role="status"><b>{t.none}</b></div>:<div className="cx-tb"><table className="list-rows">
        <thead><tr><th scope="col">{t.labelEn.replace(/ in English| en anglais/,"")}</th><th scope="col">{t.code}</th>{kind==="CHECKLIST_ITEM"&&<th scope="col">{t.phase}</th>}<th scope="col">{t.status}</th><th scope="col">{t.proposedBy}</th><th scope="col">{t.approvedBy}</th><th scope="col">{t.action}</th></tr></thead>
        <tbody>{rows.map(e=><tr key={e.kind+e.code}><td data-l={t.labelEn}><div>{label(e)}</div></td><td data-l={t.code}><div>{e.code}</div></td>{kind==="CHECKLIST_ITEM"&&<td data-l={t.phase}><div>{stateLabel(e.phase,lang)}</div></td>}
         <td data-l={t.status}><div><Pill tone={e.status==="ACTIVE"?"done":e.status==="DRAFT"?"waiting":"idle"}>{stateLabel(e.status==="DRAFT"?"PROPOSED":e.status,lang)}</Pill></div></td>
         <td data-l={t.proposedBy}><div>{name(e.createdBy)}</div></td><td data-l={t.approvedBy}><div>{name(e.approvedBy)}</div></td>
         <td data-action=""><div>{e.status==="DRAFT"&&<button type="button" className="button-secondary b" disabled={busy} onClick={()=>void decide(e,true)}><Check aria-hidden="true"/><span>{t.approve}</span></button>}
          {e.status==="ACTIVE"&&<button type="button" className="button-secondary b" disabled={busy} onClick={()=>void ask({title:t.retireTitle,message:label(e)+". "+t.retireBody,confirmLabel:t.confirm,cancelLabel:t.cancel,tone:"danger"}).then(ok=>{if(ok)void decide(e,false);})}><Archive aria-hidden="true"/><span>{t.retire}</span></button>}</div></td></tr>)}</tbody></table></div>}
      </div>;})}
     </section>
     {kinds.length>0&&<form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();propose();}}>
      <div className="ch"><h2>{sec.id==="rooms"?w("Add a room"):t.propose}</h2></div>
      <p className="fnote">{lang==="fr"?"Les champs marqués * sont obligatoires.":"Fields marked * are required."}</p>
      <div className="cx-fields">
       <label><span>{t.kind} *</span><select value={form.kind} aria-invalid={tried&&!form.kind} onChange={e=>setForm(f=>({...f,kind:e.target.value,phase:"",lat:false}))}>
        <option value="">{t.choose}</option>{kinds.map(k=><option key={k} value={k}>{configKindLabel(k,lang)}</option>)}</select>{tried&&!form.kind&&<small role="alert">{t.chooseKind}</small>}</label>
       {form.kind==="CHECKLIST_ITEM"&&<label><span>{t.phase} *</span><select value={form.phase} onChange={e=>setForm(f=>({...f,phase:e.target.value}))}>
        <option value="">{t.choose}</option>{CONFIG_PHASES.map(p=><option key={p} value={p}>{configKindLabel("CHECKLIST_"+p,lang)}</option>)}</select>{tried&&phaseBad&&<small role="alert">{t.choosePhase}</small>}</label>}
       <label><span>{t.code} *</span><input value={form.code} maxLength={80} spellCheck={false} autoComplete="off" onChange={e=>setForm(f=>({...f,code:e.target.value.toUpperCase()}))}/><small>{tried&&codeBad?t.badCode:t.codeHint}</small></label>
       <label><span>{sec.id==="rooms"&&form.kind==="ROOM"?w("Room name")+" (EN)":t.labelEn} *</span><input value={form.labelEn} maxLength={200} autoComplete="off" onChange={e=>setForm(f=>({...f,labelEn:e.target.value}))}/>{tried&&labelBad&&!form.labelEn.trim()&&<small role="alert">{t.badLabel}</small>}</label>
       <label><span>{t.labelFr} *</span><input value={form.labelFr} maxLength={200} autoComplete="off" onChange={e=>setForm(f=>({...f,labelFr:e.target.value}))}/>{tried&&labelBad&&!form.labelFr.trim()&&<small role="alert">{t.badLabel}</small>}</label>
       {form.kind==="PROCEDURE"&&<label className="chk w"><input type="checkbox" checked={form.lat} onChange={e=>setForm(f=>({...f,lat:e.target.checked}))}/> {t.laterality}</label>}
      </div>
      <div className="cx-row"><button type="submit" className="button-primary b" disabled={busy}><Send aria-hidden="true"/><span>{sec.id==="rooms"?w("Add a room"):t.propose}</span></button></div>
     </form>}
    </div>
   </div>
   {dialog}
  </>;
}

/**
 * The drawn setting rows of a theatre settings section (13-theatre.html) read from and saved to the real M14 facility settings
 * (GET/POST M14/facility-settings): Lists start at, Sterile shelf life, the daily test, pieces per set, consent validity.
 * The service checks the bounds and the permission (m14:configure) and writes the history; nothing is a sample value.
 */
type M14Setting={key:string;labelEn:string;labelFr:string;value:unknown;min:number;max:number;version:number};
const SECTION_SETTINGS:Record<string,{key:string;drawn:string;unit?:[string,string];time?:boolean}[]>={
 rooms:[{key:"theatre_list_start_minutes",drawn:"Lists start at",time:true}],
 recovery:[{key:"m14_consent_valid_days",drawn:"Record consent",unit:["days","jours"]}],
 steril:[{key:"cssd_sterile_shelf_life_days",drawn:"Sterile shelf life",unit:["days","jours"]},{key:"cssd_set_max_pieces",drawn:"Number of pieces",unit:["pieces","pièces"]},
  {key:"cssd_daily_test_required",drawn:"Daily test",unit:["1 = yes, 0 = no","1 = oui, 0 = non"]}],
};
const hhmm=(m:number)=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
function M14SettingRows({section,lang}:{section:string;lang:Locale}){
 const w=(k:string)=>w13(lang,k);const rows=SECTION_SETTINGS[section]??[];
 const [data,setData]=useState<{settings:M14Setting[];canEdit:boolean}|null|undefined>(undefined);
 const [draft,setDraft]=useState<Record<string,string>>({}),[why,setWhy]=useState(""),[msg,setMsg]=useState(""),[busy,setBusy]=useState(false);
 const intents=useRef(intentKeys());
 const load=useCallback(async()=>{try{setData(await call<{settings:M14Setting[];canEdit:boolean}>("facility-settings"));}catch{setData(null);}},[]);
 useEffect(()=>{if(rows.length)void load();},[load,rows.length]);
 if(!rows.length)return null;
 if(data===undefined)return <p className="fnote">…</p>;
 if(data===null)return <StateMessage kind="error" message={lang==="fr"?"Les paramètres n’ont pas pu être lus.":"The settings could not be read."}/>;
 const live=(k:string)=>data.settings.find(x=>x.key===k);
 const shown=(r:typeof rows[number])=>{const st=live(r.key);if(!st)return "";const v=Number(st.value);return r.time?hhmm(v):String(v);};
 const dirty=rows.filter(r=>r.key in draft&&draft[r.key]!==shown(r));
 const save=async()=>{
  if(busy||!dirty.length)return;
  if(why.trim().length<3){setMsg(lang==="fr"?"Donnez le motif du changement.":"Give the reason for the change.");return;}
  setBusy(true);setMsg("");
  try{for(const r of dirty){const st=live(r.key)!;const raw=draft[r.key].trim();
    const value=r.time?(/^\d{1,2}:\d{2}$/.test(raw)?Number(raw.split(":")[0])*60+Number(raw.split(":")[1]):NaN):Number(raw);
    const body={value,expectedVersion:st.version,reason:why.trim()};const intent=intents.current.key("facility-settings/"+r.key,body);
    await call("facility-settings/"+r.key,{...body,commandId:intent.key});intents.current.done(intent.sig);}
   setDraft({});setWhy("");setMsg(lang==="fr"?"Enregistré.":"Saved.");await load();}
  catch(e){setMsg(errorText(e instanceof Error?e.message:"operations_unavailable",lang));await load();}
  finally{setBusy(false);}
 };
 return <div role="group" aria-label={w("Settings")}>
  {rows.map(r=>{const st=live(r.key);return <div key={r.key} className="su-row"><div><b>{w(r.drawn)}</b>{st&&<small>{lang==="fr"?st.labelFr:st.labelEn}</small>}</div>
   <div className="su-in"><input aria-label={w(r.drawn)} disabled={!data.canEdit||!st} type={r.time?"time":"number"} value={r.key in draft?draft[r.key]:shown(r)}
    min={r.time?undefined:st?.min} max={r.time?undefined:st?.max} onChange={e=>setDraft(d=>({...d,[r.key]:e.target.value}))}/>{r.unit&&<b>{lang==="fr"?r.unit[1]:r.unit[0]}</b>}</div></div>;})}
  {data.canEdit&&<div className="su-bar"><span>{dirty.length?(lang==="fr"?"Changements non enregistrés":"Unsaved changes"):w("Change something first.")}</span>
   <input placeholder={lang==="fr"?"Motif du changement":"Reason for the change"} aria-label={lang==="fr"?"Motif du changement":"Reason for the change"} value={why} onChange={e=>setWhy(e.target.value)}/>
   <button type="button" className="button-secondary b" disabled={!dirty.length} onClick={()=>{setDraft({});setWhy("");}}>{w("Discard")}</button>
   <button type="button" className="button-primary b" disabled={!dirty.length||busy} onClick={()=>void save()}><Check aria-hidden="true"/><span>{lang==="fr"?"Enregistrer":"Save changes"}</span></button></div>}
  {msg&&<p className="fnote" role="status">{msg}</p>}
 </div>;
}
