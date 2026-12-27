"use client";
/**
 * Activity log: who did what, when and with what result. A head of department sees the lines of that department, the administration of the hospital
 * and the IT department see all. The audit service decides which lines a person is given and records that the log was read, so pages already read are
 * kept and not asked for again. Kinds and words the service cannot search by are looked for here, a few pages at a time.
 */
import {shortCode} from "../../lib/registry/patient-number.mjs";
import Link from "next/link";
import {Ban,ChevronLeft,ChevronRight,CircleAlert,CircleCheck,Eye,FileSearch,History,LogIn,Printer,RotateCcw,Siren,UserSearch,X,type LucideIcon} from "lucide-react";
import {useCallback,useContext,useEffect,useMemo,useRef,useState} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {DateInput} from "../ui/DateInput";
import {ViewerAccess,useMayRead} from "../../lib/app-shell/viewer-access";
import {KINDS,RESULTS,dayAfter,daysBefore,matches,parseActivity,parseHealth,recordNumber,resultOf,serviceQuery,sortedHere,sourceWords,specialActor,subjectIsStaff,whatOf,
 type ActivityPage,type ActivityRow,type Asked,type Kind,type Result,type SourceHealth} from "../../lib/audit/activity";
import {call} from "../../lib/audit/client";
import {readPeople,shownName,withLineNames,type People} from "../../lib/audit/people";
import {facilityInstant,facilityToday,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {InFrontDialog,StateMessage,TabList,TabPanel} from "../dashboards/kit";
import {PatientPicker,usePatientIdentities} from "../shared-pickers/pickers";
import styles from "./activity-log.module.css";
import {departmentName as departmentIn} from "../../lib/service-names";

const SHOWN=25,/** Pages read for one press while looking for a kind or a word. */PAGES_PER_PRESS=5,DAYS=7;
const ICON:Record<Result,LucideIcon>={done:CircleCheck,refused:Ban,failed:CircleAlert};
type View="all"|"person"|"patient"|"emergency"|"signin";
type Problem="login"|"denied"|"unavailable"|null;
const problemOf=(status:number):Problem=>status===401?"login":status===403?"denied":"unavailable";
const lower=(s:string)=>s.toLowerCase();

export function ActivityLog(){
 const [shell]=useShellLanguage(),lang=shell==="fr"?"fr":"en",i=lang==="fr"?1:0,t=(en:string,fr:string)=>i?fr:en;
 const access=useContext(ViewerAccess),refused=access?.["M34.activity"]==="role",technical=access?.["M34.activityAll"]==="available";
 const [tab,setTab]=useState<"log"|"health">("log");
 return <div className={styles.page} data-activity-log="">
  <header className={styles.head}><div><h1>{t("Activity log","Journal d’activité")}</h1>
   <p className={styles.lead}>{t("Who did what, when, and with what result. Lines are only added, never changed.","Qui a fait quoi, quand et avec quel résultat. Les lignes s’ajoutent et ne sont jamais modifiées.")}</p></div></header>
  {refused?<StateMessage kind="denied" lang={lang} title={t("This page is not part of your job","Cette page ne fait pas partie de votre poste")} message={t("Heads of department see the log of their department. The hospital administration and the IT department see all of it.","Les chefs de service voient le journal de leur service. L’administration de l’hôpital et le service informatique voient tout le journal.")}/>
  :technical?<><TabList tabs={[{key:"log",label:t("Activity","Activité")},{key:"health",label:t("Technical health","État technique")}]} active={tab} onChange={setTab} label={t("Activity log","Journal d’activité")} idPrefix="activity"/>
    {/* The log stays in place behind the other tab: leaving and coming back does not read it again. */}
    <div role="tabpanel" id="activity-panel-log" aria-labelledby="activity-tab-log" hidden={tab!=="log"}><Log/></div>
    <TabPanel idPrefix="activity" tabKey="health" active={tab==="health"}><Health/></TabPanel></>
  :<Log/>}
 </div>;
}

function Log(){
 const [shell]=useShellLanguage(),lang=shell==="fr"?"fr":"en",i=lang==="fr"?1:0,t=(en:string,fr:string)=>i?fr:en;
 const profile=useFacilityProfile(),zone=profile.timeZone??null,mayNames=useMayRead("patients");
 const [asked,setAsked]=useState<Asked|null>(null),[find,setFind]=useState(""),[words,setWords]=useState(""),[view,setView]=useState<View>("all");
 const [people,setPeople]=useState<People|null>(null),[namesBusy,setNamesBusy]=useState(false);
 // rows: what this question has given so far. cursor: undefined before the first page, null after the last.
 const [st,setSt]=useState<{rows:ActivityRow[];cursor:string|null|undefined;scope:ActivityPage|null;busy:boolean;problem:Problem}>({rows:[],cursor:undefined,scope:null,busy:true,problem:null});
 const [page,setPage]=useState(0),[open,setOpen]=useState<ActivityRow|null>(null),[turn,setTurn]=useState(0);
 const run=useRef(0),held=useRef<{key:string;rows:ActivityRow[];cursor:string|null|undefined;scope:ActivityPage|null}>({key:"",rows:[],cursor:undefined,scope:null});

 useEffect(()=>{const c=new AbortController();void readPeople(c.signal).then(p=>{if(!c.signal.aborted)setPeople(p);});return()=>c.abort();},[]);
 // The days of the hospital, known once its time zone is.
 useEffect(()=>{if(!zone)return;const today=facilityToday();setAsked(a=>a??{from:daysBefore(today,DAYS-1),to:today,staff:"",patient:"",department:"",kind:"",result:""});},[zone]);
 useEffect(()=>{const timer=setTimeout(()=>setWords(find.trim()),400);return()=>clearTimeout(timer);},[find]);

 const departmentName=useCallback((code:string|null)=>code?departmentIn(people?.departments.get(code)??code,lang):"",[people,lang]);
 // The names of the people on the lines just read, for those the staff directory did not name (an account without a staff file, a reader without HR).
 useEffect(()=>{
  if(!people||!st.rows.length)return;
  const c=new AbortController();setNamesBusy(true);
  void withLineNames(people,st.rows.flatMap(r=>[...(specialActor(r.actorRef,lang)?[]:[r.actorRef]),...(r.subjectRef&&subjectIsStaff(r.source)?[r.subjectRef]:[])]),c.signal)
   .then(p=>{if(c.signal.aborted)return;setNamesBusy(false);if(p&&p!==people)setPeople(p);});
  return()=>c.abort();
 },[people,st.rows,lang]);
 const lineOf=useCallback((r:ActivityRow)=>{const p=people?.byRef.get(lower(r.actorRef));
  return [specialActor(r.actorRef,lang)??shownName(people,r.actorRef,lang),p?.number??"",departmentName(r.departmentCode)||departmentIn(p?.department,lang)||"",whatOf(r.action,lang),sourceWords(r.source,lang),RESULTS[resultOf(r.outcome)][i],r.subjectRef?recordNumber(r.subjectRef):""].join(" ");},[people,lang,i,departmentName]);
 const lineRef=useRef(lineOf);lineRef.current=lineOf;
 const kind=asked?.kind??"",here=sortedHere(kind)||!!words;
 const query=useMemo(()=>asked&&asked.from<=asked.to?serviceQuery(asked,{from:facilityInstant(asked.from,"00:00"),to:facilityInstant(dayAfter(asked.to),"00:00")}):null,[asked]);
 const key=query?JSON.stringify(query):"";

 /** Reads on until there are enough lines to show, the log ends, or enough pages were read for one press. */
 const fill=useCallback(async(need:number,narrow:boolean,k:""|Kind,w:string)=>{
  const mine=++run.current,h=held.current;
  const enough=()=>h.rows.filter(r=>matches(r,k,w,w?lineRef.current(r):"")).length>=need;
  for(let n=0;n<PAGES_PER_PRESS&&h.cursor!==null&&!enough();n++){
   setSt({rows:h.rows,cursor:h.cursor,scope:h.scope,busy:true,problem:null});
   const r=await call<unknown>("GET","activity",{query:{...JSON.parse(h.key) as Record<string,string>,limit:narrow?100:SHOWN,...(h.cursor?{cursor:h.cursor}:{})}});
   if(mine!==run.current)return;
   const got=r.ok?parseActivity(r.data):null;
   if(!got){setSt({rows:h.rows,cursor:h.cursor,scope:h.scope,busy:false,problem:r.ok?"unavailable":problemOf(r.status)});return;}
   h.rows=[...h.rows,...got.items];h.cursor=got.nextCursor;h.scope=got;
  }
  setSt({rows:h.rows,cursor:h.cursor,scope:h.scope,busy:false,problem:null});
 },[]);
 useEffect(()=>{
  if(!key)return;
  if(held.current.key!==key)held.current={key,rows:[],cursor:undefined,scope:null};
  setPage(0);void fill(SHOWN,here,kind,words);
  return()=>{run.current++;};
 },[key,here,kind,words,turn,fill]);

 const found=useMemo(()=>st.rows.filter(r=>matches(r,kind,words,words?lineOf(r):"")),[st.rows,kind,words,lineOf]);
 const shown=found.slice(page*SHOWN,(page+1)*SHOWN),more=st.cursor!==null&&st.cursor!==undefined,last=st.rows[st.rows.length-1];
 const patients=useMemo(()=>[...new Set([...shown.flatMap(r=>r.subjectRef&&!subjectIsStaff(r.source)?[r.subjectRef]:[]),...(asked?.patient?[asked.patient]:[])])],[shown,asked?.patient]);
 const names=usePatientIdentities(mayNames?patients:[]);
 const about=(r:ActivityRow):string=>{
  if(!r.subjectRef)return "–";
  if(subjectIsStaff(r.source)){const p=people?.byRef.get(lower(r.subjectRef));return !p&&(!people||namesBusy)?t("Loading name…","Chargement du nom…"):shownName(people,r.subjectRef,lang)+(p&&!p.name&&p.number?" · "+p.number:"");}
  const who=mayNames?names[r.subjectRef]:undefined;
  return who?.loading?t("Loading name…","Chargement du nom…"):who?.name??t("Record no. ","Dossier n° ")+recordNumber(r.subjectRef);
 };
 const who=(r:ActivityRow)=>{const p=people?.byRef.get(lower(r.actorRef));
  return {name:specialActor(r.actorRef,lang)??(!p&&(!people||namesBusy)?t("Loading name…","Chargement du nom…"):shownName(people,r.actorRef,lang)),number:p?.number??null,department:departmentName(r.departmentCode)||departmentIn(p?.department,lang)||null};};

 const change=(part:Partial<Asked>,next?:View)=>{setAsked(a=>a&&{...a,...part});if(next)setView(next);};
 const start=(v:View)=>{setFind("");setWords("");
  // "Person" and "patient" wait for the choice; what was chosen before stays chosen.
  change(v==="person"?{patient:"",kind:""}:v==="patient"?{staff:"",kind:"record"}:{staff:"",patient:"",kind:v==="all"?"":v},v);};
 const own=st.scope?.departments,current=st.scope?.departmentsCurrent!==false;
 // A head for whom nothing can be shown: the sentence at the top says why and who can help, so no "nothing recorded" beside it.
 const blind=!!own&&(!current||!own.length);
 const departments=useMemo(()=>{
  // A head chooses among the departments they head, the others among all departments of the hospital.
  const list=own?own.map(c=>[c,departmentName(c)] as const):own===null?[...(people?.departments??[])].map(([c,n])=>[c,departmentIn(n,lang)] as const):[];
  return [...list].sort((a,b)=>a[1].localeCompare(b[1]));
 },[own,people,departmentName]);
 const staff=useMemo(()=>[...(people?.byRef.values()??[])].map(p=>({...p,name:shownName(people,p.ref,lang)})).sort((a,b)=>a.name.localeCompare(b.name)),[people,lang]);
 const print=asked?"/workforce/print-lists/activity-log?"+new URLSearchParams(Object.entries(asked).filter(([,v])=>v)):"";
 const step=(n:number)=>{setPage(n);if(found.length<(n+1)*SHOWN&&more)void fill((n+1)*SHOWN,here,kind,words);};

 if(st.problem==="denied"&&!st.rows.length)return <StateMessage kind="denied" lang={lang} title={t("You may not see this log","Vous ne pouvez pas voir ce journal")} message={t("Heads of department see the log of their department. Ask the administrator if you need more.","Les chefs de service voient le journal de leur service. Demandez à l’administrateur si vous avez besoin de plus.")}/>;
 if(st.problem==="login")return <StateMessage kind="login" lang={lang} message={t("Your sign-in has ended. Sign in again.","Votre session est terminée. Connectez-vous à nouveau.")}/>;
 const VIEWS:[View,LucideIcon,string][]=[["all",History,t("All activity","Toute l’activité")],["person",UserSearch,t("Everything this person did","Tout ce que cette personne a fait")],["patient",FileSearch,t("Everyone who opened this patient’s record","Toutes les personnes qui ont ouvert ce dossier")],["emergency",Siren,t("Emergency access","Accès d’urgence")],["signin",LogIn,t("Sign-ins","Connexions")]];
 return <div className={styles.page}>
  {st.scope&&(!current&&own!==null?<p className={styles.scope} data-tone="warn" data-activity-scope="stale" role="status">{t("Nothing is shown because the list of who works in which department is missing or too old. It is sent again automatically. If this message stays, tell the IT department.","Rien n’est affiché parce que la liste du personnel par service manque ou est trop ancienne. Elle est renvoyée automatiquement. Si ce message reste, prévenez le service informatique.")}</p>
   :own&&!own.length?<p className={styles.scope} data-tone="warn" data-activity-scope="none" role="status">{t("Nothing is shown because your sign-in is not linked to a department you head. Human resources can link it to your department.","Rien n’est affiché parce que votre compte n’est lié à aucun service dont vous êtes le chef. Les ressources humaines peuvent le lier à votre service.")}</p>
   :<p className={styles.scope} data-activity-scope={own?"department":"hospital"}>{own?t("You see the activity of your department only: ","Vous voyez uniquement l’activité de votre service : ")+own.map(departmentName).join(", ")+".":t("You see the activity of the whole hospital.","Vous voyez l’activité de tout l’hôpital.")}</p>)}
  <div className={styles.views} role="group" aria-label={t("Ready views","Vues prêtes")}>{VIEWS.filter(([v])=>v!=="patient"||mayNames).map(([v,I,l])=><button key={v} type="button" className="button-secondary" aria-pressed={view===v} data-activity-view={v} onClick={()=>start(v)}><I aria-hidden="true"/>{l}</button>)}</div>
  {asked&&<div className={styles.filters}>
   <label>{t("Search","Chercher")}<input type="search" value={find} maxLength={80} placeholder={t("Name, action, department…","Nom, action, service…")} onChange={e=>setFind(e.target.value)}/></label>
   <label>{t("From","Du")}<DateInput type="date" value={asked.from} max={asked.to} onChange={e=>{if(e.target.value)change({from:e.target.value});}}/></label>
   <label>{t("To","Au")}<DateInput type="date" value={asked.to} min={asked.from} max={facilityToday()} onChange={e=>{if(e.target.value)change({to:e.target.value});}}/></label>
   <label>{t("Person","Personne")}<select value={asked.staff} data-activity-person="" onChange={e=>change({staff:e.target.value})}><option value="">{view==="person"?t("Choose a person","Choisir une personne"):t("Everyone","Tout le monde")}</option>
    {asked.staff&&!staff.some(p=>p.ref===asked.staff)&&<option value={asked.staff}>{shownName(people,asked.staff,lang)}</option>}
    {staff.map(p=><option key={p.ref} value={p.ref}>{p.name+(p.number?" · "+p.number:"")+(p.department?" · "+departmentIn(p.department,lang):"")}</option>)}</select></label>
   {departments.length>1&&<label>{t("Department","Service")}<select value={asked.department} data-activity-department="" onChange={e=>change({department:e.target.value})}><option value="">{own?t("All my departments","Tous mes services"):t("All departments","Tous les services")}</option>{departments.map(([c,n])=><option key={c} value={c}>{n}</option>)}</select></label>}
   <label>{t("Kind","Type")}<select value={kind} data-activity-kind="" onChange={e=>{const k=e.target.value as ""|Kind;change({kind:k},k==="signin"||k==="emergency"?k:view==="signin"||view==="emergency"||view==="patient"&&k!=="record"?"all":view);}}><option value="">{t("Every kind","Tous les types")}</option>{Object.entries(KINDS).map(([k,l])=><option key={k} value={k}>{l[i]}</option>)}</select></label>
   <label>{t("Result","Résultat")}<select value={asked.result} data-activity-result="" onChange={e=>change({result:e.target.value as ""|Result})}><option value="">{t("Every result","Tous les résultats")}</option>{Object.entries(RESULTS).map(([k,l])=><option key={k} value={k}>{l[i]}</option>)}</select></label>
  </div>}
  {asked?.patient?<p className={styles.chosen}><strong>{t("Patient: ","Patient : ")}{names[asked.patient]?.name??t("Record no. ","Dossier n° ")+recordNumber(asked.patient)}</strong><button type="button" className="button-secondary" onClick={()=>change({patient:""})}><X aria-hidden="true"/>{t("Choose another patient","Choisir un autre patient")}</button></p>
   :view==="patient"&&<section className={styles.picker} aria-label={t("Choose the patient","Choisir le patient")}><PatientPicker id="activity-patient" value="" lang={lang} label={t("Choose the patient","Choisir le patient")} onChange={id=>{if(id)change({patient:id});}}/></section>}
  <div className={styles.actions}><Link className="button-secondary" href={print||"/workforce/print-lists/activity-log"} prefetch={false} data-activity-print=""><Printer aria-hidden="true"/>{t("Print or export for Excel","Imprimer ou exporter pour Excel")}</Link></div>

  {st.problem?<StateMessage kind="unavailable" lang={lang} message={t("The activity log could not be read.","Le journal d’activité n’a pas pu être lu.")} onRetry={()=>setTurn(n=>n+1)}/>
  :asked&&asked.from>asked.to?<StateMessage kind="empty" lang={lang} message={t("The first day is after the last day. Change one of them.","Le premier jour est après le dernier. Modifiez l’un des deux.")}/>
  :!asked||st.busy&&!shown.length?<StateMessage kind="loading" lang={lang} message={t("Reading the log…","Lecture du journal…")}/>
  :blind?null:!shown.length?<StateMessage kind="empty" lang={lang} message={more?t("Nothing found so far.","Rien trouvé pour l’instant."):t("No activity recorded for these choices.","Aucune activité enregistrée pour ces choix.")}/>
  :<div className="list-rows-wrap"><table className="list-rows" aria-busy={st.busy} data-activity-rows="">
    <caption className="visually-hidden">{t("Activity log","Journal d’activité")}</caption>
    <thead><tr><th scope="col">{t("When","Quand")}</th><th scope="col">{t("Who","Qui")}</th><th scope="col">{t("What","Action")}</th><th scope="col">{t("Patient or person","Patient ou personne")}</th><th scope="col">{t("Result","Résultat")}</th><th scope="col"><span className="visually-hidden">{t("Details","Détails")}</span></th></tr></thead>
    <tbody>{shown.map(r=>{const p=who(r);return <tr key={r.eventId}>
     <td data-time data-label={t("When","Quand")}><time dateTime={r.occurredAt}>{showTime(r.occurredAt,{seconds:true,zone:true})}</time></td>
     <td data-label={t("Who","Qui")}><span className={styles.who}><strong>{p.name}</strong><small>{[p.number,p.department].filter(Boolean).join(" · ")}</small></span></td>
     <td data-primary data-label={t("What","Action")}><span>{whatOf(r.action,lang)}</span></td>
     <td data-label={t("Patient or person","Patient ou personne")}><span>{about(r)}</span></td>
     <td data-label={t("Result","Résultat")}><ResultWord outcome={r.outcome} lang={lang}/></td>
     <td data-action><button type="button" className={"button-secondary "+styles.more} aria-label={t("Details: ","Détails : ")+whatOf(r.action,lang)+", "+p.name} onClick={()=>setOpen(r)}><Eye aria-hidden="true"/>{t("Details","Détails")}</button></td>
    </tr>;})}</tbody></table></div>}

  {!st.problem&&!blind&&asked&&asked.from<=asked.to&&!st.busy&&(found.length>0||more)&&<nav className={styles.paging} aria-label={t("Pages of the log","Pages du journal")}>
   <span className={styles.muted} role="status">{shown.length>0?t("Lines ","Lignes ")+(page*SHOWN+1)+"–"+(page*SHOWN+shown.length):""}{here&&more&&last?(shown.length?" · ":"")+t("Looked back to ","Recherche effectuée jusqu’au ")+showTime(last.occurredAt,{zone:true}):""}</span>
   <span className={styles.actions}><button type="button" className="button-secondary" disabled={page===0} onClick={()=>step(page-1)}><ChevronLeft aria-hidden="true"/>{t("Newer","Plus récent")}</button>
    {here&&more&&found.length<(page+1)*SHOWN?<button type="button" className="button-secondary" data-activity-further="" onClick={()=>void fill((page+1)*SHOWN,here,kind,words)}><RotateCcw aria-hidden="true"/>{t("Look further back","Chercher plus loin")}</button>
    :<button type="button" className="button-secondary" data-activity-older="" disabled={found.length<=(page+1)*SHOWN&&!more} onClick={()=>step(page+1)}>{t("Older","Plus ancien")}<ChevronRight aria-hidden="true"/></button>}</span></nav>}

  <InFrontDialog open={!!open} onClose={()=>setOpen(null)} title={open?whatOf(open.action,lang):""} icon={History} size="simple" placement="side" lang={lang} initialFocus="close">
   {open&&<Detail row={open} lang={lang} who={who(open)} about={about(open)}
    onPerson={specialActor(open.actorRef,lang)?undefined:()=>{const ref=lower(open.actorRef);setOpen(null);setFind("");setWords("");change({staff:ref,patient:"",kind:""},"person");}}
    onPatient={open.subjectRef&&!subjectIsStaff(open.source)?()=>{const ref=open.subjectRef!;setOpen(null);setFind("");setWords("");change({patient:ref,staff:"",kind:"record"},"patient");}:undefined}/>}
  </InFrontDialog>
 </div>;
}

function ResultWord({outcome,lang}:{outcome:string;lang:"en"|"fr"}){
 const r=resultOf(outcome),I=ICON[r];
 return <span className={styles.result} data-result={r}><I aria-hidden="true"/>{RESULTS[r][lang==="fr"?1:0]}</span>;
}

function Detail({row,lang,who,about,onPerson,onPatient}:{row:ActivityRow;lang:"en"|"fr";who:{name:string;number:string|null;department:string|null};about:string;onPerson?:()=>void;onPatient?:()=>void}){
 const t=(en:string,fr:string)=>lang==="fr"?fr:en;
 return <><dl className={styles.facts}>
  <dt>{t("When","Quand")}</dt><dd>{showTime(row.occurredAt,{seconds:true,zone:true})}</dd>
  <dt>{t("Who","Qui")}</dt><dd>{who.name}</dd>
  <dt>{t("Staff ID","Matricule")}</dt><dd>{who.number??t("Not available","Non disponible")}</dd>
  <dt>{t("Department","Service")}</dt><dd>{who.department??t("Not recorded","Non enregistré")}</dd>
  <dt>{subjectIsStaff(row.source)?t("Person concerned","Personne concernée"):t("Patient","Patient")}</dt><dd>{about}</dd>
  <dt>{t("Result","Résultat")}</dt><dd><ResultWord outcome={row.outcome} lang={lang}/></dd>
  <dt>{t("Recorded by","Enregistré par")}</dt><dd>{sourceWords(row.source,lang)}</dd>
  <dt>{t("Line number","Numéro de ligne")}</dt><dd>{shortCode(row.eventId)}</dd>
 </dl><div className={styles.drawerActions}>
  {onPerson&&<button type="button" className="button-secondary" data-activity-same-person="" onClick={onPerson}><UserSearch aria-hidden="true"/>{t("Everything this person did","Tout ce que cette personne a fait")}</button>}
  {onPatient&&<button type="button" className="button-secondary" data-activity-same-patient="" onClick={onPatient}><FileSearch aria-hidden="true"/>{t("Everyone who opened this patient’s record","Toutes les personnes qui ont ouvert ce dossier")}</button>}
 </div></>;
}

/** For the IT department: does every part of the hospital still send its lines to the log? */
function Health(){
 const [shell]=useShellLanguage(),lang=shell==="fr"?"fr":"en",t=(en:string,fr:string)=>lang==="fr"?fr:en;
 useFacilityProfile();
 const [st,setSt]=useState<{rows:SourceHealth[]|null;problem:Problem}>({rows:null,problem:null}),[turn,setTurn]=useState(0);
 useEffect(()=>{let live=true;setSt({rows:null,problem:null});
  void call<unknown>("GET","health/sources").then(r=>{if(!live)return;const rows=r.ok?parseHealth(r.data):null;setSt(rows?{rows,problem:null}:{rows:null,problem:r.ok?"unavailable":problemOf(r.status)});});
  return()=>{live=false;};},[turn]);
 if(st.problem)return <StateMessage kind={st.problem==="unavailable"?"unavailable":st.problem} lang={lang} message={st.problem==="denied"?t("Your job may not see this part.","Votre poste ne peut pas voir cette partie."):st.problem==="login"?t("Your sign-in has ended. Sign in again.","Votre session est terminée. Connectez-vous à nouveau."):t("The state of the log could not be read.","L’état du journal n’a pas pu être lu.")} onRetry={st.problem==="unavailable"?()=>setTurn(n=>n+1):undefined}/>;
 if(!st.rows)return <StateMessage kind="loading" lang={lang} message={t("Reading…","Lecture…")}/>;
 if(!st.rows.length)return <StateMessage kind="empty" lang={lang} message={t("No part of the hospital has reported to the log yet.","Aucune partie de l’hôpital n’a encore envoyé d’informations au journal.")}/>;
 // What needs attention first, then by name.
 const weight=(s:SourceHealth)=>s.blocked?0:s.waiting?1:2,rows=[...st.rows].sort((a,b)=>weight(a)-weight(b)||sourceWords(a.source,lang).localeCompare(sourceWords(b.source,lang)));
 const when=(v:string|null)=>v?showTime(v,{seconds:true,zone:true}):t("None yet","Aucune pour l’instant");
 return <div className={styles.page}><div className={styles.actions}><button type="button" className="button-secondary" onClick={()=>setTurn(n=>n+1)}><RotateCcw aria-hidden="true"/>{t("Read again","Relire")}</button></div>
  <div className="list-rows-wrap"><table className="list-rows" data-activity-health=""><caption className="visually-hidden">{t("Technical health of the log","État technique du journal")}</caption>
   <thead><tr><th scope="col">{t("Source","Source")}</th><th scope="col">{t("State","État")}</th><th scope="col">{t("Last event","Dernier événement")}</th><th scope="col">{t("Waiting","En attente")}</th><th scope="col">{t("Last check","Dernier contrôle")}</th><th scope="col">{t("Last problem","Dernier problème")}</th></tr></thead>
   <tbody>{rows.map(s=>{const state=s.blocked?["failed",t("Stopped","Arrêté")]:s.waiting?["refused",t("Catching up","Rattrapage en cours")]:["done",t("Up to date","À jour")],I=ICON[state[0] as Result];return <tr key={s.source}>
    <td data-primary data-label={t("Source","Source")}><span>{sourceWords(s.source,lang)}</span></td>
    <td data-label={t("State","État")}><span className={styles.result} data-result={state[0]}><I aria-hidden="true"/>{state[1]}</span></td>
    <td data-time data-label={t("Last event","Dernier événement")}><span>{when(s.lastEventAt)}</span></td><td data-label={t("Waiting","En attente")}><span>{s.waiting}</span></td>
    <td data-time data-label={t("Last check","Dernier contrôle")}><span>{when(s.lastPolledAt)}</span></td><td data-label={t("Last problem","Dernier problème")}><span>{s.lastError?whatOf(s.lastError,lang):"–"}</span></td></tr>;})}</tbody></table></div></div>;
}
