"use client";
/** The journeys of the hospital in the control panel (drawing 23, "Workflows"): each one step by step, and on each step the settings that decide it,
 * changed in place. The journeys are data (lib/facility-configuration/workflows.json); the values are read from the service that owns them. */
import {ArrowLeft,ArrowRight,Baby,Banknote,Bed,BellRing,Boxes,CalendarClock,CalendarDays,ChartColumn,ChevronDown,ChevronRight,DoorOpen,Droplets,FlaskConical,Flower2,Globe,HandCoins,HeartPulse,IdCard,ListOrdered,Lock,LockKeyhole,Pill as PillIcon,Scan,Scissors,Search,Send,ShieldPlus,ShoppingCart,Siren,SlidersHorizontal,Smartphone,Stethoscope,TriangleAlert,UserPlus,UserRound,Utensils,Wallet,WifiOff,Workflow as WorkflowIcon,Wrench,X,Ambulance} from "lucide-react";
import Link from "next/link";
import {useContext,useEffect,useRef,useState} from "react";
import type {Dispatch,SetStateAction} from "react";
import register from "../../../lib/facility-configuration/facility-settings.json";
import {valueAt} from "../../../lib/facility-configuration/facility-settings";
import type {Setting} from "../../../lib/facility-configuration/facility-settings";
import {differs,nameAndWords} from "../../../lib/facility-configuration/setting-view";
import {programmeDisplayText} from "../../../lib/programmes/pages";
import {WORKFLOWS} from "../../../lib/facility-configuration/workflows";
import type {Workflow,WorkflowStep} from "../../../lib/facility-configuration/workflows";
import {ConfirmDialog,StateMessage} from "../../dashboards/kit";
import {SettingCard,useReads} from "../SettingsRegister";
import type {Reads} from "../SettingsRegister";
import {AREA} from "../text";
import type {Locale} from "../text";
import {Unsaved} from "../under-settings";
import {Head,styles,words} from "./parts";
import type {Icon,PanelProps} from "./parts";
import {Explain,Facts} from "../Explain";
import list from "../facility-configuration.module.css";
import own from "./Workflows.module.css";

/** A step may carry a safety rule that no hospital can switch off (docs/spec/04-configuration.md, "Fixed rules, never settings"). */
type Step=WorkflowStep&{fixedEn?:string;fixedFr?:string};
const ICONS:Record<string,Icon>={"user-plus":UserPlus,"list-ordered":ListOrdered,siren:Siren,stethoscope:Stethoscope,"flask-conical":FlaskConical,scan:Scan,pill:PillIcon,bed:Bed,scissors:Scissors,baby:Baby,droplets:Droplets,"heart-pulse":HeartPulse,"door-open":DoorOpen,"flower-2":Flower2,"calendar-days":CalendarDays,send:Send,"hand-coins":HandCoins,wallet:Wallet,"shield-plus":ShieldPlus,boxes:Boxes,"shopping-cart":ShoppingCart,wrench:Wrench,utensils:Utensils,ambulance:Ambulance,"id-card":IdCard,"calendar-clock":CalendarClock,banknote:Banknote,"bell-ring":BellRing,"triangle-alert":TriangleAlert,"lock-keyhole":LockKeyhole,globe:Globe,"chart-column":ChartColumn,smartphone:Smartphone,"wifi-off":WifiOff,"sliders-horizontal":SlidersHorizontal};

/* pure:start (tests/control_panel_workflows_page.test.mjs runs this part by itself) */
/** The groups of the list, in the order a patient, then the hospital behind the patient, meets them. */
export const GROUPS:{en:string;fr:string;ids:string[]}[]=[
 {en:"The patient comes",fr:"Le patient vient",ids:["registration","queue","appointments","referrals","portal"]},
 {en:"Care",fr:"Soins",ids:["emergency","consultation","laboratory","imaging","pharmacy","ward","theatre","maternity","blood","specialty","discharge","death"]},
 {en:"Money",fr:"Argent",ids:["pay-first","cashier","insurance"]},
 {en:"Stores and support",fr:"Magasins et services de soutien",ids:["stock","purchasing","equipment","kitchen","transport"]},
 {en:"Staff",fr:"Personnel",ids:["accounts","roster","payroll"]},
 {en:"Safety, reports and rules",fr:"Sécurité, rapports et règles",ids:["alerts","incidents","privacy","programmes","reports","offline","rules"]}];
/** Letters without accents or case, so that "resultat" finds "Résultat". */
const plain=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/’/g,"'").toLowerCase();
/** Does the journey, one of its steps or one of its settings carry every word looked for? Both languages count. */
export function found(w:Workflow,query:string,byKey:Map<string,Setting>):boolean{
 const text=plain([w.en,w.fr,w.introEn,w.introFr,...w.steps.flatMap(s=>[s.en,s.fr,s.whoEn,s.whoFr,...s.settings.flatMap(k=>{const x=byKey.get(k);return x?[x.labelEn,x.labelFr]:[];})])].join(" "));
 return plain(query).split(/\s+/).every(word=>text.includes(word));
}
/** The value in force; undefined when it was not read, or stands on another page. */
export function inForce(s:Setting,reads:Reads):unknown{
 const read=s.web.read?reads[s.web.read]:undefined;
 if(read?.state!=="ready")return undefined;
 if(s.web.module)return (read.data as {settings?:{key:string;value:unknown}[]}|undefined)?.settings?.find(x=>x.key===s.web.module!.key)?.value;
 return s.web.valuePath?valueAt(read.data,s.web.valuePath):undefined;
}
/** What the readings say about these settings. compared: those whose value and standard could be set side by side. */
export function tally(settings:Setting[],reads:Reads){
 const n={waiting:0,denied:0,failed:0,compared:0,different:0};
 for(const s of settings){
  // A part that is not installed on this server has no value to read: that is not a failed read.
  const read=reads[s.web.read],state=!s.web.read||read?.off?"ready":read?.state??"loading",other=differs(s,inForce(s,reads));
  if(state==="loading")n.waiting++;else if(state==="denied")n.denied++;else if(state==="failed")n.failed++;
  if(other!==null)n.compared++;
  if(other)n.different++;
 }
 return n;
}
/** "8 steps · 24 settings · 3 differ from the standard". The last part only once every value was read: a part of the answer would mislead. */
export function summary(steps:number,settings:number,n:ReturnType<typeof tally>|null,fr:boolean):string{
 const many=(k:number,one:string,more:string)=>k+" "+(k===1||(fr&&k===0)?one:more);
 const parts=[fr?many(steps,"étape","étapes"):many(steps,"step","steps"),fr?many(settings,"paramètre","paramètres"):many(settings,"setting","settings")];
 if(n&&n.compared>0&&!n.waiting&&!n.denied&&!n.failed)parts.push(n.different===0?fr?"aucun écart avec le standard":"none differs from the standard":fr?many(n.different,"diffère du standard","diffèrent du standard"):many(n.different,"differs from the standard","differ from the standard"));
 return parts.join(" · ");
}
/** Settings kept in a form of their own inside the panel: the section and the area where they are changed. */
export function formOf(s:Setting):[string,string]|null{
 return s.web.screen==="governance"?["clinical","areaGovernance"]:null;
}
/** The settings of a step shown at once; the rest, less important, is one press away. A single one is never hidden. */
export const FIRST=5;
export const shownFirst=<T,>(all:T[],open:boolean):T[]=>open||all.length<=FIRST+1?all:all.slice(0,FIRST);
/* pure:end */

const BY_KEY=new Map((register as unknown as Setting[]).map(s=>[s.key,s] as const));
const settingsOf=(steps:readonly {settings:string[]}[])=>steps.flatMap(s=>s.settings).flatMap(k=>BY_KEY.get(k)??[]);
const PARAM="journey";

/** The list of the journeys and, beside it, the open one. On a phone the list comes first and the journey takes its place. */
export function Workflows({locale,go}:PanelProps){
 const tr=words(locale),t=AREA[locale],fr=locale==="fr";
 const [chosen,setChosen]=useState(WORKFLOWS[0].id);
 const [opened,setOpened]=useState(false);
 const [query,setQuery]=useState("");
 // Every address read so far, whichever journey asked for it: a journey seen before keeps its full summary line.
 const [seen,setSeen]=useState<Reads>({});
 const pane=useRef<HTMLElement>(null),index=useRef<HTMLElement>(null),moved=useRef(false);
 // A value being changed and not saved asks before the journey closes. Inside the settings page its own list is used, so both ask alike.
 const outer=useContext(Unsaved),inner=useRef(new Set<string>()),dirty=outer??inner;
 const [asking,setAsking]=useState<{then:()=>void}|null>(null);
 const leave=(then:()=>void)=>{if(dirty.current.size>0)setAsking({then});else then();};
 useEffect(()=>{
  // A link may name the journey (?journey=laboratory).
  const asked=new URLSearchParams(window.location.search).get(PARAM);
  if(asked&&WORKFLOWS.some(w=>w.id===asked)){setChosen(asked);setOpened(true);}
 },[]);
 // The reader is taken to what was opened: the journey, or on the way back its line in the list.
 useEffect(()=>{
  if(!moved.current)return;
  moved.current=false;
  const at=opened?pane.current:index.current?.querySelector<HTMLElement>("[aria-current]");
  at?.focus({preventScroll:true});
  if(at&&(at.getBoundingClientRect().top<0||!opened))at.scrollIntoView({block:opened?"start":"center"});
 },[chosen,opened]);
 const show=(id:string|null)=>{
  if(id===chosen&&opened)return;
  leave(()=>{
   moved.current=true;
   if(id)setChosen(id);
   setOpened(id!==null);
   const url=new URL(window.location.href);
   if(id)url.searchParams.set(PARAM,id);else url.searchParams.delete(PARAM);
   window.history.replaceState(window.history.state,"",url);
  });
 };
 const q=query.trim(),hits=q?WORKFLOWS.filter(w=>found(w,q,BY_KEY)):WORKFLOWS;
 const open=WORKFLOWS.find(w=>w.id===chosen)!;
 return <Unsaved.Provider value={dirty}>
  <Head about="workflows" locale={locale} title={tr("Workflows","Parcours")} note={tr("How work goes through the hospital, step by step, and the settings that decide each step.","Comment le travail avance dans l’hôpital, étape par étape, et les paramètres qui décident de chaque étape.")}/>
  <div className={own.frame}><div className={own.split} data-open={opened||undefined}>
   <nav ref={index} className={own.index} aria-label={tr("Journeys","Parcours")}>
    <div className={list.search}><Search aria-hidden="true"/><input type="search" value={query} maxLength={80} autoComplete="off" aria-label={tr("Find a journey, a step or a setting","Chercher un parcours, une étape ou un paramètre")} placeholder={tr("Find a journey or a step","Chercher un parcours ou une étape")} onChange={e=>setQuery(e.target.value)}/>
     {query&&<button type="button" aria-label={t.clearSearch} title={t.clearSearch} onClick={()=>setQuery("")}><X aria-hidden="true"/></button>}</div>
    <p className="visually-hidden" role="status">{q?hits.length+" "+tr(hits.length===1?"journey found":"journeys found",hits.length<2?"parcours trouvé":"parcours trouvés"):""}</p>
    {hits.length===0&&<StateMessage kind="empty" message={tr("No journey, step or setting carries these words.","Aucun parcours, étape ou paramètre ne contient ces mots.")} action={<button type="button" className="button-secondary" onClick={()=>setQuery("")}><X aria-hidden="true"/>{t.clearSearch}</button>}/>}
    {GROUPS.map(g=>{
     const here=g.ids.flatMap(id=>hits.find(w=>w.id===id)??[]);
     return here.length>0&&<section key={g.en} aria-label={fr?g.fr:g.en}><h3>{fr?g.fr:g.en}</h3><ul>{here.map(w=>{
      const I=ICONS[w.icon]??WorkflowIcon,all=settingsOf(w.steps);
      return <li key={w.id}><button type="button" className={own.item} aria-current={w.id===chosen||undefined} onClick={()=>show(w.id)}>
       <I aria-hidden="true"/><span>{fr?w.fr:w.en}<small>{summary(w.steps.length,all.length,tally(all,seen),fr)}</small></span><ChevronRight aria-hidden="true" className={own.go}/></button></li>;})}</ul></section>;})}
   </nav>
   <section ref={pane} tabIndex={-1} className={own.journey} aria-labelledby="workflow-title" data-journey={open.id}>
    <button type="button" className={"button-secondary "+own.back} onClick={()=>show(null)}><ArrowLeft aria-hidden="true"/>{tr("All journeys","Tous les parcours")}</button>
    <Journey key={open.id} w={open} locale={locale} go={(section,area)=>leave(()=>go(section,area))} onRead={setSeen}/>
   </section>
  </div></div>
  <ConfirmDialog open={asking!==null} lang={locale} tone="primary" title={t.leaveTitle} message={t.leaveBody} confirmLabel={t.leave} cancelLabel={t.stay}
   onConfirm={()=>{const then=asking?.then;setAsking(null);dirty.current.clear();then?.();}} onCancel={()=>setAsking(null)}/>
 </Unsaved.Provider>;
}

/** One journey: its line of figures, what could not be read, and its numbered steps. Each address is read once for all its steps. */
function Journey({w,locale,go,onRead}:{w:Workflow;locale:Locale;go:PanelProps["go"];onRead:Dispatch<SetStateAction<Reads>>}){
 const tr=words(locale),fr=locale==="fr",I=ICONS[w.icon]??WorkflowIcon;
 const all=settingsOf(w.steps),{reads,load,reload}=useReads(all.map(s=>s.web.read).filter(Boolean));
 useEffect(()=>{onRead(old=>({...old,...Object.fromEntries(Object.entries(reads).filter(([,r])=>r.state!=="loading"))}));},[reads,onRead]);
 const n=tally(all,reads),apart=all.length-n.compared,offline=n.failed>0&&typeof navigator!=="undefined"&&navigator.onLine===false;
 return <>
  <header className={own.title}><I aria-hidden="true"/><div><div className={styles.headline}><h2 id="workflow-title">{fr?w.fr:w.en}</h2><Explain name={fr?w.fr:w.en} lead={fr?w.introFr:w.introEn} locale={locale}>
    <Facts rows={[[tr("How to read it","Comment le lire"),tr("The steps stand in the order of the work. Under each one are the settings that decide it; a change there counts for the whole hospital.","Les étapes suivent l’ordre du travail. Sous chacune se trouvent les paramètres qui en décident ; un changement vaut pour tout l’hôpital.")],
     [tr("Who takes part","Qui y participe"),[...new Set(w.steps.map(s=>fr?s.whoFr:s.whoEn))].join(", ")]]}/></Explain></div><p>{fr?w.introFr:w.introEn}</p>
   <p className={own.figures} role="status">{summary(w.steps.length,all.length,n,fr)}{n.waiting>0&&" · "+tr("reading the values…","lecture des valeurs…")}</p>
   {!n.waiting&&!n.failed&&!n.denied&&n.compared>0&&apart>0&&<p className={styles.n}>{tr(apart+(apart===1?" is not compared: a list, or a value kept on another page.":" are not compared: lists, or values kept on another page."),apart+(apart===1?" n’est pas comparé : une liste, ou une valeur gardée sur une autre page.":" ne sont pas comparés : des listes, ou des valeurs gardées sur une autre page."))}</p>}</div></header>
  {n.failed>0&&<StateMessage kind={offline?"unavailable":"error"} lang={locale} onRetry={reload} message={offline?tr("No connection. The values in force cannot be read now.","Pas de connexion. Les valeurs en vigueur ne peuvent pas être lues maintenant."):n.failed+" "+tr(n.failed===1?"setting could not be read.":"settings could not be read.",n.failed===1?"paramètre n’a pas pu être lu.":"paramètres n’ont pas pu être lus.")}/>}
  {n.denied>0&&<StateMessage kind="denied" lang={locale} message={tr("Your job may not see the value of "+n.denied+(n.denied===1?" setting of this journey.":" settings of this journey."),"Votre poste ne peut pas voir la valeur de "+n.denied+(n.denied===1?" paramètre de ce parcours.":" paramètres de ce parcours."))}/>}
  <ol className={own.steps}>{w.steps.map((s,i)=><StepCard key={s.id} s={s} w={w} no={i+1} locale={locale} reads={reads} load={load} go={go}/>)}</ol>
 </>;
}

/** One step: what happens and who does it, the way to its page, its fixed safety rule, and its settings. */
function StepCard({s,w,no,locale,reads,load,go}:{s:Step;w:Workflow;no:number;locale:Locale;reads:Reads;load:(url:string)=>Promise<void>;go:PanelProps["go"]}){
 const tr=words(locale),t=AREA[locale],fr=locale==="fr",name=fr?s.fr:s.en,fixed=fr?s.fixedFr:s.fixedEn;
 const at=(i:number)=>{const x=w.steps[i];return x?fr?x.fr:x.en:"";};
 const [open,setOpen]=useState(false);
 const all=settingsOf([s]),shown=shownFirst(all,open),rest=all.slice(shown.length),hidden=tally(rest,reads).different;
 return <li className={own.step}>
  <span className={own.no} aria-hidden="true">{no}</span>
  <div className={own.body}>
   <header><div><div className={styles.headline}><h3><span className="visually-hidden">{tr("Step","Étape")} {no}: </span>{name}</h3><Explain name={name} lead={tr(`Step ${no} of ${w.steps.length} of “${w.en}”.`,`Étape ${no} sur ${w.steps.length} de « ${w.fr} ».`)+" "+tr("Done by: ","Faite par : ")+(fr?s.whoFr:s.whoEn)+"."} locale={locale}>
     <Facts rows={[[tr("Comes after","Vient après"),at(no-2)],[tr("Then follows","Vient ensuite"),at(no)],[tr("Always on, never a setting","Toujours actif, jamais un paramètre"),fixed??""],
      [tr("What decides it","Ce qui en décide"),all.length?all.map(x=>programmeDisplayText(nameAndWords(fr?x.labelFr:x.labelEn).name,locale)).join("; "):tr("No setting: it is always done this way.","Aucun paramètre : elle se fait toujours ainsi.")]]}/></Explain></div><p><UserRound aria-hidden="true"/>{fr?s.whoFr:s.whoEn}</p></div>
    <Link className="button-secondary" href={s.route}><ArrowRight aria-hidden="true"/>{tr("Open the page","Ouvrir la page")}<span className="visually-hidden">: {name}</span></Link></header>
   {fixed&&<p className={own.fixed}><Lock aria-hidden="true"/><span><b>{tr("Always on, never a setting.","Toujours actif, jamais un paramètre.")}</b> {fixed}</span></p>}
   {all.length===0?<p className={styles.n}>{tr("This step has no setting.","Cette étape n’a pas de paramètre.")}</p>:
    <ul className={list.settings} aria-label={tr("Settings of this step","Paramètres de cette étape")}>{shown.map(x=>{
     const form=formOf(x);
     return <li key={x.key}><SettingCard s={x} locale={locale} read={x.web.read?reads[x.web.read]:undefined} reload={()=>{if(x.web.read)void load(x.web.read);}}/>
      {form&&<p className={own.form}><button type="button" className={list.link} onClick={()=>go(...form)}><SlidersHorizontal aria-hidden="true"/>{tr("Change it in its form in this panel","Le modifier dans son formulaire de ce panneau")}</button></p>}</li>;})}</ul>}
   {rest.length>0&&<button type="button" className={"button-secondary "+own.more} onClick={()=>setOpen(true)}><ChevronDown aria-hidden="true"/>{tr("Show "+rest.length+" more settings","Afficher "+rest.length+" autres paramètres")}{hidden>0&&" ("+hidden+" "+t.different.toLowerCase()+")"}</button>}
  </div>
 </li>;
}
