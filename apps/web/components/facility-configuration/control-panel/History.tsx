"use client";
/** The change history (drawing 23): who changed which setting or module, when, from what to what and why, newest first. Two kinds of source are put in one
 * line of time: the activity log, asked for changes of settings only, and the services that keep the values before and after themselves
 * (settings-history-services.ts). Each service decides whether this person may read it. A log line whose change a service tells is shown once, with the
 * values. A source that does not answer is named, and the others are still shown. */
import {ArrowRight,ChevronLeft,ChevronRight,Printer,RefreshCw,RotateCcw,Search} from "lucide-react";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import register from "../../../lib/facility-configuration/facility-settings.json";
import {call as operations} from "../../../lib/facility-configuration/api";
import {optionWord,type ProfileChange,type Setting} from "../../../lib/facility-configuration/facility-settings";
import {nameAndWords} from "../../../lib/facility-configuration/setting-view";
import {SERVICES,changeWords,covered,horizon,parseEntries,serviceUrl,settingOfLine,settingsByKey,toRead,type Entry,type Service,type Track} from "../../../lib/facility-configuration/settings-history-services";
import {STEPS,detailOf,historyQuery,stepOf,subjectOf,type Known,type Step} from "../../../lib/facility-configuration/settings-history";
import {dayAfter,daysBefore,parseActivity,specialActor,type ActivityRow} from "../../../lib/audit/activity";
import {call} from "../../../lib/audit/client";
import {readPeople,shownName,withLineNames,type People} from "../../../lib/audit/people";
import {facilityInstant,facilityToday,showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {readSettings,type SettingsChange} from "../../../lib/identity-and-access/admin-it/settings";
import {readTogether} from "../../../lib/same-moment-read";
import {StateMessage} from "../../dashboards/kit";
import {settingLabel,settingValue} from "../../identity-and-access/admin-it/settings-words";
import {readAuthorities} from "../../identity-and-access/admin-it/use-work";
import {DateInput} from "../../ui/DateInput";
import {printRegister} from "../../print/print-register";
import {areaName} from "../SettingsRegister";
import {AREA,SECTIONS,SECTION_OF,fieldWord,type Locale,type SectionKey} from "../text";
import {Head,Pill,styles,words,type PanelProps,type Tone} from "./parts";
import own from "./History.module.css";

const SHOWN=25,/** Pages read for one press while looking for one category. */READS_PER_PRESS=8,DAYS=30,LOG="log";
const TONE:Record<Step,Tone>={changed:"ok",approved:"ok",asked:"info",declined:"warn",withdrawn:"off",retired:"off",stopped:"bad"};
type Asked={from:string;to:string;staff:string};
/** One line of the page, from the log or from a service. at: milliseconds; told: the line came with its values from the service. */
type Line={id:string;at:string;ms:number;by:string;name:string;step:Step;module:string|null;section:Category;also:string|null;lines:string[];why:string;told:"values"|"no reason"|"no"};
/** A source as far as it was read. */
type Source=Track&{service:Service|null;rows:ActivityRow[];entries:Entry[];problem:Problem;modules:string[]|null;departments:boolean};
type Problem="login"|"denied"|"offline"|"failed"|null;
type Category=""|"modules"|"workflows"|"unsaid"|SectionKey;
type ModuleLog={log?:{id:string;from:boolean;to:boolean;reason:string;changedBy:string;changedAt:string}[]};
type RuleView={rules?:{key:string;enabled:boolean;defaultOn:boolean;version:number;changedAt:string|null;changedBy:string|null;reasonCode:string|null}[]};
/** Letters as typed in a search: small, without accents. */
const fold=(text:string)=>text.normalize("NFD").replace(/\p{M}+/gu,"").toLowerCase();
/** The setting a person looks for: every typed word stands in the name of the setting, its work area or the words of the change. */
export const settingFits=(line:{name:string;lines:string[];area:string},typed:string):boolean=>{
 const words=fold(typed).split(/\s+/).filter(Boolean),text=fold([line.name,line.area,...line.lines].join(" "));
 return words.every(w=>text.includes(w));
};
const problemOf=(status:number,code:string):Problem=>status===401?"login":status===403?"denied":code==="offline"?"offline":"failed";
const REGISTER=register as unknown as Setting[],BY_KEY=settingsByKey(REGISTER);
/** The work areas whose settings operations keeps: those the answer does not name are closed to this job. */
const OPERATIONS=[...new Set(REGISTER.filter(s=>/^\/api\/(?:operations\/proxy\/M\d\d\/facility-settings|blood-bank\/proxy\/facility-settings|billing-and-cashier\/proxy\/settings)$/.test(s.web.read??"")).map(s=>s.module))];
const begin=():Source[]=>[null,...SERVICES].map(service=>({id:service?.id??LOG,service,last:null,next:undefined,stopped:false,rows:[],entries:[],problem:null,modules:null,departments:false}));
/** Reads the next page of one source. A refusal or a failure stops this source only; what it gave before stays. */
async function readOn(src:Source,asked:Asked,key:string):Promise<Source>{
 const stop=(problem:Problem):Source=>({...src,stopped:true,problem});
 if(!src.service){
  const r=await call<unknown>("GET","activity",{query:{...JSON.parse(key) as Record<string,string>,limit:50,...(src.next?{cursor:src.next}:{})}});
  if(!r.ok)return stop(problemOf(r.status,r.code));
  const got=parseActivity(r.data);if(!got)return stop("failed");
  const rows=[...src.rows,...got.items],end=rows[rows.length-1];
  return {...src,rows,next:got.nextCursor,last:end?Date.parse(end.occurredAt):null,departments:!!got.departments};
 }
 try{
  const r=await readTogether(serviceUrl(src.service,asked.staff,instantsOf(asked),src.next?Number(src.next):0));
  if(!r.ok)return stop(problemOf(r.status,""));
  const got=parseEntries(r.json,src.service);if(!got)return stop("failed");
  const entries=[...src.entries,...got.items],end=entries[entries.length-1];
  return {...src,entries,next:got.next===null?null:String(got.next),last:end?Date.parse(end.at):null,modules:got.modules};
 }catch{return stop("offline");}
}
/** A chosen day as the hospital writes its dates. */
const showDay=(day:string)=>{const at=facilityInstant(day,"00:00");return at?showTime(at,{part:"date"}):day;};
const instantsOf=(a:Asked)=>({from:facilityInstant(a.from,"00:00"),to:facilityInstant(dayAfter(a.to),"00:00")});
const RULES=new Map(REGISTER.filter(s=>s.key.startsWith("workflowRules.")).map(s=>[s.key.slice("workflowRules.".length),s]));

/** What the services tell of their own last changes, in the reader's words. failed: at least one of them could not be read (a refusal is not a failure). */
async function readKnown(locale:Locale):Promise<{known:Known[];failed:boolean}>{
 const tr=words(locale),onOff=(on:boolean)=>on?tr("On","Activé"):tr("Off","Désactivé"),colon=tr(": "," : ");
 let failed=false;
 const read=async<T,>(url:string):Promise<T|null>=>{try{const r=await readTogether(url);if(!r.ok&&r.status!==403)failed=true;return r.ok?r.json as T:null;}catch{failed=true;return null;}};
 const signIn=async():Promise<SettingsChange[]>=>{
  const held=await readAuthorities();
  if(!held){failed=true;return [];}
  if(!held.includes("ONBOARD"))return [];
  const r=await readSettings();
  if(!r.ok){if(r.status!==403)failed=true;return [];}
  return [...r.data.log,...(r.data.pending?[r.data.pending]:[])];
 };
 const profile=async():Promise<ProfileChange[]>=>{try{return await operations<ProfileChange[]>("M29/facility-profile/history");}catch(e){if((e as {status?:number}).status!==403)failed=true;return [];}};
 const [modules,rules,access,fields]=await Promise.all([read<ModuleLog>("/api/identity-and-access/modules"),read<RuleView>("/api/hospital-settings/proxy/workflow-rules"),signIn(),profile()]);
 const known:Known[]=[];
 for(const m of modules?.log??[])known.push({at:m.changedAt,by:[m.changedBy],test:/^m33[.]signin[|]MODULE_SWITCHED$/,name:areaName(m.id,locale),lines:[`${onOff(m.from)} → ${onOff(m.to)}`],why:m.reason});
 for(const r of rules?.rules??[]){
  const s=RULES.get(r.key);if(!r.changedAt||!s)continue;
  // Only the first change says what stood before: the standard value. Later ones say the value now in use.
  known.push({at:r.changedAt,by:[r.changedBy],test:/[|]SETTINGS_WORKFLOW_RULE_CHANGED$/,module:s.module,name:nameAndWords(locale==="fr"?s.labelFr:s.labelEn).name,
   lines:[r.version===1?`${onOff(r.defaultOn)} → ${onOff(r.enabled)}`:"→ "+onOff(r.enabled)],why:r.reasonCode?optionWord({},r.reasonCode,locale):""});
 }
 for(const c of access){
  const lines=Object.entries(c.changes).map(([k,x])=>`${settingLabel(k,locale)}${colon}${settingValue(k,x.from,locale)} → ${settingValue(k,x.to,locale)}`),by=[c.proposedBy,c.decidedBy];
  known.push({at:c.proposedAt,by,test:/^m33[.]signin[|]SETTINGS_PROPOSED$/,lines,why:c.reason});
  if(c.decidedAt)known.push({at:c.decidedAt,by,test:c.approved?/^m33[.]signin[|]SETTINGS_CHANGED$/:/^m33[.]signin[|]SETTINGS_REFUSED$/,lines,why:c.approved?c.reason:c.note||c.reason});
 }
 for(const p of Array.isArray(fields)?fields:[])known.push({at:p.changedAt,by:[p.changedBy],test:/[|]FACILITY_PROFILE_CHANGED$/,lines:[[...new Set(p.changedFields.map(f=>fieldWord(f,locale)))].join(", ")],why:p.reason});
 return {known,failed};
}

export function History({locale,go}:PanelProps){
 const tr=words(locale),t=AREA[locale],zone=useFacilityProfile().timeZone??null;
 const [asked,setAsked]=useState<Asked|null>(null),[category,setCategory]=useState<Category>(""),[page,setPage]=useState(0),[turn,setTurn]=useState(0);
 // The setting looked for, as it is typed. It narrows what was read; "Look further back" reads on for it, as for a category.
 const [typed,setTyped]=useState("");
 const [people,setPeople]=useState<People|null>(null),[extra,setExtra]=useState<{known:Known[];failed:boolean}|null>(null);
 const [st,setSt]=useState<{sources:Source[];busy:boolean}>({sources:[],busy:true});
 const run=useRef(0),held=useRef<{key:string;sources:Source[]}>({key:"",sources:[]});

 useEffect(()=>{const c=new AbortController();void readPeople(c.signal).then(p=>{if(!c.signal.aborted)setPeople(p);});return()=>c.abort();},[]);
 useEffect(()=>{let live=true;void readKnown(locale).then(k=>{if(live)setExtra(k);});return()=>{live=false;};},[locale,turn]);
 // The days are the hospital's: they are known once its time zone is.
 useEffect(()=>{if(zone)setAsked(a=>a??{from:daysBefore(facilityToday(),DAYS-1),to:facilityToday(),staff:""});},[zone]);
 // Without the hospital profile the days cannot be known (it is tried again for eight seconds): the page then says so and does not wait for ever.
 const [noClock,setNoClock]=useState(false);
 useEffect(()=>{if(zone){setNoClock(false);return;}const wait=setTimeout(()=>setNoClock(true),12_000);return()=>clearTimeout(wait);},[zone]);
 useEffect(()=>{
  const actors=st.sources.flatMap(s=>[...s.rows.map(r=>r.actorRef),...s.entries.map(e=>e.by)]).filter(a=>!specialActor(a,locale));
  if(!people||!actors.length)return;
  const c=new AbortController();
  void withLineNames(people,actors,c.signal).then(p=>{if(!c.signal.aborted&&p&&p!==people)setPeople(p);});
  return()=>c.abort();
 },[people,st.sources,locale]);

 /** Every line that may be shown so far, newest first: what the services tell, and the lines of the log that no service tells. */
 const linesOf=useCallback((sources:Source[]):Line[]=>{
  const after=horizon(sources),told=sources.flatMap(s=>s.service?s.entries.map(entry=>({service:s.service!,entry})):[]);
  const own=told.map(({service,entry:e}):Line=>{
   const setting=BY_KEY.get(e.module+"|"+e.key),label=setting&&(locale==="fr"?setting.labelFr:setting.labelEn);
   return {id:service.id+e.id+e.step,at:e.at,ms:Date.parse(e.at),by:e.by,step:e.step,module:e.module,section:SECTION_OF[e.module??""]??"support",also:null,why:e.why,told:service.noReason?"no reason":"values",
    name:label?nameAndWords(label).name:(locale==="fr"?"Paramètre : ":"Setting: ")+(e.module&&!service.module?areaName(e.module,locale):locale==="fr"?service.fr:service.en),lines:changeWords(e,setting,locale)};
  });
  const log=sources.flatMap(s=>s.rows).filter(r=>!covered(r,told)).map((r):Line=>{
   const s=subjectOf(r,locale),more=detailOf(r,extra?.known??[]),named=settingOfLine(r,BY_KEY),module=more?.module??named?.module??s.module;
   return {id:r.eventId,at:r.occurredAt,ms:Date.parse(r.occurredAt),by:r.actorRef,step:stepOf(r),name:more?.name??(named?nameAndWords(locale==="fr"?named.labelFr:named.labelEn).name:s.name),module,section:module?SECTION_OF[module]??"support":(s.section as Category|null)??"unsaid",
    // A workflow rule is found under its own category and under Workflows.
    also:s.section,lines:more?.lines.filter(Boolean)??[],why:more?.why??"",told:more?"values":"no"};
  });
  return [...own,...log].filter(l=>l.ms>after).sort((a,b)=>b.ms-a.ms||(a.id<b.id?1:-1));
 },[locale,extra]);
 const linesRef=useRef(linesOf);linesRef.current=linesOf;
 const fits=useCallback((l:Line,word:string)=>!word.trim()||settingFits({name:l.name,lines:l.lines,area:l.module?areaName(l.module,locale):""},word),[locale]);
 const fitsRef=useRef(fits);fitsRef.current=fits;
 const wrong=!!asked&&asked.from>asked.to;
 const key=useMemo(()=>asked&&!wrong?JSON.stringify(historyQuery(asked.staff,instantsOf(asked))):"",[asked,wrong]);

 /** Reads on until there are enough lines to show, every source ended, or enough was read for one press. */
 const fill=useCallback(async(need:number,c:Category,from:Asked,word="")=>{
  const mine=++run.current,h=held.current;
  for(let n=0;n<READS_PER_PRESS;n++){
   const next=toRead(h.sources);
   if(!next.length||linesRef.current(h.sources).filter(l=>(!c||l.section===c||l.also===c)&&fitsRef.current(l,word)).length>=need)break;
   setSt({sources:h.sources,busy:true});
   const read=await Promise.all(h.sources.filter(s=>next.includes(s.id)).map(s=>readOn(s,from,h.key)));
   if(mine!==run.current)return;
   h.sources=h.sources.map(s=>read.find(r=>r.id===s.id)??s);
  }
  setSt({sources:h.sources,busy:false});
 },[]);
 useEffect(()=>{
  if(!key||!asked)return;
  if(held.current.key!==key)held.current={key,sources:begin()};
  setPage(0);void fill(SHOWN,category,asked);
  return()=>{run.current++;};
 },[key,asked,category,turn,fill]);

 const refresh=()=>{held.current={key:"",sources:[]};setTurn(n=>n+1);};
 const found=useMemo(()=>linesOf(st.sources).filter(l=>(!category||l.section===category||l.also===category)&&fits(l,typed)),[st.sources,linesOf,category,fits,typed]);
 const narrowed=!!category||!!typed.trim();
 const shown=found.slice(page*SHOWN,(page+1)*SHOWN),more=st.sources.some(s=>!s.stopped&&s.next!==null),back=horizon(st.sources);
 const step=(n:number)=>{setPage(n);if(found.length<(n+1)*SHOWN&&more&&asked)void fill((n+1)*SHOWN,category,asked,typed);};
 // One message for the whole page only when nothing answered; otherwise the sources without an answer are named above the lines.
 const all=st.sources.length>0&&st.sources.every(s=>s.stopped&&!s.rows.length&&!s.entries.length),has=(p:Problem)=>st.sources.some(s=>s.problem===p);
 const problem:Problem=has("login")?"login":!all?null:has("failed")?"failed":has("offline")?"offline":"denied";
 const nameOf=(s:Source)=>s.service?locale==="fr"?s.service.fr:s.service.en:tr("Activity log","Journal d’activité");
 const silent=st.sources.filter(s=>s.problem==="failed"||s.problem==="offline").map(nameOf);
 const closed=[...st.sources.filter(s=>s.problem==="denied").map(nameOf),...st.sources.flatMap(s=>s.modules?OPERATIONS.filter(m=>!s.modules!.includes(m)).map(m=>areaName(m,locale)):[])];
 const staff=useMemo(()=>[...(people?.byRef.values()??[])].map(p=>({ref:p.ref,name:shownName(people,p.ref,locale)+(p.number?" · "+p.number:"")})).sort((a,b)=>a.name.localeCompare(b.name)),[people,locale]);
 const who=(ref:string)=>{const p=people?.byRef.get(ref.toLowerCase());return specialActor(ref,locale)??(people?[shownName(people,ref,locale),p?.number].filter(Boolean).join(" · "):tr("Loading name…","Chargement du nom…"));};
 const change=(part:Partial<Asked>)=>setAsked(a=>a&&{...a,...part});
 const open=(section:Category,module:string|null)=>section==="unsaid"||!section?undefined:()=>module==="M29"?go("profile","areaProfile"):module&&module!=="M33"?go(section,module):go(section);
 const ends=tr("Your sign-in has ended. Sign in again.","Votre session est terminée. Connectez-vous à nouveau.");
 const printList=()=>{
  if(!asked)return;
  const chosen=[showDay(asked.from)+" – "+showDay(asked.to),category?tr("Category: ","Catégorie : ")+(category==="modules"?t.modules:category==="workflows"?t.workflows:category==="unsaid"?tr("Setting not named in the log","Paramètre non précisé dans le journal"):t[category as keyof typeof t] as string):"",
   asked.staff?tr("Person: ","Personne : ")+who(asked.staff):"",typed.trim()?tr("Setting: ","Paramètre : ")+typed.trim():"",
   more?tr("Changes read so far; older ones may exist.","Changements lus jusqu’ici ; il peut en exister de plus anciens."):""].filter(Boolean);
  printRegister({title:t.history,filters:chosen,table:{columns:[tr("When","Quand"),tr("Who","Qui"),tr("Setting","Paramètre"),tr("Step","Étape"),tr("Change","Changement"),tr("Reason","Motif")],
   rows:found.map(l=>[showTime(l.at),who(l.by),[l.name,l.module&&areaName(l.module,locale)!==l.name?areaName(l.module,locale):""].filter(Boolean).join(" · "),STEPS[l.step][locale==="fr"?1:0],l.lines.join(" ; "),l.why])}},locale);
 };

 return <>
  <Head about="history" locale={locale} title={t.history} note={tr("Who changed what, when and why.","Qui a changé quoi, quand et pourquoi.")}>
   {/* The list on paper: every change read so far for these choices, through the one print engine, with the choices written on it. */}
   <button type="button" className="button-secondary" aria-haspopup="dialog" disabled={!found.length} onClick={printList}><Printer aria-hidden="true"/>{tr("Print list","Imprimer la liste")}</button>
  </Head>
  {asked&&problem!=="denied"&&<div className={own.filters}>
   <label>{tr("Setting","Paramètre")}<span className={own.find}><Search aria-hidden="true"/><input type="search" value={typed} maxLength={80} autoComplete="off" placeholder={tr("Name of the setting","Nom du paramètre")} onChange={e=>{setTyped(e.target.value);setPage(0);}}/></span></label>
   <label>{tr("Category","Catégorie")}<select value={category} onChange={e=>setCategory(e.target.value as Category)}><option value="">{tr("Every category","Toutes les catégories")}</option>
    <option value="modules">{t.modules}</option><option value="workflows">{t.workflows}</option>{SECTIONS.map(s=><option key={s} value={s}>{t[s as keyof typeof t] as string}</option>)}<option value="unsaid">{tr("Setting not named in the log","Paramètre non précisé dans le journal")}</option></select></label>
   <label>{tr("Person","Personne")}<select value={asked.staff} onChange={e=>change({staff:e.target.value})}><option value="">{tr("Everyone","Tout le monde")}</option>{staff.map(p=><option key={p.ref} value={p.ref}>{p.name}</option>)}</select></label>
   <label>{tr("From","Du")}<DateInput type="date" value={asked.from} max={asked.to} onChange={e=>{if(e.target.value)change({from:e.target.value});}}/></label>
   <label>{tr("To","Au")}<DateInput type="date" value={asked.to} min={asked.from} max={facilityToday()} onChange={e=>{if(e.target.value)change({to:e.target.value});}}/></label>
  </div>}
  {st.sources.some(s=>s.departments)&&<p className={styles.n} role="status">{tr("From the activity log you see only the changes made by the staff of your department.","Dans le journal d’activité, vous voyez uniquement les changements faits par le personnel de votre service.")}</p>}
  {!problem&&silent.length>0&&<StateMessage kind="unavailable" lang={locale} message={tr("These did not answer, so some changes or values may be missing: ","Sans réponse de ces services, des changements ou des valeurs peuvent manquer : ")+silent.join(", ")+"."} onRetry={refresh}/>}
  {!problem&&closed.length>0&&<p className={styles.n} role="status">{tr("Your job may not read the setting changes of: ","Votre fonction n’a pas accès aux changements de paramètres de : ")+closed.join(", ")+"."}</p>}
  {extra?.failed&&!problem&&<StateMessage kind="unavailable" lang={locale} message={tr("Some old and new values could not be read. Refresh to try again.","Certaines anciennes et nouvelles valeurs n’ont pas pu être lues. Actualisez pour réessayer.")}/>}

  {wrong?<StateMessage kind="empty" lang={locale} message={tr("The first day is after the last day. Change one of them.","Le premier jour est après le dernier. Modifiez l’un des deux.")}/>
  :problem==="login"?<StateMessage kind="login" lang={locale} message={ends}/>
  :problem==="denied"?<StateMessage kind="denied" lang={locale} message={tr("Your job may not see the change history.","Votre fonction n’a pas accès à l’historique.")}/>
  :problem==="offline"?<StateMessage kind="unavailable" lang={locale} message={tr("No network. Connect this device and try again.","Pas de réseau. Reconnectez cet appareil et réessayez.")} onRetry={refresh}/>
  :problem?<StateMessage kind="error" lang={locale} message={tr("The change history could not be read.","L’historique n’a pas pu être lu.")} onRetry={refresh}/>
  :!asked&&noClock?<StateMessage kind="unavailable" lang={locale} message={tr("The hospital’s time zone could not be read. Reload the page to try again.","Le fuseau horaire de l’hôpital n’a pas pu être lu. Rechargez la page pour réessayer.")}/>
  :!asked||st.busy&&!shown.length?<StateMessage kind="loading" lang={locale} message={tr("Reading the changes…","Lecture des changements…")}/>
  :!shown.length?<StateMessage kind="empty" lang={locale} message={more?tr("Nothing found so far.","Rien trouvé pour l’instant."):tr("No change recorded for these choices.","Aucun changement enregistré pour ces choix.")}/>
  :<ul className={styles.rows} aria-busy={st.busy}>{shown.map(line=>{const to=open(line.section,line.module),area=line.module?areaName(line.module,locale):"";return <li key={line.id} className={styles.row}>
    <div className={own.line}>
     <span className={own.top}><h4>{line.name}</h4><Pill tone={TONE[line.step]}>{STEPS[line.step][locale==="fr"?1:0]}</Pill></span>
     {line.lines.map(x=><p key={x}>{x}</p>)}
     {line.told==="no"&&line.step!=="stopped"&&extra&&<p className={own.quiet}>{line.section==="unsaid"?tr("The log does not say which setting, nor its values.","Le journal ne dit pas quel paramètre, ni ses valeurs."):tr("The old and new values are not in the log. Open the setting to see the value in use.","L’ancienne et la nouvelle valeur ne sont pas dans le journal. Ouvrez le paramètre pour voir la valeur en vigueur.")}</p>}
     {line.why?<p>{tr("Reason: ","Motif : ")}{line.why}</p>:line.told==="no reason"&&<p className={own.quiet}>{tr("No reason is recorded for this setting.","Aucun motif n’est enregistré pour ce paramètre.")}</p>}
     <p className={own.quiet}>{[who(line.by),showTime(line.at),area!==line.name?area:""].filter(Boolean).join(" · ")}</p>
    </div>
    {to&&<button type="button" className={"button-secondary "+own.open} aria-label={tr("Open: ","Ouvrir : ")+line.name} onClick={to}><ArrowRight aria-hidden="true"/>{tr("Open","Ouvrir")}</button>}
   </li>;})}</ul>}

  {!problem&&!wrong&&asked&&!st.busy&&(found.length>0||more)&&<nav className={own.pages} aria-label={tr("Pages of the history","Pages de l’historique")}>
   <span className={styles.n} role="status">{shown.length?tr("Changes ","Changements ")+(page*SHOWN+1)+"–"+(page*SHOWN+shown.length):""}{narrowed&&more&&Number.isFinite(back)?(shown.length?" · ":"")+tr("Looked back to ","Recherche effectuée jusqu’au ")+showTime(new Date(back).toISOString()):""}</span>
   <span><button type="button" className="button-secondary" disabled={page===0} onClick={()=>step(page-1)}><ChevronLeft aria-hidden="true"/>{tr("Newer","Plus récent")}</button>
    {narrowed&&more&&found.length<(page+1)*SHOWN?<button type="button" className="button-secondary" onClick={()=>void fill((page+1)*SHOWN,category,asked,typed)}><RotateCcw aria-hidden="true"/>{tr("Look further back","Chercher plus loin")}</button>
    :<button type="button" className="button-secondary" disabled={found.length<=(page+1)*SHOWN&&!more} onClick={()=>step(page+1)}>{tr("Older","Plus ancien")}<ChevronRight aria-hidden="true"/></button>}</span></nav>}
 </>;
}
