"use client";
/** Backups in the control panel (drawing 23): when the hospital's data was last saved, where the copies are, and the settings that decide it.
 * Two systems make backups. The figures, table and places here are those of the platform; the server's own nightly backup stands apart, with only
 * what the platform can see of it. A backup started by hand runs on the server, and its state is read here. Restoring stays on its own page, with
 * two people. */
import {ArchiveRestore,ChevronLeft,ChevronRight,CircleCheck,CircleX,Clock,Copy,DatabaseBackup,FolderSync,HardDrive,History,MoonStar,Printer,TriangleAlert} from "lucide-react";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import register from "../../../lib/facility-configuration/facility-settings.json";
import type {Setting} from "../../../lib/facility-configuration/facility-settings";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {call} from "../../../lib/reliability/client";
import type {Failure,Page} from "../../../lib/reliability/client";
import {errorKey,translate} from "../../../lib/reliability/i18n";
import {StateMessage} from "../../dashboards/kit";
import {printBackups} from "../../reliability/print-backups";
import {bytes} from "../../reliability/ServerPanel";
import {partWord} from "../../reliability/state-words";
import {useLoad} from "../../reliability/ui";
import {SettingGroups} from "../SettingsRegister";
import type {Locale} from "../text";
import {Card,Head,Pill,Switch,Tile,WhyDialog,styles,words} from "./parts";
import type {PanelProps,Tone} from "./parts";
import {FieldHelp} from "../Explain";
import own from "./Backups.module.css";

type Schedule={intervalHours:number;lastFullAt:string|null;nextDueAt:string;due:boolean;targets:string[];keyRef?:string|null;runs?:Run[]};
export type Run={id:string;target:string;status:"WAITING"|"RUNNING"|"DONE"|"FAILED";reasonEn:string|null;reasonFr:string|null;requestedAt:string;finishedAt:string|null};
type Settings={settings:{key:string;value:unknown}[]};
export type Row={id:string;databaseRef:string;sizeBytes:number;status:string;finishedAt:string;expired:boolean};
type Place={key:string;kind:"LOCAL_DISK"|"NETWORK_SHARE"|"OFFSITE";label:string;connected:boolean;enabled:boolean;sameDiskAsArchive:boolean;backupsHeld:number;lastCopy:{outcome:string;copiedAt:string}|null;freeBytes:number|null};
type Places={archive:{connected:boolean;backupsHeld:number;lastBackupAt:string|null;freeBytes:number|null};destinations:Place[];nightly?:Nightly};
type Nightly={state:"FOUND"|"NONE"|"UNKNOWN";at:string|null;outsideCopy:"OK"|"FAILED"|"NONE"|"NOT_WANTED"|null;lastResult?:"OK"|"FAILED"|null;lastAttemptAt?:string|null};
type Answer={ok:true}|Failure;

/** The registered settings that belong to backups, in the order they are read. The rest of the server's settings are in the section Server. */
const KEYS=["backup_auto_enabled","backup_night_minute","backup_full_interval_hours","backup_auto_verify","backup_retention_days","backup_late_after_hours","backup_retry_minutes","backup_copy_every_hours","nightly_backup_max_age_hours","m40.server.secondBackupPlace","m40.backupPolicies","backup_policy_needs_second_person","backup_check_needs_second_person"];
const SETTINGS=KEYS.flatMap(k=>(register as unknown as Setting[]).filter(s=>s.key===k));

/* pure:start (tests/control_panel_backups.test.mjs runs this part by itself) */
/** The newest backup of every part of the system: how many passed their check, failed it, wait for it, or have none as recent as the others. */
export function newestOfEach(rows:Row[],targets:string[],intervalHours:number){
 const newest=new Map<string,Row>();
 for(const r of rows){const had=newest.get(r.databaseRef);if(!had||had.finishedAt<r.finishedAt)newest.set(r.databaseRef,r);}
 const last=Math.max(0,...[...newest.values()].map(r=>Date.parse(r.finishedAt))),limit=last-(intervalHours+6)*3600000;
 const out={checked:0,failed:0,unchecked:0,missing:0};
 for(const t of targets){
  const r=newest.get("target/"+t);
  if(!r||Date.parse(r.finishedAt)<limit)out.missing++;
  else if(r.status==="VERIFIED")out.checked++;
  else if(r.status==="VERIFICATION_FAILED")out.failed++;
  else out.unchecked++;
 }
 return out;
}
/** Places that can be reached now and hold at least one backup; away: those on another machine. */
export function holding(v:Places){
 const kept=v.destinations.filter(d=>d.connected&&d.backupsHeld>0);
 return {count:(v.archive.connected&&v.archive.backupsHeld>0?1:0)+kept.length,away:kept.filter(d=>d.kind!=="LOCAL_DISK"&&!d.sameDiskAsArchive).length};
}
/** The runs started by hand that still matter: those not finished, and those that failed with no good backup of the same part since. */
export function openRuns(runs:Run[],rows:Row[]){
 const later=(r:Run)=>rows.some(b=>b.databaseRef==="target/"+r.target&&b.status!=="VERIFICATION_FAILED"&&b.finishedAt>(r.finishedAt??r.requestedAt));
 const working=runs.filter(r=>r.status==="WAITING"||r.status==="RUNNING");
 return {working,failed:runs.filter(r=>r.status==="FAILED"&&!later(r))};
}
/** Asks the server for one backup of every part. No answer is not a refusal: the server may have taken the request. It stops when the next one would be refused as well. */
export async function askForAll(targets:string[],send:(target:string)=>Promise<Answer>){
 const out={asked:0,already:0,unanswered:0,refused:[] as string[],stopped:null as Failure|null,last:null as Failure|null};
 for(const t of targets){
  const r=await send(t);
  if(r.ok){out.asked++;continue;}
  if(r.code==="backup_already_running"){out.already++;continue;}
  if(["unauthorized","forbidden","offline","notconfigured"].includes(r.kind)||r.code==="backup_key_unavailable"){out.stopped=r;break;}
  if(r.kind==="unavailable")out.unanswered++;else{out.refused.push(t);out.last=r;}
 }
 return out;
}
/* pure:end */

/** Why a read or an action did not work, in words: signed out, not allowed, no network, not set up, or failed. */
function reason(f:Failure,locale:Locale):string{
 const tr=words(locale);
 if(f.kind==="unauthorized")return tr("Your session has ended. Sign in again.","Votre session est terminée. Reconnectez-vous.");
 if(f.kind==="forbidden")return f.code==="permission_denied"||errorKey(f.code)==="err.generic"?tr("Your job may not do or see this.","Votre fonction ne permet pas de faire ou de voir ceci."):translate(locale,errorKey(f.code));
 if(f.kind==="offline")return tr("This device is offline. Connect it and try again.","Cet appareil est hors ligne. Reconnectez-le et réessayez.");
 if(f.kind==="notconfigured")return tr("Backups are not set up on this installation.","Les sauvegardes ne sont pas configurées sur cette installation.");
 if(f.kind==="unavailable")return tr("The server did not answer. Try again.","Le serveur n’a pas répondu. Réessayez.");
 return translate(locale,errorKey(f.code));
}
function Failed({failure,locale,retry}:{failure:Failure;locale:Locale;retry:()=>void}){
 const kind=failure.kind==="forbidden"?"denied":failure.kind==="unauthorized"?"login":failure.kind==="offline"||failure.kind==="notconfigured"?"unavailable":"error";
 return <StateMessage kind={kind} lang={locale} message={reason(failure,locale)} onRetry={kind==="denied"||kind==="login"?undefined:retry}/>;
}
/** A size in the units of the reader's language. */
const size=(n:number|null,locale:Locale)=>locale==="fr"?bytes(n).replace(/B$/,"o"):bytes(n);

/** What became of the request to back up, in words: started, already running, no answer, refused. */
export function startedLines(r:Awaited<ReturnType<typeof askForAll>>,locale:Locale){
 const tr=words(locale);
 const lines:{bad:boolean;text:string}[]=[];
 if(r.asked)lines.push({bad:false,text:r.asked===1?tr("The server is backing up 1 part.","Le serveur sauvegarde 1 partie."):tr(`The server is backing up ${r.asked} parts.`,`Le serveur sauvegarde ${r.asked} parties.`)});
 if(r.already)lines.push({bad:false,text:tr(`${r.already} parts were already being backed up.`,`${r.already} parties étaient déjà en cours de sauvegarde.`)});
 if(r.unanswered)lines.push({bad:true,text:tr(`${r.unanswered} requests got no answer. Look at the running backups below before starting again.`,`${r.unanswered} demandes sans réponse. Regardez les sauvegardes en cours ci-dessous avant de recommencer.`)});
 if(r.refused.length&&r.last)lines.push({bad:true,text:tr("Not started: ","Non lancées : ")+r.refused.map(t=>partWord(locale,t)).join(", ")+". "+reason(r.last,locale)});
 if(r.stopped)lines.push({bad:true,text:tr("The backup was not started for every part. ","La sauvegarde n’a pas été lancée pour toutes les parties. ")+reason(r.stopped,locale)});
 return lines;
}
/** The backups started by hand that still matter, with their state. Shared with the page Check or restore, so both say the same. */
export function HandRuns({runs,locale}:{runs:ReturnType<typeof openRuns>;locale:Locale}){
 const tr=words(locale),working=runs.working.length;
 if(!working&&!runs.failed.length)return null;
 return <Card icon={DatabaseBackup} title={tr("Backups started by hand","Sauvegardes lancées à la main")}>
   {working>0&&<p className={styles.n}>{tr("They run on the server: you can leave this page.","Elles tournent sur le serveur : vous pouvez quitter cette page.")}</p>}
   <ul className={styles.log}>
    {[...runs.failed,...runs.working].map(r=><li key={r.id}><span className={own.pills}><b>{partWord(locale,r.target)}</b>{r.status==="FAILED"?<Pill tone="bad" icon={CircleX}>{tr("Failed","Échec")}</Pill>:r.status==="RUNNING"?<Pill tone="info" icon={DatabaseBackup}>{tr("Running","En cours")}</Pill>:<Pill tone="off" icon={Clock}>{tr("Waiting","En attente")}</Pill>}</span>
     <small>{r.status==="FAILED"?showTime(r.finishedAt??r.requestedAt)+" · "+((locale==="fr"?r.reasonFr:r.reasonEn)??tr("No reason was given.","Aucun motif indiqué.")):tr("Asked at ","Demandée à ")+showTime(r.requestedAt)}</small></li>)}
   </ul></Card>;
}
/** The same, reading by itself, for a page with its own list. asked: changes when a backup was asked for; onEnded: a run ended, the list may be read again. */
export function LiveHandRuns({locale,asked,onEnded}:{locale:Locale;asked:number;onEnded:()=>void}){
 const plan=useLoad<Schedule>(s=>call("GET","backup-schedule",{signal:s}),[asked]);
 const recent=useLoad<Page<Row>>(s=>call("GET","backups",{query:{kind:"FULL",size:100},signal:s}),[]);
 const runs=openRuns(plan.data?.runs??[],recent.data?.items??[]),working=runs.working.length;
 const ended=useRef(onEnded);ended.current=onEnded;
 const reloadPlan=plan.reload,reloadRecent=recent.reload;
 useEffect(()=>{
  if(!working)return;
  const id=setInterval(reloadPlan,5000);
  return()=>{clearInterval(id);reloadRecent();ended.current();};
 },[working,reloadPlan,reloadRecent]);
 return <HandRuns runs={runs} locale={locale}/>;
}

export function Backups({locale}:PanelProps){
 const tr=words(locale);
 useFacilityProfile();
 const [page,setPage]=useState(0);
 const [asking,setAsking]=useState(false),[off,setOff]=useState<Place|null>(null);
 const [busy,setBusy]=useState(false);
 const [told,setTold]=useState<{bad:boolean;text:string}[]>([]);
 const schedule=useLoad<Schedule>(s=>call("GET","backup-schedule",{signal:s}),[]);
 const values=useLoad<Settings>(s=>call("GET","facility-settings",{signal:s}),[]);
 const recent=useLoad<Page<Row>>(s=>call("GET","backups",{query:{kind:"FULL",size:100},signal:s}),[]);
 const list=useLoad<Page<Row>>(s=>call("GET","backups",{query:{page,size:10},signal:s}),[page]);
 const places=useLoad<Places>(s=>call("GET","backup-destinations",{signal:s}),[]);
 const reload=()=>[schedule,recent,list,places].forEach(x=>x.reload());

 const s=schedule.data,v=places.data;
 const value=(key:string)=>{const x=values.data?.settings.find(y=>y.key===key)?.value;return x===undefined?undefined:Number(x);};
 const auto=value("backup_auto_enabled");

 const runs=openRuns(s?.runs??[],recent.data?.items??[]),working=runs.working.length;
 // While a backup runs its state is read every few seconds; when the last one ends, the table and the places are read again.
 const reloadSchedule=schedule.reload,reloadRecent=recent.reload,reloadList=list.reload,reloadPlaces=places.reload;
 useEffect(()=>{
  if(!working)return;
  const id=setInterval(reloadSchedule,5000);
  return()=>{clearInterval(id);reloadRecent();reloadList();reloadPlaces();};
 },[working,reloadSchedule,reloadRecent,reloadList,reloadPlaces]);

 const backUp=async(targets:string[],keyRef:string)=>{
  setBusy(true);setTold([]);
  const r=await askForAll(targets,t=>call("POST","backup-runs",{body:{target:t,keyRef,background:true}}));
  setTold(startedLines(r,locale));setBusy(false);reload();
 };
 const act=async(path:string,body:unknown,done:(d:Record<string,unknown>)=>{bad:boolean;text:string}):Promise<string|void>=>{
  setBusy(true);setTold([]);
  const r=await call<Record<string,unknown>>("POST",path,{body});
  setBusy(false);
  places.reload();
  if(r.ok){setTold([done(r.data)]);return;}
  const why=r.kind==="unavailable"?tr("No answer in time. It may still have been done: look at the place again in a few minutes.","Pas de réponse à temps. L’action a peut-être abouti : regardez de nouveau l’emplacement dans quelques minutes."):reason(r,locale);
  setTold([{bad:true,text:why}]);return why;
 };
 const print=async()=>{setBusy(true);setTold([]);const f=await printBackups(locale);setBusy(false);if(f)setTold([{bad:true,text:reason(f,locale)}]);};
 const turn=(d:Place,enabled:boolean,why?:string)=>act(`backup-destinations/${d.key}/choice`,why?{enabled,reason:why}:{enabled},()=>({bad:false,text:d.label+": "+(enabled?tr("copies are on.","copies activées."):tr("copies are off.","copies désactivées."))}));
 const copy=(d:Place)=>act("backup-copies",{destination:d.key},r=>({bad:Number(r.failed??0)>0,text:d.label+": "+tr(`${Number(r.copied??0)} copied, ${Number(r.alreadyThere??0)} already there, ${Number(r.failed??0)} failed.`,`${Number(r.copied??0)} copiées, ${Number(r.alreadyThere??0)} déjà présentes, ${Number(r.failed??0)} en échec.`)}));

 /** A figure that could not be read: refused is said as refused, anything else as not read (value null). */
 const unread=(f?:Failure):{value:string|null|undefined;note?:string;tone?:Tone}=>!f?{value:undefined}:f.kind==="forbidden"?{value:tr("Not shown","Non affiché"),note:tr("Your job may not see it","Votre fonction ne permet pas de le voir"),tone:"warn"}:{value:null};
 const lastTile=()=>{
  if(!s)return unread(schedule.failure);
  if(!s.lastFullAt)return {value:tr("None yet","Aucune"),note:tr("Nothing has been saved yet","Rien n’a encore été sauvegardé"),tone:"bad" as Tone};
  const shown=showTime(s.lastFullAt);
  if(!recent.data)return {value:shown,note:recent.failure?tr("Its check could not be read","Sa vérification n’a pas pu être lue"):tr("Reading its check…","Lecture de sa vérification…"),tone:"warn" as Tone};
  const n=newestOfEach(recent.data.items,s.targets,s.intervalHours);
  if(n.failed)return {value:shown,note:tr(`${n.failed} parts failed their check`,`Vérification échouée pour ${n.failed} parties`),tone:"bad" as Tone};
  if(n.missing)return {value:shown,note:tr(`${n.missing} parts have no recent backup`,`${n.missing} parties sans sauvegarde récente`),tone:"bad" as Tone};
  if(n.unchecked)return {value:shown,note:tr(`${n.unchecked} parts not checked yet`,`${n.unchecked} parties pas encore vérifiées`),tone:"warn" as Tone};
  return {value:shown,note:tr("Checked, complete","Vérifiée, complète"),tone:"ok" as Tone};
 };
 const nextTile=()=>{
  if(!s)return unread(schedule.failure);
  if(!s.keyRef)return {value:tr("Not set up","Non configurée"),note:tr("No automatic backup for this hospital","Pas de sauvegarde automatique pour cet hôpital"),tone:"bad" as Tone};
  if(auto===0)return {value:tr("Off","Désactivée"),note:tr("Automatic backups are off","Les sauvegardes automatiques sont désactivées"),tone:"bad" as Tone};
  const every=s.intervalHours===24?tr("Every day","Chaque jour"):tr(`Every ${s.intervalHours} hours`,`Toutes les ${s.intervalHours} heures`);
  const note=auto===undefined&&values.failure?tr("Whether automatic backups are on could not be read","Impossible de lire si les sauvegardes automatiques sont activées"):every;
  return s.due?{value:tr("Due now","À faire"),note:tr("Expected since ","Attendue depuis ")+showTime(s.nextDueAt),tone:"warn" as Tone}:{value:showTime(s.nextDueAt),note,tone:(auto===undefined?"warn":"off") as Tone};
 };
 const placesTile=()=>{
  if(!v)return unread(places.failure);
  const h=holding(v);
  return {value:String(h.count),note:h.count===0?tr("No reachable place holds a backup","Aucun emplacement joignable n’a de sauvegarde"):h.away?tr(`${h.away} away from this server`,`${h.away} hors de ce serveur`):tr("None away from this server","Aucun hors de ce serveur"),tone:(h.count===0?"bad":h.away?"ok":"warn") as Tone};
 };

 /** Whether somebody is told when the server's own nightly backup stops. */
 const watched=()=>{
  if(values.failure||schedule.failure)return tr("Whether the platform watches for it could not be read.","Impossible de lire si la plateforme la surveille.");
  if(!values.data||!s||!v)return tr("Reading…","Lecture…");
  const hours=value("nightly_backup_max_age_hours")??0;
  if(value("server_watch_enabled")!==1||hours===0||!s.keyRef)return tr("Nobody is told if it stops.","Personne n’est prévenu si elle s’arrête.");
  if(v.nightly?.state==="UNKNOWN")return tr("A notice is sent each day until the platform can see it.","Un avis est envoyé chaque jour tant que la plateforme ne peut pas la voir.");
  return tr(`A notice is sent when one fails, and when no new one has arrived for ${hours} hours.`,`Un avis est envoyé si l’une échoue, et si aucune nouvelle n’est arrivée depuis ${hours} heures.`);
 };
 /** Whether the last nightly run failed, the newest one the platform can see, too old or not, and whether a copy left the server. Unknown stays unknown. */
 const nightly=(n?:Nightly)=>{
  if(!n||n.state==="UNKNOWN")return <Pill tone="off" icon={TriangleAlert}>{tr("Not known: the platform cannot read its folder","Inconnu : la plateforme ne peut pas lire son dossier")}</Pill>;
  const failed=n.lastResult==="FAILED"&&<Pill tone="bad" icon={CircleX}>{tr("The last one failed","La dernière a échoué")+(n.lastAttemptAt?": "+showTime(n.lastAttemptAt):"")}</Pill>;
  if(n.state==="NONE"||!n.at)return <span className={own.pills}>{failed}<Pill tone="warn" icon={TriangleAlert}>{tr("None found on this server","Aucune trouvée sur ce serveur")}</Pill></span>;
  const hours=value("nightly_backup_max_age_hours")||30,late=Date.now()-Date.parse(n.at)>hours*3600000;
  const copy=n.outsideCopy;
  return <span className={own.pills}>{failed}<Pill tone={late?"bad":"ok"} icon={late?TriangleAlert:CircleCheck}>{(late?tr("Late. Last good one: ","En retard. Dernière réussie : "):tr("Last good one: ","Dernière réussie : "))+showTime(n.at)}</Pill>
   <Pill tone={copy==="OK"?"ok":copy==="FAILED"?"bad":copy==="NONE"?"warn":"off"} icon={HardDrive}>{copy==="OK"?tr("Copied outside this server","Copiée hors de ce serveur"):copy==="FAILED"?tr("The copy outside this server failed","La copie hors de ce serveur a échoué"):copy==="NONE"?tr("No copy leaves this server","Aucune copie ne quitte ce serveur"):copy==="NOT_WANTED"?tr("No outside copy, by choice","Pas de copie extérieure, par choix"):tr("Outside copy: not known","Copie extérieure : inconnue")}</Pill></span>;
 };
 const kindWord=(k:Place["kind"])=>k==="LOCAL_DISK"?tr("Disk of this server","Disque de ce serveur"):k==="NETWORK_SHARE"?tr("Folder on the hospital network","Dossier du réseau de l’hôpital"):tr("Outside the hospital","Hors de l’hôpital");
 const free=(n:number|null)=>n===null?"":" · "+tr("Free: ","Libre : ")+size(n,locale);
 const pages=list.data?Math.max(1,Math.ceil(list.data.total/10)):1;
 const cannot=!s?tr("The backup plan could not be read.","Le plan de sauvegarde n’a pas pu être lu."):!s.keyRef?tr("Backups cannot start: no encryption key is set for this hospital. Ask IT support.","Sauvegarde impossible : aucune clé de chiffrement n’est définie pour cet hôpital. Demandez au support informatique."):s.targets.length===0?tr("Nothing is set to be backed up.","Rien n’est prévu à la sauvegarde."):"";

 return <>
  <Head about="backups" locale={locale} title={tr("Backups","Sauvegardes")} note={tr("When the hospital's data was last saved, and where it goes.","Quand les données de l’hôpital ont été sauvegardées, et où.")}>
   <Link className="button-secondary" data-screen-id="M40-S03" href={screenPath("M40-S03")}><ArchiveRestore aria-hidden="true"/>{tr("Check or restore","Vérifier ou restaurer")}</Link>
   <button type="button" className="button-secondary" aria-haspopup="dialog" disabled={busy||!list.data?.total} onClick={()=>void print()}><Printer aria-hidden="true"/>{tr("Print list","Imprimer la liste")}</button>
   <button type="button" className="button-primary" aria-haspopup="dialog" disabled={busy||working>0||!!cannot} aria-describedby={cannot&&schedule.phase!=="loading"?"backup-cannot":undefined} onClick={()=>setAsking(true)}><DatabaseBackup aria-hidden="true"/>{tr("Back up now","Sauvegarder maintenant")}</button>
  </Head>
  {schedule.failure?<div id="backup-cannot"><Failed failure={schedule.failure} locale={locale} retry={reload}/></div>:cannot&&schedule.phase!=="loading"&&<p id="backup-cannot" className={styles.n}>{cannot}</p>}
  <div className={own.told} role="status" aria-live="polite">{busy?<p>{tr("One moment…","Un instant…")}</p>:told.length>0?told.map((x,i)=><p key={i} className={x.bad?own.bad:undefined}>{x.text}</p>):null}</div>
  <div className={styles.tiles+" "+styles.t3+" "+own.still}>
   <Tile icon={CircleCheck} label={tr("Last backup","Dernière sauvegarde")} locale={locale} {...lastTile()}/>
   <Tile icon={Clock} label={tr("Next backup","Prochaine sauvegarde")} locale={locale} {...nextTile()}/>
   <Tile icon={HardDrive} label={tr("Places that hold a copy","Emplacements avec une copie")} locale={locale} {...placesTile()}/>
  </div>

  <HandRuns runs={runs} locale={locale}/>

  <Card icon={History} title={tr("Last backups","Dernières sauvegardes")}>
   {list.phase==="failed"&&list.failure?<Failed failure={list.failure} locale={locale} retry={list.reload}/>:!list.data?<StateMessage kind="loading" lang={locale} message={tr("Reading the backups…","Lecture des sauvegardes…")}/>:
    list.data.items.length===0?<StateMessage kind="empty" lang={locale} message={tr("No backup has been made yet.","Aucune sauvegarde n’a encore été faite.")}/>:<div className={own.wrap}>
    <table className={"list-rows "+own.table}>
     <thead><tr><th scope="col">{tr("When","Quand")}</th><th scope="col">{tr("What","Quoi")}</th><th scope="col">{tr("Size","Taille")}</th><th scope="col">{tr("Checked","Vérifiée")}</th></tr></thead>
     <tbody>{list.data.items.map(r=><tr key={r.id}>
      <td data-l={tr("When","Quand")}>{showTime(r.finishedAt)}</td>
      <td data-l={tr("What","Quoi")}>{partWord(locale,r.databaseRef.replace(/^target\//,""))}</td>
      <td data-l={tr("Size","Taille")}>{size(r.sizeBytes,locale)}</td>
      <td data-l={tr("Checked","Vérifiée")}><span className={own.pills}>{r.status==="VERIFIED"?<Pill tone="ok" icon={CircleCheck}>{tr("Checked, complete","Vérifiée, complète")}</Pill>:r.status==="VERIFICATION_FAILED"?<Pill tone="bad" icon={CircleX}>{tr("Check failed","Vérification échouée")}</Pill>:<Pill tone="warn" icon={TriangleAlert}>{tr("Not checked","Non vérifiée")}</Pill>}
       {r.expired&&<Pill tone="off" icon={Clock}>{tr("Past its keeping time","Durée de conservation dépassée")}</Pill>}</span></td>
     </tr>)}</tbody>
    </table>
    <div className={own.foot}><span role="status">{tr(`${list.data.total} backups · page ${page+1} of ${pages}`,`${list.data.total} sauvegardes · page ${page+1} sur ${pages}`)}</span>
     <button type="button" className="button-secondary" disabled={page===0} onClick={()=>setPage(page-1)}><ChevronLeft aria-hidden="true"/>{tr("Newer","Plus récentes")}</button>
     <button type="button" className="button-secondary" disabled={page+1>=pages} onClick={()=>setPage(page+1)}><ChevronRight aria-hidden="true"/>{tr("Older","Plus anciennes")}</button></div>
   </div>}
  </Card>

  <h3 className={styles.gh}>{tr("Backup places","Emplacements des sauvegardes")}{v&&<small>{v.destinations.length+1}</small>}</h3>
  <p className={styles.n}>{tr("Backups are encrypted. Keep at least one copy away from this server. New backups are copied within the hour to every place that is on.","Les sauvegardes sont chiffrées. Gardez au moins une copie hors de ce serveur. Les nouvelles sauvegardes sont copiées dans l’heure vers chaque emplacement activé.")}</p>
  {places.phase==="failed"&&places.failure?<Failed failure={places.failure} locale={locale} retry={places.reload}/>:!v?<StateMessage kind="loading" lang={locale} message={tr("Reading the places…","Lecture des emplacements…")}/>:
   <ul className={styles.rows}>
    <li className={styles.row}><div className={styles.what}><div className={styles.headline}><h4>{tr("Main place, on this server","Emplacement principal, sur ce serveur")}</h4><FieldHelp id="mainPlace" name={tr("Main place, on this server","Emplacement principal, sur ce serveur")} locale={locale}/></div>
     <p>{tr(`${v.archive.backupsHeld} backups`,`${v.archive.backupsHeld} sauvegardes`)}{free(v.archive.freeBytes)}</p></div>
     {v.archive.connected?<Pill tone="ok" icon={CircleCheck}>{tr("Always on","Toujours activé")}</Pill>:<Pill tone="bad" icon={CircleX}>{tr("Not connected","Non connecté")}</Pill>}</li>
    {v.destinations.map(d=><li key={d.key} className={styles.row}><div className={styles.what}><div className={styles.headline}><h4>{d.label}</h4><FieldHelp id="backupPlace" name={d.label} locale={locale}/></div>
     <p>{kindWord(d.kind)} · {tr(`${d.backupsHeld} backups copied`,`${d.backupsHeld} sauvegardes copiées`)}{free(d.freeBytes)}</p>
     <p>{d.lastCopy?(d.lastCopy.outcome==="FAILED"?tr("The last copy failed: ","La dernière copie a échoué : "):tr("Last copy: ","Dernière copie : "))+showTime(d.lastCopy.copiedAt):tr("Nothing has been copied here yet.","Rien n’a encore été copié ici.")}</p>
     {d.connected&&d.sameDiskAsArchive&&<p>{tr("Same disk as the main place: this copy is lost if the disk fails.","Même disque que l’emplacement principal : cette copie est perdue si le disque tombe en panne.")}</p>}
     {!d.connected&&<Pill tone={d.enabled?"bad":"off"} icon={FolderSync}>{tr("Not connected: ask IT support","Non connecté : demandez au support informatique")}</Pill>}</div>
     <div className={own.act}>
      {(d.connected||d.enabled)&&<Switch name={tr("Copy backups to: ","Copier les sauvegardes vers : ")+d.label} on={d.enabled} disabled={busy} locale={locale} onChange={()=>{if(d.enabled)setOff(d);else void turn(d,true);}}/>}
      {d.connected&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>void copy(d)}><Copy aria-hidden="true"/>{tr("Copy now","Copier maintenant")}<span className="visually-hidden">: {d.label}</span></button>}
     </div></li>)}
   </ul>}

  <Card icon={MoonStar} title={tr("The server's own nightly backup","La sauvegarde de nuit du serveur lui-même")}>
   <p>{tr("A second, separate backup can run on the server itself each night. It is set up at installation and is not in the figures above.","Une seconde sauvegarde, distincte, peut tourner chaque nuit sur le serveur lui-même. Elle est mise en place à l’installation et n’est pas comptée ci-dessus.")}</p>
   {places.failure?<p className={styles.n}>{tr("It could not be read.","Lecture impossible.")}</p>:!v?<p className={styles.n}>{tr("Reading…","Lecture…")}</p>:<p>{nightly(v.nightly)}</p>}
   <p className={styles.n}>{watched()}</p>
  </Card>

  <h3 className={styles.gh}>{tr("Backup settings","Paramètres de sauvegarde")}<small>{SETTINGS.length}</small></h3>
  <SettingGroups settings={SETTINGS} locale={locale}/>

  <WhyDialog open={asking} title={tr("Back up now?","Sauvegarder maintenant ?")} locale={locale} icon={DatabaseBackup} min={0} confirm={tr("Start the backup","Lancer la sauvegarde")} onClose={()=>setAsking(false)}
   send={async()=>{if(!s?.keyRef)return cannot;void backUp(s.targets,s.keyRef);}}>
   <ul className={styles.pts}>
    <li>{tr(`The ${s?.targets.length??0} parts of the system are saved one after another, encrypted, in the main place on this server.`,`Les ${s?.targets.length??0} parties du système sont sauvegardées l’une après l’autre, chiffrées, dans l’emplacement principal de ce serveur.`)}</li>
    <li>{tr("Staff can keep working. Nothing is changed or deleted.","Le personnel peut continuer à travailler. Rien n’est modifié ni supprimé.")}</li>
    <li>{tr("It runs on the server. You can leave this page and come back to see how far it is.","Elle tourne sur le serveur. Vous pouvez quitter cette page et revenir voir où elle en est.")}</li>
    <li>{value("backup_auto_verify")===1?tr("Each backup is then checked automatically.","Chaque sauvegarde est ensuite vérifiée automatiquement."):tr("Unless automatic checking is on, each backup stays “Not checked” until another person checks it on the page Check or restore.","Sauf si la vérification automatique est activée, chaque sauvegarde reste « Non vérifiée » jusqu’à ce qu’une autre personne la vérifie sur la page Vérifier ou restaurer.")}</li>
   </ul>
  </WhyDialog>
  <WhyDialog open={off!==null} title={tr("Stop the copies to this place?","Arrêter les copies vers cet emplacement ?")} locale={locale} icon={FolderSync} min={5} danger confirm={tr("Turn off","Désactiver")} onClose={()=>setOff(null)} send={async why=>off?turn(off,false,why):undefined}>
   <p><b>{off?.label}</b></p>
   <p>{tr("New backups will no longer be copied there. The copies already there stay.","Les nouvelles sauvegardes n’y seront plus copiées. Les copies déjà présentes restent.")}</p>
  </WhyDialog>
 </>;
}
