"use client";
import {Archive,Check,Eye,Flame,RefreshCw,Send,Settings,ShieldCheck,Stethoscope,Clock,X,Plus,Undo2} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {InFrontDialog,StateMessage,useConfirmDialog} from "../dashboards/kit";
import {Pill} from "../drawn-work/DrawnWork";
import {NotConnected} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {stateLabel} from "../../lib/clinical/server-message";
import {answerCode,sameCommand} from "../../lib/answer-lost";
import {fetchTwice} from "./theatre-data";
import {LoadFence,CONFIG_CODE,CONFIG_PHASES,configKindLabel,errorText,intentKeys,missingConfig,type Locale,type ScreenId} from "../../lib/surgery-and-theatre/theatre-workflow";
import {codeFromName,standardToPropose} from "../../lib/surgery-and-theatre/standard-list";
import {DateInput} from "../ui/DateInput";
import {PrintListLink} from "../print-lists/PrintListLink";

/**
 * Theatre configuration (W3-03): rooms, procedures, surgical safety checklist items, monitoring fields, counts, recovery
 * criteria, destinations and emergency reasons. The service ships EMPTY and nothing is switched on here: one authorised
 * person proposes each entry (or the usual ones together, standard-list.ts), and a different person approves it before any theatre screen can use it (maker/checker,
 * enforced by M14Service). The service decides who may read, propose or approve; this panel only shows what it returns.
 */
type Entry={kind:string;code:string;phase:string|null;labelEn:string;labelFr:string;requiresLaterality:boolean;usualMinutes?:number|null;status:string;createdBy?:string|null;approvedBy?:string|null};
const base="/api/operations/proxy/M14/";
const T={
 en:{title:"Theatre configuration",intro:"Chosen at installation; changed here afterwards. A second person approves.",
  loading:"Loading theatre configuration…",unavailable:"The theatre configuration could not be loaded. Nothing was changed.",retry:"Retry",refresh:"Refresh",
  denied:"Your role cannot view theatre configuration. Ask your administrator.",cannotChange:"Your role cannot change theatre configuration. Ask your administrator.",
  empty:"Nothing is configured yet. Before the theatre screens can be used, propose and have a second person approve:",missing:"Still needed before every theatre screen can be used:",
  kind:"Type",code:"Code",phase:"Checklist phase",labelEn:"Name in English",labelFr:"Name in French",laterality:"This procedure needs a side (left, right…)",
  status:"Status",proposedBy:"Proposed by",approvedBy:"Approved by",action:"Action",propose:"Propose entry",approve:"Approve (second person)",retire:"Retire",
  retireTitle:"Retire this entry?",retireBody:"It will no longer be offered on the theatre screens. Records that already use it are kept.",confirm:"Retire",cancel:"Cancel",
  standard:"Propose the usual list",approveAll:"Approve all that wait (second person)",
  codeHint:"Filled in from the English name. Capital letters, digits and underscores, starting with a letter. It cannot be changed later.",badCode:"Use capital letters, digits and underscores, starting with a letter.",
  badLabel:"Enter both names (up to 200 characters).",choosePhase:"Choose the checklist phase.",chooseKind:"Choose the type.",
  saved:"Recorded.",notSaved:"Not recorded: ",choose:"Choose…",nameMissing:"Name not available",none:"Nothing in this list yet."},
 fr:{title:"Configuration du bloc opératoire",intro:"Choisis à l’installation ; modifiables ici avec approbation.",
  loading:"Chargement de la configuration du bloc…",unavailable:"La configuration du bloc n’a pas pu être chargée. Rien n’a été modifié.",retry:"Réessayer",refresh:"Actualiser",
  denied:"Votre rôle ne permet pas de voir la configuration du bloc. Adressez-vous à votre administrateur.",cannotChange:"Votre rôle ne permet pas de modifier la configuration du bloc. Adressez-vous à votre administrateur.",
  empty:"Rien n’est encore configuré. Avant d’utiliser les écrans du bloc, proposez puis faites approuver par une seconde personne :",missing:"Encore nécessaire avant que tous les écrans du bloc soient utilisables :",
  kind:"Type",code:"Code",phase:"Phase de la liste",labelEn:"Nom en anglais",labelFr:"Nom en français",laterality:"Cette intervention exige un côté (gauche, droite…)",
  status:"État",proposedBy:"Proposé par",approvedBy:"Approuvé par",action:"Action",propose:"Proposer l’entrée",approve:"Approuver (seconde personne)",retire:"Retirer",
  retireTitle:"Retirer cette entrée ?",retireBody:"Elle ne sera plus proposée sur les écrans du bloc. Les dossiers qui l’utilisent déjà sont conservés.",confirm:"Retirer",cancel:"Annuler",
  standard:"Proposer la liste habituelle",approveAll:"Approuver tout ce qui attend (seconde personne)",
  codeHint:"Rempli à partir du nom anglais. Majuscules, chiffres et tiret bas, en commençant par une lettre. Il ne pourra plus être modifié.",badCode:"Utilisez des majuscules, des chiffres et le tiret bas, en commençant par une lettre.",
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
 // A save whose answer was lost may be saved: the page says that it is not known yet, and the next press is the same command (lib/answer-lost.ts).
 const method=body===undefined?"GET":"POST",sent=body===undefined?null:sameCommand("operations",method,"M14/"+path,body,"");
 const refused=(code:string)=>{const error=answerCode("operations",method,path,code);sent?.settle(error);return error;};
 const send=()=>fetch(base+path,{method,credentials:"same-origin",cache:"no-store",signal,
  headers:{Accept:"application/json",...(body===undefined?{}:{"Content-Type":"application/json","x-synq-ops-csrf":csrf()})},...(body===undefined?{}:{body:JSON.stringify(sent?sent.command.body:body)})});
 const res=sent?await send().catch(()=>{throw new CallError(refused("operations_unavailable"),0);}):await fetchTwice(send,signal);
 let value:unknown=null;try{value=await res.json();}catch{/* below */}
 if(!res.ok)throw new CallError(refused(value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable"),res.status);
 sent?.settle(null);return value as V;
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
  // The surgeon and the anaesthetist open these settings from their menu (drawing 13). A job that may not propose or approve looks only: no form, no button.
  const mayPropose=useMayRead("theatreSettingsPropose"),mayDecide=useMayRead("theatreSettingsApprove");
  const t=T[lang];const w=(k:string)=>w13(lang,k);const {ask,dialog}=useConfirmDialog(lang);const staff=useStaffNames();
  const [state,setState]=useState<"loading"|"ready"|"denied"|"unavailable">("loading");
  const [entries,setEntries]=useState<Entry[]>([]),[status,setStatus]=useState<Record<string,number>|null>(null);
  const [notice,setNotice]=useState<{ok:boolean;text:string}|null>(null),[busy,setBusy]=useState(false);
  const [form,setForm]=useState({kind:"",code:"",phase:"",labelEn:"",labelFr:"",lat:false,usual:""});const [tried,setTried]=useState(false);
  const [section,setSection]=useState("rooms");
  /** The form that adds a room or proposes an entry: open in front of the lists, from the button of the page head. */
  const [adding,setAdding]=useState(false);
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
  const name=(id:unknown)=>typeof id==="string"&&id?colleague(staff,id)?.displayName??t.nameMissing:"—";
  const run=async(path:string,body:Record<string,unknown>,after?:()=>void)=>{
   if(busy)return;setBusy(true);setNotice(null);
   const intent=intents.current.key(path,body);
   try{await call(path,{...body,commandId:intent.key});intents.current.done(intent.sig);setNotice({ok:true,text:t.saved});after?.();await load();onChanged?.();}
   catch(e){/* Approving one's own entry is refused for its own reason, not for the job. */setNotice({ok:false,text:e instanceof CallError&&e.status===403&&e.message!=="maker_checker_denied"?t.cannotChange:errorText(e instanceof Error?e.message:"operations_unavailable",lang)});}
   finally{setBusy(false);}
  };
  /** Several entries with one press, each its own command and audit line; it stops at the first refusal and says what was saved. */
  const runAll=async(path:string,bodies:Record<string,unknown>[])=>{
   if(busy)return;setBusy(true);setNotice(null);let done=0;
   try{for(const body of bodies){const intent=intents.current.key(path,body);await call(path,{...body,commandId:intent.key});intents.current.done(intent.sig);done++;}
    setNotice({ok:true,text:t.saved+" "+done});}
   catch(e){setNotice({ok:false,text:(e instanceof CallError&&e.status===403&&e.message!=="maker_checker_denied"?t.cannotChange:errorText(e instanceof Error?e.message:"operations_unavailable",lang))+" "+done+" / "+bodies.length});}
   finally{await load();onChanged?.();setBusy(false);}
  };
  const sec=SECTIONS.find(x=>x.id===section)??SECTIONS[0];
  const kinds=sec.kinds;
  // A type chosen in another section is not kept; a section with one type has it chosen.
  const kind=kinds.includes(form.kind)?form.kind:kinds.length===1?kinds[0]:"";
  const standard=standardToPropose(entries),me=useCurrentStaff()?.toLowerCase();
  // Nobody approves an own entry (the service refuses it), so the button is not offered for it.
  const mine=(e:Entry)=>!!me&&String(e.createdBy).toLowerCase()===me,waiting=entries.filter(e=>e.status==="DRAFT"&&!mine(e));
  const codeBad=!CONFIG_CODE.test(form.code),labelBad=!form.labelEn.trim()||!form.labelFr.trim()||form.labelEn.length>200||form.labelFr.length>200;
  const phaseBad=kind==="CHECKLIST_ITEM"&&!form.phase;
  const usualBad=kind==="PROCEDURE"&&form.usual!==""&&!(/^\d{1,4}$/.test(form.usual)&&Number(form.usual)>=1&&Number(form.usual)<=1440);
  const propose=()=>{
   setTried(true);
   if(!kind||codeBad||labelBad||phaseBad||usualBad)return;
   void run("config",{kind,code:form.code,...(kind==="CHECKLIST_ITEM"?{phase:form.phase}:{}),labelEn:form.labelEn.trim(),labelFr:form.labelFr.trim(),requiresLaterality:kind==="PROCEDURE"&&form.lat,...(kind==="PROCEDURE"&&form.usual!==""?{usualMinutes:Number(form.usual)}:{})},
    ()=>{setTried(false);setAdding(false);setForm(f=>({...f,code:"",labelEn:"",labelFr:"",lat:false,usual:""}));});
  };
  const decide=(e:Entry,activate:boolean)=>run("config/decision",{kind:e.kind,code:e.code,activate});
  const stillNeeded=[...new Set(ALL_SCREENS.flatMap(s=>missingConfig(s,status)))];
  const label=(e:Entry)=>lang==="fr"?e.labelFr:e.labelEn;
  const head=<div className="cx-head"><div className="cx-title"><span className="cx-mark" aria-hidden="true"><Settings/></span><div><h2>{w("Theatre settings")}</h2><p>{t.intro}</p></div></div>
   <div className="cx-acts" data-head-actions="">{state==="ready"&&mayPropose&&kinds.length>0&&<button type="button" className="button-primary b" aria-haspopup="dialog" data-head-action="m14-config-add" onClick={()=>{setNotice(null);setTried(false);setAdding(true);}}><Plus aria-hidden="true"/><span>{sec.id==="rooms"?w("Add a room"):t.propose}</span></button>}
    {state==="ready"&&(sec.id==="rooms"||sec.id==="procs")&&<PrintListLink list={sec.id==="rooms"?"theatre-rooms":"theatre-procedures"} className="button-secondary b"/>}
    <button type="button" className="button-secondary b" onClick={()=>void load()}><RefreshCw aria-hidden="true"/><span>{t.refresh}</span></button></div></div>;
  if(state==="loading")return <>{head}<StateMessage kind="loading" message={t.loading}/></>;
  if(state==="denied")return <>{head}<StateMessage kind="denied" message={t.denied}/></>;
  if(state==="unavailable")return <>{head}<StateMessage kind="unavailable" message={t.unavailable} onRetry={()=>{setState("loading");void load();}} retryLabel={t.retry} lang={lang}/></>;
  const reasonLine=lang==="fr"?"Le service de stérilisation n’existe pas encore : durée de stérilité, test biologique et programmes ne peuvent pas être réglés ici.":"There is no sterilisation service yet: the sterile shelf life, the biological test and the steriliser programmes cannot be set here.";
  return <>
   {head}
   {stillNeeded.length>0&&<div className="tbb" role="status"><div><b>{entries.length===0?t.empty:t.missing}</b>{" "}<span>{stillNeeded.map(k=>configKindLabel(k,lang)).join(" · ")}</span></div></div>}
   {!mayPropose&&!mayDecide&&<p className="fnote" data-look-only=""><Eye aria-hidden="true"/> {lang==="fr"?"Lecture seule : votre poste ne permet pas de les modifier.":"You can read these settings. Your job cannot change them."}</p>}
   {/* A new theatre: the usual entries are proposed together, and the second person reads the list and approves it together. */}
   {(mayPropose&&stillNeeded.length>0&&standard.length>0||mayDecide&&waiting.length>1)&&<div className="cx-row">
    {mayPropose&&stillNeeded.length>0&&standard.length>0&&<button type="button" className="button-primary b" disabled={busy} onClick={()=>void runAll("config",standard.map(e=>({...e,requiresLaterality:e.requiresLaterality===true})))}><Send aria-hidden="true"/><span>{t.standard} ({standard.length})</span></button>}
    {mayDecide&&waiting.length>1&&<button type="button" className="button-secondary b" disabled={busy} onClick={()=>void ask({title:t.approveAll,message:waiting.map(label).join(" · "),confirmLabel:t.approveAll,cancelLabel:t.cancel,tone:"primary"}).then(ok=>{if(ok)void runAll("config/decision",waiting.map(e=>({kind:e.kind,code:e.code,activate:true})));})}><ShieldCheck aria-hidden="true"/><span>{t.approveAll} ({waiting.length})</span></button>}
   </div>}
   <div role="status" aria-live="polite">{!adding&&notice&&(notice.ok?<p className="fnote">{notice.text}</p>:<StateMessage kind="error" message={notice.text}/>)}</div>
   <div className="su">
    <nav className="su-nav" aria-label={w("Settings sections")}>{SECTIONS.map(x=><button key={x.id} type="button" style={{justifyContent:"flex-start",textAlign:"start"}} aria-current={x.id===sec.id} onClick={()=>setSection(x.id)}><x.icon aria-hidden="true"/><span>{w(x.en)}</span></button>)}</nav>
    <div className="su-body">
     <section className="cx-card su-panel"><header><h2>{w(sec.en)}</h2></header>
      <M14SettingRows section={sec.id} lang={lang}/>
      {kinds.length===0&&!SECTION_SETTINGS[sec.id]&&<NotConnected lang={lang} why={reasonLine}/>}
      {kinds.map(kind=>{const rows=entries.filter(e=>e.kind===kind);return <div key={kind} role="group" aria-labelledby={"m14cfg-"+kind}>
       <h3 id={"m14cfg-"+kind}>{kind==="ROOM"?w("Theatre rooms"):configKindLabel(kind,lang)}</h3>{kind==="ROOM"&&<p className="fnote">{w("Cases are booked into these rooms.")}</p>}
       {rows.length===0?<div className="cx-empty" role="status"><b>{t.none}</b></div>:<div className="cx-tb"><table className="list-rows">
        <thead><tr><th scope="col">{t.labelEn.replace(/ in English| en anglais/,"")}</th><th scope="col">{t.code}</th>{kind==="CHECKLIST_ITEM"&&<th scope="col">{t.phase}</th>}{kind==="PROCEDURE"&&<th scope="col">{w("Usual minutes")}</th>}<th scope="col">{t.status}</th><th scope="col">{t.proposedBy}</th><th scope="col">{t.approvedBy}</th><th scope="col">{t.action}</th></tr></thead>
        <tbody>{rows.map(e=><tr key={e.kind+e.code}><td data-l={t.labelEn}><div>{label(e)}</div></td><td data-l={t.code}><div>{e.code}</div></td>{kind==="CHECKLIST_ITEM"&&<td data-l={t.phase}><div>{stateLabel(e.phase,lang)}</div></td>}{kind==="PROCEDURE"&&<td data-l={w("Usual minutes")}><div>{e.usualMinutes??"—"}</div></td>}
         <td data-l={t.status}><div><Pill tone={e.status==="ACTIVE"?"done":e.status==="DRAFT"?"waiting":"idle"}>{stateLabel(e.status==="DRAFT"?"PROPOSED":e.status,lang)}</Pill></div></td>
         <td data-l={t.proposedBy}><div>{name(e.createdBy)}</div></td><td data-l={t.approvedBy}><div>{name(e.approvedBy)}</div></td>
         <td data-action=""><div>{mayDecide&&e.status==="DRAFT"&&!mine(e)&&<button type="button" className="button-secondary b" disabled={busy} onClick={()=>void decide(e,true)}><Check aria-hidden="true"/><span>{t.approve}</span></button>}
          {mayDecide&&e.status==="ACTIVE"&&<button type="button" className="button-secondary b" disabled={busy} onClick={()=>void ask({title:t.retireTitle,message:label(e)+". "+t.retireBody,confirmLabel:t.confirm,cancelLabel:t.cancel,tone:"danger"}).then(ok=>{if(ok)void decide(e,false);})}><Archive aria-hidden="true"/><span>{t.retire}</span></button>}</div></td></tr>)}</tbody></table></div>}
      </div>;})}
     </section>
    </div>
   </div>
   {/* The form opens in front of the lists, from the button of the page head: none stands under a list. */}
   {mayPropose&&kinds.length>0&&<InFrontDialog open={adding} onClose={()=>setAdding(false)} title={sec.id==="rooms"?w("Add a room"):t.propose} icon={Plus} lang={lang} busy={busy}>
     {adding&&notice&&!notice.ok&&<StateMessage kind="error" message={notice.text}/>}
     <form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();propose();}}>
      <p className="fnote">{lang==="fr"?"Les champs marqués * sont obligatoires.":"Fields marked * are required."}</p>
      <div className="cx-fields">
       <label><span>{t.kind} *</span><select value={kind} aria-invalid={tried&&!kind} onChange={e=>setForm(f=>({...f,kind:e.target.value,phase:"",lat:false}))}>
        <option value="">{t.choose}</option>{kinds.map(k=><option key={k} value={k}>{configKindLabel(k,lang)}</option>)}</select>{tried&&!kind&&<small role="alert">{t.chooseKind}</small>}</label>
       {kind==="CHECKLIST_ITEM"&&<label><span>{t.phase} *</span><select value={form.phase} onChange={e=>setForm(f=>({...f,phase:e.target.value}))}>
        <option value="">{t.choose}</option>{CONFIG_PHASES.map(p=><option key={p} value={p}>{configKindLabel("CHECKLIST_"+p,lang)}</option>)}</select>{tried&&phaseBad&&<small role="alert">{t.choosePhase}</small>}</label>}
       <label><span>{t.code} *</span><input value={form.code} maxLength={80} spellCheck={false} autoComplete="off" onChange={e=>setForm(f=>({...f,code:e.target.value.toUpperCase()}))}/><small>{tried&&codeBad?t.badCode:t.codeHint}</small></label>
       <label><span>{sec.id==="rooms"&&kind==="ROOM"?w("Room name")+" (EN)":t.labelEn} *</span><input value={form.labelEn} maxLength={200} autoComplete="off" onChange={e=>setForm(f=>({...f,labelEn:e.target.value,...(f.code===codeFromName(f.labelEn)?{code:codeFromName(e.target.value)}:{})}))}/>{tried&&labelBad&&!form.labelEn.trim()&&<small role="alert">{t.badLabel}</small>}</label>
       <label><span>{t.labelFr} *</span><input value={form.labelFr} maxLength={200} autoComplete="off" onChange={e=>setForm(f=>({...f,labelFr:e.target.value}))}/>{tried&&labelBad&&!form.labelFr.trim()&&<small role="alert">{t.badLabel}</small>}</label>
       {kind==="PROCEDURE"&&<label><span>{w("Usual minutes")}</span><input inputMode="numeric" value={form.usual} maxLength={4} autoComplete="off" onChange={e=>setForm(f=>({...f,usual:e.target.value}))}/><small role={tried&&usualBad?"alert":undefined}>{tried&&usualBad?w("Whole numbers only."):w("Usual duration, used to find room clashes.")}</small></label>}
       {kind==="PROCEDURE"&&<label className="chk w"><input type="checkbox" checked={form.lat} onChange={e=>setForm(f=>({...f,lat:e.target.checked}))}/> {t.laterality}</label>}
      </div>
      <div className="cx-row"><button type="submit" className="button-primary b" disabled={busy}><Send aria-hidden="true"/><span>{sec.id==="rooms"?w("Add a room"):t.propose}</span></button></div>
     </form>
   </InFrontDialog>}
   {dialog}
  </>;
}

/**
 * The drawn setting rows of a theatre settings section (13-theatre.html) read from and saved to the real M14 facility settings
 * (GET/POST M14/facility-settings): Lists start at, Sterile shelf life, the daily test, pieces per set, consent validity.
 * The service checks the bounds and the permission (m14:configure) and writes the history; nothing is a sample value.
 */
type M14Setting={key:string;labelEn:string;labelFr:string;value:unknown;min:number;max:number;version:number};
type M14Proposal={proposalId:string;key:string;value:unknown;reason:string;proposedBy:string;status:string};
type M14Settings={settings:M14Setting[];canEdit:boolean;twoPerson?:boolean;proposals?:M14Proposal[]};
const SECTION_SETTINGS:Record<string,{key:string;drawn:string;unit?:[string,string];time?:boolean;/** A setting that is on (1) or off (0): the words for each, never the figures. */choice?:[[string,string],[string,string]]}[]>={
 // theatre_readiness_check (V1328): on by default; off, the theatre nurse or the surgeon marks a case ready alone.
 rooms:[{key:"theatre_readiness_check",drawn:"Readiness before theatre",choice:[["Check needed","Contrôle exigé"],["No check","Pas de contrôle"]]},
  {key:"theatre_list_start_minutes",drawn:"Lists start at",time:true},{key:"theatre_turnover_minutes",drawn:"Time between two cases",unit:["min","min"]},{key:"settings_second_person",drawn:"Approve",choice:[["By a second person","Par une seconde personne"],["No second person","Sans seconde personne"]]},
  // V1315: the team is named and every item has a first count before "Start the operation" (safety checks, on by default).
  {key:"theatre_team_before_entry",drawn:"Name the team",choice:[["Before the start","Avant le début"],["Not required","Non exigé"]]},
  {key:"theatre_first_count_before_incision",drawn:"Counted",choice:[["Before the incision","Avant l’incision"],["Not required","Non exigé"]]}],
 recovery:[{key:"m14_consent_valid_days",drawn:"Record consent",unit:["days","jours"]},{key:"theatre_recovery_score_to_leave",drawn:"Recovery score needed to leave",unit:["/ 10","/ 10"]},
  {key:"theatre_consent_exception_confirm_hours",drawn:"Emergency consent exception confirmed within",unit:["hours","heures"]}],
 steril:[{key:"cssd_sterile_shelf_life_days",drawn:"Sterile shelf life",unit:["days","jours"]},{key:"cssd_set_max_pieces",drawn:"Number of pieces",unit:["pieces","pièces"]},
  {key:"cssd_daily_test_required",drawn:"Daily test",choice:[["Yes","Oui"],["No","Non"]]},
  // V1991: after a failed biological test nothing starts and nothing is released until a test passes (safety check, on by default).
  {key:"cssd_failed_biological_test_stops_steriliser",drawn:"Biological test",choice:[["A failed test stops the steriliser","Un test non conforme arrête le stérilisateur"],["Warning only","Avertissement seulement"]]},
  // V1673: a hospital with one person in sterilisation may let the starter of a cycle release it.
  {key:"cssd_release_needs_second_person",drawn:"Release or fail",choice:[["By a second person","Par une seconde personne"],["No second person","Sans seconde personne"]]},
  {key:"recovery_handover_needs_second_person",drawn:"Hand over from recovery",choice:[["To a second person","À une seconde personne"],["No second person","Sans seconde personne"]]}],
};
/** The stored label explains the figures 1 and 0; the page offers the words themselves, so that explanation is left out. */
const plainLabel=(s:string)=>s.replace(/\s*\(1 = [^)]*\)/g,"");
const hhmm=(m:number)=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
function M14SettingRows({section,lang}:{section:string;lang:Locale}){
 const w=(k:string)=>w13(lang,k);const rows=SECTION_SETTINGS[section]??[];
 const [data,setData]=useState<M14Settings|null|undefined>(undefined);
 const [draft,setDraft]=useState<Record<string,string>>({}),[why,setWhy]=useState(""),[msg,setMsg]=useState(""),[busy,setBusy]=useState(false);
 const intents=useRef(intentKeys());
 const load=useCallback(async()=>{try{setData(await call<M14Settings>("facility-settings"));}catch{setData(null);}},[]);
 useEffect(()=>{if(rows.length)void load();},[load,rows.length]);
 if(!rows.length)return null;
 if(data===undefined)return <p className="fnote">…</p>;
 if(data===null)return <StateMessage kind="error" message={lang==="fr"?"Les paramètres n’ont pas pu être lus.":"The settings could not be read."}/>;
 const live=(k:string)=>data.settings.find(x=>x.key===k);
 const shown=(r:typeof rows[number])=>{const st=live(r.key);if(!st)return "";const v=Number(st.value);return r.time?hhmm(v):String(v);};
 const dirty=rows.filter(r=>r.key in draft&&draft[r.key]!==shown(r));
 const save=async()=>{
  if(busy||!dirty.length)return;
  if(why.trim().length<5){setMsg(lang==="fr"?"Donnez le motif du changement (5 caractères au moins).":"Give the reason for the change (at least 5 characters).");return;}
  setBusy(true);setMsg("");
  try{for(const r of dirty){const st=live(r.key)!;const raw=draft[r.key].trim();
    const value=r.time?(/^\d{1,2}:\d{2}$/.test(raw)?Number(raw.split(":")[0])*60+Number(raw.split(":")[1]):NaN):Number(raw);
    const body={value,expectedVersion:st.version,reason:why.trim()};const intent=intents.current.key("facility-settings/"+r.key,body);
    await call("facility-settings/"+r.key,{...body,commandId:intent.key});intents.current.done(intent.sig);}
   setDraft({});setWhy("");setMsg(data?.twoPerson?w("Change waiting for a second person"):(lang==="fr"?"Enregistré.":"Saved."));await load();}
  catch(e){setMsg(errorText(e instanceof Error?e.message:"operations_unavailable",lang));await load();}
  finally{setBusy(false);}
 };
 // "A second person approves" (settings_second_person, V1070): open proposals are decided by someone else; the service refuses the proposer.
 const decide=async(p:M14Proposal,approve:boolean)=>{
  if(busy)return;
  const note=approve?"":why.trim();if(!approve&&note.length<3){setMsg(lang==="fr"?"Écrivez le motif du refus dans le champ Motif.":"Write the reason for refusing in the Reason field.");return;}
  setBusy(true);setMsg("");
  try{const body={approve,note};const intent=intents.current.key("facility-settings/proposals/"+p.proposalId,body);
   await call("facility-settings/proposals/"+p.proposalId+"/decision",{...body,commandId:intent.key});intents.current.done(intent.sig);await load();}
  catch(e){const code=e instanceof Error?e.message:"operations_unavailable";setMsg(code==="second_person_required"?w("You proposed it."):errorText(code,lang));await load();}
  finally{setBusy(false);}
 };
 const open=(data.proposals??[]).filter(p=>p.status==="PROPOSED"&&rows.some(r=>r.key===p.key));
 return <div role="group" aria-label={w("Settings")}>
  {open.map(p=>{const r=rows.find(x=>x.key===p.key)!;const v=Number(p.value);return <div key={p.proposalId} className="su-row"><div><b>{w(r.drawn)}: {r.time?hhmm(v):r.choice?r.choice[v===1?0:1][lang==="fr"?1:0]:String(p.value)}</b><small>{w("Change waiting for a second person")} · {p.reason}</small></div>
   {data.canEdit&&<div className="cx-row"><button type="button" className="button-primary b" disabled={busy} onClick={()=>void decide(p,true)}><Check aria-hidden="true"/><span>{w("Approve")}</span></button>
    <button type="button" className="button-secondary b" disabled={busy} onClick={()=>void decide(p,false)}><X aria-hidden="true"/><span>{w("Refuse")}</span></button></div>}</div>;})}
  {rows.map(r=>{const st=live(r.key);return <div key={r.key} className="su-row"><div><b>{w(r.drawn)}</b>{st&&<small>{r.time?(lang==="fr"?"Heure de début des programmes, chaque jour":"Time the theatre lists start each day"):plainLabel(lang==="fr"?st.labelFr:st.labelEn)}</small>}</div>
   <div className="su-in">{r.choice?<select aria-label={w(r.drawn)} disabled={!data.canEdit||!st} value={r.key in draft?draft[r.key]:shown(r)} onChange={e=>setDraft(d=>({...d,[r.key]:e.target.value}))}>
     {!st&&<option value="">—</option>}{r.choice.map((c,i)=><option key={i} value={i===0?"1":"0"}>{lang==="fr"?c[1]:c[0]}</option>)}</select>:<DateInput aria-label={w(r.drawn)} disabled={!data.canEdit||!st} type={r.time?"time":"number"} value={r.key in draft?draft[r.key]:shown(r)}
    min={r.time?undefined:st?.min} max={r.time?undefined:st?.max} onChange={e=>setDraft(d=>({...d,[r.key]:e.target.value}))}/>}{r.unit&&<b>{lang==="fr"?r.unit[1]:r.unit[0]}</b>}</div></div>;})}
  {data.canEdit&&<div className="su-bar"><span>{dirty.length?(lang==="fr"?"Changements non enregistrés":"Unsaved changes"):w("Change something first.")}</span>
   <input placeholder={lang==="fr"?"Motif du changement":"Reason for the change"} aria-label={lang==="fr"?"Motif du changement":"Reason for the change"} value={why} onChange={e=>setWhy(e.target.value)}/>
   <button type="button" className="button-secondary b" disabled={!dirty.length} onClick={()=>{setDraft({});setWhy("");}}><Undo2 aria-hidden="true"/><span>{w("Discard")}</span></button>
   <button type="button" className="button-primary b" disabled={!dirty.length||busy} onClick={()=>void save()}>{data.twoPerson?<Send aria-hidden="true"/>:<Check aria-hidden="true"/>}<span>{data.twoPerson?w("Send for approval"):(lang==="fr"?"Enregistrer":"Save changes")}</span></button></div>}
  {section==="steril"&&<div className="su-row"><div><b>{w("Rules")}</b><small>{w("These cannot be switched off.")}</small></div>
   <ul className="fnote">{["WHO surgical safety checklist","Instrument, sponge and needle counts",lang==="fr"?"Une charge dont l’indicateur est non conforme n’est jamais libérée":"A load with a failed indicator is never released"].map(k=><li key={k}><ShieldCheck aria-hidden="true"/> {w(k)} · {w("Always on")}</li>)}</ul></div>}
  {section==="steril"&&live("cssd_programmes")&&<ProgrammeRow st={live("cssd_programmes")!} lang={lang} canEdit={data.canEdit} twoPerson={!!data.twoPerson} reload={load}/>}
  {msg&&<p className="fnote" role="status">{msg}</p>}
 </div>;
}

type Programme={code:string;en:string;fr:string};
/** Drawn "Steriliser programmes" chips (Settings > Sterilisation): the M14 setting cssd_programmes, offered when a cycle is started. */
function ProgrammeRow({st,lang,canEdit,twoPerson,reload}:{st:M14Setting;lang:Locale;canEdit:boolean;twoPerson:boolean;reload:()=>Promise<void>}){
 const w=(k:string)=>w13(lang,k);
 const list=Array.isArray(st.value)?st.value as Programme[]:[];
 const [name,setName]=useState(""),[why,setWhy]=useState(""),[msg,setMsg]=useState(""),[busy,setBusy]=useState(false);
 const intents=useRef(intentKeys());
 const send=async(next:Programme[])=>{
  if(busy)return;
  if(why.trim().length<5){setMsg(lang==="fr"?"Donnez le motif du changement (5 caractères au moins).":"Give the reason for the change (at least 5 characters).");return;}
  setBusy(true);setMsg("");
  try{const body={value:next,expectedVersion:st.version,reason:why.trim()};const intent=intents.current.key("facility-settings/cssd_programmes",body);
   await call("facility-settings/cssd_programmes",{...body,commandId:intent.key});intents.current.done(intent.sig);
   setName("");setWhy("");setMsg(twoPerson?w("Change waiting for a second person"):(lang==="fr"?"Enregistré.":"Saved."));await reload();}
  catch(e){setMsg(errorText(e instanceof Error?e.message:"operations_unavailable",lang));}
  finally{setBusy(false);}
 };
 const add=()=>{const n=name.trim();if(!n)return;const code=n.normalize("NFD").replace(/[^A-Za-z0-9]+/g,"_").replace(/^_|_$/g,"").toUpperCase().slice(0,40);
  if(code.length<2||list.some(p=>p.code===code)){setMsg(lang==="fr"?"Ce programme existe déjà ou son nom est trop court.":"This programme exists already or its name is too short.");return;}
  void send([...list,{code,en:n,fr:n}]);};
 return <div className="su-row"><div><b>{w("Steriliser programmes")}</b><small>{lang==="fr"?st.labelFr:st.labelEn}</small></div>
  <div className="cx-row">{list.map(p=><span key={p.code} className="pill">{lang==="fr"?p.fr:p.en}{canEdit&&<button type="button" className="button-secondary b" disabled={busy||list.length<2} aria-label={w("Remove")+" "+(lang==="fr"?p.fr:p.en)} onClick={()=>void send(list.filter(x=>x.code!==p.code))}><X aria-hidden="true"/></button>}</span>)}</div>
  {canEdit&&<div className="su-in"><input aria-label={w("Steriliser programmes")} placeholder={lang==="fr"?"Nouveau programme":"New programme"} value={name} onChange={e=>setName(e.target.value)}/>
   <input aria-label={lang==="fr"?"Motif du changement":"Reason for the change"} placeholder={lang==="fr"?"Motif du changement":"Reason for the change"} value={why} onChange={e=>setWhy(e.target.value)}/>
   <button type="button" className="button-secondary b" disabled={busy||!name.trim()} onClick={add}><Plus aria-hidden="true"/><span>{lang==="fr"?"Ajouter":"Add"}</span></button></div>}
  {msg&&<p className="fnote" role="status">{msg}</p>}
 </div>;
}
