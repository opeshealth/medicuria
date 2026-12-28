"use client";
/** The first page of the control panel (drawing 23): eight figures, what needs somebody now, how fast the services answer and the latest changes.
 * Every figure is read from the service that owns it. The limits (disk, certificate, busy database, late backup) are the hospital's own settings, answered
 * by the server-health service: none is written here. A figure that could not be read says so, and then nothing on the page says that all is well. */
import {Activity,ArrowRight,Blocks,ClipboardCheck,Database,DatabaseBackup,HardDrive,History as HistoryIcon,Lock,MemoryStick,RefreshCw,Server,SlidersHorizontal,TriangleAlert} from "lucide-react";
import register from "../../../lib/facility-configuration/settings-index.json";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {readSettings,type SettingsRead} from "../../../lib/identity-and-access/admin-it/settings";
import {call,classify,type Page,type Result} from "../../../lib/reliability/client";
import {readTogether} from "../../../lib/same-moment-read";
import {StateMessage} from "../../dashboards/kit";
import {settingLabel,settingValue} from "../../identity-and-access/admin-it/settings-words";
import {readAuthorities} from "../../identity-and-access/admin-it/use-work";
import {colleague,useStaffNames} from "../../notes/use-staff-names";
import {bytes} from "../../reliability/ServerPanel";
import {partWord} from "../../reliability/state-words";
import {useLoad} from "../../reliability/ui";
import {useApprovals,type Approvals} from "../AwaitingApproval";
import {areaName} from "../SettingsRegister";
import {AREA,person} from "../text";
import {Card,Head,Tile,styles,words,type Icon,type PanelProps,type Tone} from "./parts";

// --- rules: plain functions without the page, read by tests/control_panel_overview.test.mjs ---
type Say=(en:string,fr:string)=>string;
type Probe={name:string;up:boolean;responseMs:number|null};
type Disk={name:string;totalBytes:number|null;freeBytes:number|null};
type Health={serverTime:string;host:{memoryTotalBytes?:number|null;memoryAvailableBytes?:number|null;disks:Disk[]};certificate?:{expiresAt:string|null;daysLeft:number|null};services:Probe[];
 database:{reachable:boolean;connections?:number;maxConnections?:number};errors:{failedBackups:number;failedCopies:number}};
type Schedule={lastFullAt:string|null;due:boolean};
type Goal={overall:string;backup?:{state:string}};
type Places={destinations:{enabled:boolean;connected:boolean;sameDiskAsArchive:boolean}[]};
type Standby={configured:boolean;reachable:boolean;standbyReady?:boolean};
type ModuleState={id:string;on:boolean};
/** As in contracts/openapi/medicuria-staff-signin-v1.yaml (ModuleSwitchChange). */
type ModuleChange={version:number;id:string;from:boolean;to:boolean;reason:string;changedBy:string;changedAt:string};
type Modules={modules:ModuleState[];log?:ModuleChange[]};
/** The hospital's own limits; one that was not read is missing, and then nothing is judged by it. */
type Limits=Partial<Record<"disk_warn_free_pct"|"certificate_warn_days"|"saturation_warn_pct"|"saturation_crit_pct",number>>;
type Facts={health?:Health;schedule?:Schedule;goal?:Goal;places?:Places;standby?:Standby;modules?:Modules;limits:Limits;approvals:{key:string;says:string}[]};
type Kind="server"|"disk"|"certificate"|"database"|"backup"|"approval"|"module";
export type Need={key:string;kind:Kind;tone:"bad"|"warn"|"info";text:string;section:string};
type Names={part:(name:string)=>string;module:(id:string)=>string;day:(at:string)=>string};
/** Approvals named one by one; the others are counted in one line, so that they never push a fault off the screen. */
const NAMED=3;

/** Numbers of the settings answer by key; a value that is not a number is left out. */
function limitsOf(settings:{key:string;value:unknown}[]|undefined):Limits{
 return Object.fromEntries((settings??[]).filter(s=>typeof s.value==="number").map(s=>[s.key,s.value]));
}
/** Part of a whole in percent, not rounded; null when either is unknown. */
function share(part:number|null|undefined,whole:number|null|undefined):number|null{
 return part==null||!whole||whole<=0?null:100*part/whole;
}
/** The disk with the smallest free share: the one that fills first. */
function fullest(disks:Disk[]):Disk|null{
 const known=disks.filter(d=>share(d.freeBytes,d.totalBytes)!==null);
 return known.sort((a,b)=>share(a.freeBytes,a.totalBytes)!-share(b.freeBytes,b.totalBytes)!)[0]??null;
}
/** What needs somebody now, the most serious first. Only what a service answered: a missing answer adds nothing (the page names it apart). */
function needs(f:Facts,tr:Say,n:Names):Need[]{
 const out:Need[]=[],add=(key:string,kind:Kind,tone:Need["tone"],section:string,text:string)=>{out.push({key,kind,tone,text,section});};
 const h=f.health,l=f.limits;
 for(const s of h?.services.filter(x=>!x.up)??[])add("service-"+s.name,"server","bad","server",tr("Not answering: ","Ne répond pas : ")+n.part(s.name));
 if(h&&!h.database.reachable)add("database","database","bad","server",tr("The database does not answer.","La base de données ne répond pas."));
 const busy=share(h?.database.connections,h?.database.maxConnections);
 if(busy!==null&&l.saturation_warn_pct!==undefined&&busy>=l.saturation_warn_pct)add("connections","database","warn","server",tr("The database is close to its limit of connections.","La base de données approche de sa limite de connexions."));
 if(f.standby?.configured&&!f.standby.standbyReady)add("standby","database","warn","server",tr("The standby database is not ready to take over.","La base de secours n’est pas prête à prendre le relais."));
 for(const d of h?.host.disks??[]){
  const free=share(d.freeBytes,d.totalBytes);
  if(free===null||l.disk_warn_free_pct===undefined||free>=l.disk_warn_free_pct)continue;
  const left=Math.floor(free);
  add("disk-"+d.name,"disk","warn","server",d.name==="backups"?tr(`The backup disk is nearly full: ${left} % free.`,`Le disque des sauvegardes est presque plein : ${left} % libres.`):tr(`The server disk is nearly full: ${left} % free.`,`Le disque du serveur est presque plein : ${left} % libres.`));
 }
 const c=h?.certificate;
 if(c?.expiresAt&&c.daysLeft!==null){
  // An ended certificate is a fact and needs no limit; "near its end" is the hospital's setting.
  if(Date.parse(c.expiresAt)<=Date.parse(h!.serverTime))add("certificate","certificate","bad","server",tr("The security certificate of the server has ended. Renew it: sign-in stops without it.","Le certificat de sécurité du serveur a expiré. Renouvelez-le : la connexion s’arrête sans lui."));
  else if(l.certificate_warn_days!==undefined&&c.daysLeft<l.certificate_warn_days)add("certificate","certificate","warn","server",tr("The security certificate of the server ends on ","Le certificat de sécurité du serveur prend fin le ")+n.day(c.expiresAt)+".");
 }
 if(h&&h.errors.failedBackups>0)add("backup-failed","backup","bad","backups",tr("Backups that failed their check in the last 24 hours: ","Sauvegardes dont la vérification a échoué ces dernières 24 heures : ")+h.errors.failedBackups);
 if(h&&h.errors.failedCopies>0)add("copy-failed","backup","bad","backups",tr("Backup copies that failed in the last 24 hours: ","Copies de sauvegarde échouées ces dernières 24 heures : ")+h.errors.failedCopies);
 const goal=f.goal?.backup?.state;
 // One line for the late backup, whichever of the two answers says it.
 if(f.schedule&&!f.schedule.lastFullAt)add("backup-late","backup","bad","backups",tr("No full backup has been made yet.","Aucune sauvegarde complète n’a encore été faite."));
 else if(f.schedule?.due)add("backup-late","backup","warn","backups",tr("The next full backup is late.","La prochaine sauvegarde complète est en retard."));
 else if(goal==="NONE")add("backup-late","backup","warn","backups",tr("No checked backup is kept.","Aucune sauvegarde vérifiée n’est conservée."));
 else if(goal==="STALE")add("backup-late","backup","warn","backups",tr("The last checked backup is older than the hospital allows.","La dernière sauvegarde vérifiée est plus ancienne que ce que l’hôpital autorise."));
 if(f.places){
  const chosen=f.places.destinations.filter(d=>d.enabled),away=chosen.filter(d=>d.connected&&!d.sameDiskAsArchive);
  if(chosen.some(d=>!d.connected))add("place-lost","backup","warn","backups",tr("A place chosen for backup copies cannot be reached.","Un lieu choisi pour les copies de sauvegarde est inaccessible."));
  else if(!away.length)add("place-none","backup","warn","backups",tr("No second place for backups is set. If this server is lost, the backups are lost too.","Aucun second lieu de sauvegarde. Si ce serveur est perdu, les sauvegardes le sont aussi."));
 }
 for(const m of f.modules?.modules.filter(x=>!x.on)??[])add("module-"+m.id,"module","warn","modules",tr("Module switched off: ","Module désactivé : ")+n.module(m.id));
 for(const a of f.approvals.slice(0,NAMED))add("approval-"+a.key,"approval","info","approvals",a.says);
 const more=f.approvals.length-NAMED;
 if(more>0)add("approvals-more","approval","info","approvals",tr("Other changes that wait for a decision: ","Autres changements en attente d’une décision : ")+more);
 const rank={bad:0,warn:1,info:2};
 return out.sort((a,b)=>rank[a.tone]-rank[b.tone]);
}
/** The services that answered with a time, the slowest first, each with its length beside the slowest one. */
function slowest(services:Probe[],most=7):{name:string;ms:number;width:number}[]{
 const timed=services.flatMap(s=>s.up&&s.responseMs!==null?[{name:s.name,ms:s.responseMs}]:[]).sort((a,b)=>b.ms-a.ms).slice(0,most);
 const top=timed[0]?.ms??0;
 return timed.map(s=>({...s,width:top>0?Math.max(4,Math.round(100*s.ms/top)):4}));
}
/** The newest entries of several lists together. */
function latest<T extends {at:string}>(entries:T[],most=5):T[]{
 return entries.filter(e=>!Number.isNaN(Date.parse(e.at))).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,most);
}
// --- end of rules ---

type Load<T>={phase:"loading"|"ready"|"failed";data?:T;failure?:{kind:string}};
type Entry={key:string;what:string;lines:string[];who:string;at:string;why:string};
const ICONS:Record<Kind,Icon>={server:Server,disk:HardDrive,certificate:Lock,database:Database,backup:DatabaseBackup,approval:ClipboardCheck,module:Blocks};
const failed=(status:number,code:string):Result<never>=>({ok:false,kind:status===0&&navigator.onLine===false?"offline":classify(status),status,code,details:[]});

/** The modules and their latest switches, from staff sign-in. */
async function readModules(signal:AbortSignal):Promise<Result<Modules>>{
 try{
  const r=await readTogether("/api/identity-and-access/modules",signal),data=r.json as Modules|null;
  return r.ok&&Array.isArray(data?.modules)?{ok:true,status:r.status,data}:failed(r.ok?502:r.status,"modules");
 }catch{return failed(0,"modules");}
}
/** The decided changes of the sign-in settings. Asked only of a person who may read them: null for the others, which is not a failure. */
async function readSignInLog():Promise<Result<SettingsRead["log"]|null>>{
 const held=await readAuthorities();
 if(held===null)return failed(0,"authorities");
 if(!held.includes("ONBOARD"))return {ok:true,status:200,data:null};
 const r=await readSettings();
 return r.ok?{ok:true,status:200,data:r.data.log}:r.status===403?{ok:true,status:200,data:null}:failed(r.status,r.code);
}

/** The overview. The settings page gives the approvals it has already read; without them the page reads them itself, once. */
export function Overview({approvals,...rest}:PanelProps&{approvals?:Approvals}){
 return approvals?<Board {...rest} approvals={approvals}/>:<ReadingApprovals {...rest}/>;
}
/** Reads the approvals in a component of its own, because a hook may not be called only sometimes. */
function ReadingApprovals(props:PanelProps){
 return <Board {...props} approvals={useApprovals(props.locale)}/>;
}
/** What runs, what needs somebody, and what changed. */
function Board({locale,go,approvals}:PanelProps&{approvals:Approvals}){
 const tr=words(locale),t=AREA[locale];
 useFacilityProfile();
 const get=<T,>(path:string,query?:Record<string,string|number>)=>(signal:AbortSignal)=>call<T>("GET",path,{query,signal});
 const health=useLoad<Health>(get("server-health"),[]),schedule=useLoad<Schedule>(get("backup-schedule"),[]),goal=useLoad<Goal>(get("backup-posture"),[]);
 const checked=useLoad<Page<{finishedAt:string}>>(get("backups",{kind:"FULL",status:"VERIFIED",size:1}),[]);
 const places=useLoad<Places>(get("backup-destinations"),[]),standby=useLoad<Standby>(get("failover"),[]),limits=useLoad<{settings:{key:string;value:unknown}[]}>(get("facility-settings"),[]);
 const modules=useLoad<Modules>(readModules,[]),signIn=useLoad<SettingsRead["log"]|null>(readSignInLog,[]);
 const staff=useStaffNames();
 const reads:{name:string;load:Load<unknown>&{reload:()=>void}}[]=[
  {name:tr("server and services","serveur et services"),load:health},{name:tr("backup times","horaires des sauvegardes"),load:schedule},{name:tr("backup goals","objectifs de sauvegarde"),load:goal},{name:tr("checked backups","sauvegardes vérifiées"),load:checked},
  {name:tr("places of the backups","lieux des sauvegardes"),load:places},{name:tr("standby database","base de secours"),load:standby},{name:tr("warning limits","seuils d’alerte"),load:limits},
  {name:tr("modules","modules"),load:modules},{name:tr("changes of the sign-in settings","changements des paramètres de connexion"),load:signIn}];
 const refresh=()=>{reads.forEach(r=>r.load.reload());approvals.reload();};
 const reading=approvals.loading||reads.some(r=>r.load.phase==="loading"),first=approvals.loading||reads.some(r=>r.load.phase==="loading"&&!r.load.data);

 /** The words of a figure: being read, refused, not read, or what the answer says. */
 const figure=<T,>(load:Load<T>,say:(d:T)=>{value:string|null;note?:string;tone?:Tone}):{value:string|null|undefined;note?:string;tone?:Tone}=>
  load.data!==undefined?say(load.data):load.phase==="loading"?{value:undefined}:load.failure?.kind==="forbidden"?{value:"—",note:tr("Your job may not see this","Votre fonction n’y a pas accès")}:{value:null};
 const size=(n:number|null|undefined)=>locale==="fr"?bytes(n).replace(/B$/,"o"):bytes(n);
 const limit=limitsOf(limits.data?.settings);
 const day=(at:string)=>showTime(at,{part:"date"});

 const tModules=figure(modules,d=>{const off=d.modules.filter(m=>!m.on).length;
  return {value:`${d.modules.length-off} / ${d.modules.length}`,note:off?off+tr(" switched off"," désactivé(s)"):tr("All switched on","Tous actifs"),tone:off?"warn":"ok"};});
 const tServices=figure(health,d=>{const up=d.services.filter(s=>s.up).length,all=d.services.length;
  return !all?{value:"0",note:tr("No service is watched","Aucun service surveillé"),tone:"warn"}:{value:`${up} / ${all}`,note:up<all?tr("Needs attention","À vérifier"):tr("All answering","Tous répondent"),tone:up<all?"bad":"ok"};});
 const tDatabase=figure(health,d=>{
  if(!d.database.reachable)return {value:tr("Down","Arrêtée"),note:tr("Does not answer","Ne répond pas"),tone:"bad"};
  const s=standby.data,up=tr("Up","En marche");
  return !s?{value:up,note:standby.phase==="loading"?"":tr("Standby not known","Base de secours : état inconnu"),tone:"off"}:!s.configured?{value:up,note:tr("No standby database","Pas de base de secours"),tone:"off"}:
   s.standbyReady?{value:up,note:tr("Standby ready to take over","Copie de secours prête"),tone:"ok"}:{value:up,note:tr("Standby not ready","Copie de secours non prête"),tone:"warn"};});
 const tBackup=figure(schedule,d=>{
  if(!d.lastFullAt)return {value:tr("None","Aucune"),note:tr("No backup made yet","Aucune sauvegarde faite"),tone:"bad"};
  const today=health.data&&day(health.data.serverTime)===day(d.lastFullAt),value=today?showTime(d.lastFullAt,{part:"time"}):day(d.lastFullAt);
  if(d.due)return {value,note:tr("The next one is late","La suivante est en retard"),tone:"warn"};
  if(!checked.data)return {value,note:checked.phase==="loading"?"":tr("Check not known","Vérification inconnue"),tone:"off"};
  return checked.data.items[0]?.finishedAt===d.lastFullAt?{value,note:tr("Checked, complete","Vérifiée, complète"),tone:"ok"}:{value,note:tr("Not checked yet","Pas encore vérifiée"),tone:"warn"};});
 const tMemory=figure(health,d=>{
  const all=d.host.memoryTotalBytes,free=d.host.memoryAvailableBytes,used=all!=null&&free!=null?all-free:null,p=share(used,all);
  if(p===null)return {value:null};
  const {saturation_warn_pct:warn,saturation_crit_pct:crit}=limit;
  return {value:Math.round(p)+" %",note:`${size(used)} / ${size(all)}`,tone:warn===undefined||crit===undefined?"off":p>=crit?"bad":p>=warn?"warn":"ok"};});
 const tDisk=figure(health,d=>{
  const disk=fullest(d.host.disks),p=share(disk?.freeBytes,disk?.totalBytes);
  if(!disk||p===null)return {value:null};
  return {value:Math.floor(p)+" %",note:`${size(disk.freeBytes)} / ${size(disk.totalBytes)}`,tone:limit.disk_warn_free_pct===undefined?"off":p<limit.disk_warn_free_pct?"warn":"ok"};});
 const waiting=approvals.rows.length;
 const tApprovals:{value:string|null|undefined;note?:string;tone?:Tone}=approvals.loading&&!waiting?{value:undefined}:approvals.failed&&!waiting?{value:null}:
  {value:String(waiting),note:approvals.failed?tr("Not all could be read","Lecture incomplète"):waiting?tr("Needs a second person","Seconde personne requise"):tr("Nothing waits","Rien n’attend"),tone:waiting||approvals.failed?"warn":"ok"};

 const need=needs({health:health.data,schedule:schedule.data,goal:goal.data,places:places.data,standby:standby.data,modules:modules.data,limits:limit,approvals:approvals.rows},tr,
  {part:x=>partWord(locale,x),module:x=>areaName(x,locale),day});
 // What could not be read, by reason: a refusal, no network and a failure are three different messages.
 const missing=(kinds:(kind:string)=>boolean)=>reads.filter(r=>r.load.phase==="failed"&&kinds(r.load.failure?.kind??"")).map(r=>r.name);
 const refused=missing(k=>k==="forbidden"),offline=missing(k=>k==="offline"),signedOut=missing(k=>k==="unauthorized");
 const unread=[...missing(k=>!["forbidden","offline","unauthorized"].includes(k)),...(approvals.failed?[tr("changes awaiting approval","changements en attente d’approbation")]:[])];
 const colon=tr(": "," : ");
 const retry=<button type="button" className="button-secondary" onClick={refresh}><RefreshCw aria-hidden="true"/>{t.retry}</button>;

 const who=(id:string)=>colleague(staff,id)?.displayName??(person(id,t)||t.notSaid);
 const onOff=(on:boolean)=>on?tr("On","Activé"):tr("Off","Désactivé");
 const entries=latest<Entry>([
  ...(modules.data?.log??[]).map(c=>({key:"module-"+c.version,what:areaName(c.id,locale),lines:[`${onOff(c.from)} → ${onOff(c.to)}`],who:who(c.changedBy),at:c.changedAt,why:c.reason})),
  // Only what was approved is in use; a refused proposal changed nothing.
  ...(signIn.data??[]).filter(c=>c.approved===true).map(c=>({key:c.proposalId,what:t.signInSettings,lines:Object.entries(c.changes).map(([k,x])=>`${settingLabel(k,locale)}${colon}${settingValue(k,x.from,locale)} → ${settingValue(k,x.to,locale)}`),who:who(c.proposedBy),at:c.decidedAt??c.proposedAt,why:c.reason}))]);
 // An answer without its list of changes is an unread list, never "no change yet".
 // A list this job may not read is said calmly: it is not a failure, and trying again cannot change it.
 const logRefused=[modules,signIn].some(l=>l.phase==="failed"&&l.failure?.kind==="forbidden");
 const logFailed=[modules,signIn].some(l=>l.phase==="failed"&&l.failure?.kind!=="forbidden")||(!!modules.data&&!Array.isArray(modules.data.log)),logLoading=[modules,signIn].some(l=>l.phase==="loading"&&l.data===undefined);
 const bars=slowest(health.data?.services??[]);

 return <>
  <Head about="overview" locale={locale} title={tr("Overview","Vue d’ensemble")} note={tr("What runs, what needs you, and what changed.","Ce qui fonctionne, ce qui vous attend et ce qui a changé.")}></Head>
  <div className={styles.tiles}>
   <Tile locale={locale} icon={Blocks} label={tr("Modules on","Modules actifs")} {...tModules} onOpen={()=>go("modules")}/>
   <Tile locale={locale} icon={Server} label={tr("Services answering","Services en marche")} {...tServices} onOpen={()=>go("server")}/>
   <Tile locale={locale} icon={Database} label={tr("Database","Base de données")} {...tDatabase} onOpen={()=>go("server")}/>
   <Tile locale={locale} icon={DatabaseBackup} label={tr("Last backup","Dernière sauvegarde")} {...tBackup} onOpen={()=>go("backups")}/>
   <Tile locale={locale} icon={MemoryStick} label={tr("Memory used","Mémoire utilisée")} {...tMemory} onOpen={()=>go("server")}/>
   <Tile locale={locale} icon={HardDrive} label={tr("Disk free","Disque libre")} {...tDisk} onOpen={()=>go("server")}/>
   <Tile locale={locale} icon={ClipboardCheck} label={tr("Awaiting approval","En attente")} {...tApprovals} onOpen={()=>go("approvals")}/>
   {/* How many differ from the standard would need every value of every service: the number of settings is what is known here. */}
   <Tile locale={locale} icon={SlidersHorizontal} label={tr("Settings","Paramètres")} value={String(register.length)} note={tr("Open to see each value","Ouvrir pour voir chaque valeur")} onOpen={()=>go("identity")}/>
  </div>
  <div className={styles.two+" "+styles.roomy}>
   <Card icon={TriangleAlert} title={tr("Needs your attention","À traiter")}>
    {need.length>0&&<ul className={styles.att}>{need.map(n=>{const I=ICONS[n.kind];return <li key={n.key}><span className={styles.dot+" "+(n.tone==="info"?"":styles[n.tone])}><I aria-hidden="true" className="icon-md"/></span><span>{n.text}</span>
     <button type="button" className="button-secondary" aria-label={tr("Open: ","Ouvrir : ")+n.text} onClick={()=>go(n.section)}><ArrowRight aria-hidden="true"/>{tr("Open","Ouvrir")}</button></li>;})}</ul>}
    {signedOut.length>0&&<StateMessage kind="login" lang={locale} message={tr("Your session has ended. Sign in again.","Votre session est terminée. Reconnectez-vous.")}/>}
    {offline.length>0&&<StateMessage kind="unavailable" lang={locale} message={tr("No network. Not read: ","Pas de réseau. Non lu : ")+offline.join(", ")+"."} action={retry}/>}
    {unread.length>0&&<StateMessage kind="error" lang={locale} message={tr("Could not be read: ","Lecture impossible : ")+unread.join(", ")+"."} action={retry}/>}
    {refused.length>0&&<StateMessage kind="denied" lang={locale} message={tr("Your job may not see: ","Votre fonction n’a pas accès à : ")+refused.join(", ")+"."}/>}
    {first?<StateMessage kind="loading" lang={locale} message={tr("Checking…","Vérification…")}/>:
     need.length+signedOut.length+offline.length+unread.length+refused.length===0&&<StateMessage kind="empty" lang={locale} message={tr("Nothing needs you now.","Rien ne vous attend pour le moment.")}/>}
   </Card>
   <Card icon={Activity} title={tr("Answer time of the services","Temps de réponse des services")}>
    <p className={styles.n}>{tr("Milliseconds, now. The slowest are first.","Millisecondes, maintenant. Les plus lents d’abord.")}</p>
    {bars.length>0?<div className={styles.bars}>{bars.map(b=><div key={b.name}><span>{partWord(locale,b.name)}</span><i aria-hidden="true"><u style={{width:b.width+"%"}}/></i><b>{b.ms}<span className="visually-hidden"> ms</span></b></div>)}</div>:
     health.data?<StateMessage kind="empty" lang={locale} message={tr("No service gave an answer time.","Aucun service n’a donné de temps de réponse.")}/>:
     health.phase==="loading"?<StateMessage kind="loading" lang={locale} message={tr("Asking the services…","Interrogation des services…")}/>:
     health.failure?.kind==="forbidden"?<StateMessage kind="denied" lang={locale} message={tr("Your job may not see the services.","Votre fonction n’a pas accès aux services.")}/>:
     health.failure?.kind==="offline"?<StateMessage kind="unavailable" lang={locale} message={tr("No network.","Pas de réseau.")} action={retry}/>:
     <StateMessage kind="error" lang={locale} message={tr("The answer times could not be read.","Les temps de réponse n’ont pas pu être lus.")} action={retry}/>}
   </Card>
  </div>
  <Card icon={HistoryIcon} title={tr("Latest changes","Derniers changements")}>
   <p className={styles.n}>{tr("Modules and sign-in settings.","Modules et paramètres de connexion.")}</p>
   {entries.length>0&&<ul className={styles.log}>{entries.map(e=><li key={e.key}><b>{e.what}</b>{e.lines.map(x=><span key={x}>{x}</span>)}<small>{[e.who,showTime(e.at),e.why].filter(Boolean).join(" · ")}</small></li>)}</ul>}
   {logLoading?<StateMessage kind="loading" lang={locale} message={tr("Reading the changes…","Lecture des changements…")}/>:
    logFailed?<StateMessage kind="error" lang={locale} message={entries.length?tr("Some changes could not be read.","Certains changements n’ont pas pu être lus."):tr("The changes could not be read.","Les changements n’ont pas pu être lus.")} action={retry}/>:
    logRefused?<StateMessage kind="denied" lang={locale} message={tr("Your job may not see all the changes.","Votre fonction n’a pas accès à tous les changements.")}/>:
    entries.length===0&&<StateMessage kind="empty" lang={locale} message={tr("No change yet.","Aucun changement pour le moment.")}/>}
   <button type="button" className="button-secondary" onClick={()=>go("history")}><ArrowRight aria-hidden="true"/>{tr("Change history","Historique")}</button>
  </Card>
 </>;
}
