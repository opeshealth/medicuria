"use client";
/** "Server and services" of the control panel (drawing 23): the machine, the database and every service, asked now and again each minute. Read only. */
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {CircleCheck,CircleX,Clock,Cpu,Database,HardDrive,MemoryStick,RefreshCw,ShieldCheck,Siren} from "lucide-react";
import {StateMessage} from "../../dashboards/kit";
import {partWord} from "../../reliability/state-words";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {call} from "../../../lib/reliability/client";
import {useFacilityNumber} from "../../../lib/settings/use-facility-codes";
import type {Failure} from "../../../lib/reliability/client";
import type {Locale} from "../text";
import {Card,Head,Meter,Pill,styles,words} from "./parts";
import type {Icon,PanelProps,Tone} from "./parts";
import own from "./Server.module.css";

type Probe={name:string;up:boolean;httpStatus:number|null;responseMs:number|null;/** Last good answer; null: none since the watch started. */lastUpAt?:string|null};
type Disk={name:string;totalBytes:number|null;freeBytes:number|null};
type Host={processors:number;load1?:number|null;uptimeSeconds:number|null;memoryTotalBytes?:number|null;memoryAvailableBytes?:number|null;disks:Disk[]};
type Certificate={expiresAt:string|null;daysLeft:number|null};
type View={serverTime:string;host:Host;certificate?:Certificate;services:Probe[];
 database:{reachable:boolean;version?:string;sizeBytes?:number;connections?:number;maxConnections?:number;uptimeSeconds?:number};
 /** null: the database that keeps them did not answer. */errors:{telemetryErrors:number|null;openIncidents:number|null};
 /** Missing when the installation did not give its restart rule. */automaticRestart?:boolean;
 /** What the services wrote down as failures in 24 hours; missing when the watch on the server was never installed. */failures?:Failures};
type Failures={checkedAt:string|null;running:boolean;count:number;kinds:{service:string;version:string;type:string;place:string;count:number;firstAt:string;lastAt:string}[]};
type Failover={configured:boolean;reachable:boolean;standbyReady?:boolean;takeoverSeconds?:number};
type Read<T>={data?:T;failure?:Failure};
type State={words:string;tone:Tone};

const EVERY_MS=60_000;
const notRead=(l:Locale)=>words(l)("Could not be read","Lecture impossible");

/** What stops when a service stops, in the words of the hospital. A service without a line shows its name alone. */
const ABOUT:Record<string,[string,string]>={
 "clinical-core":["Patient files, consultations, care and orders","Dossiers des patients, consultations, soins et demandes"],
 "analytics-core":["Figures and reports for the management","Chiffres et rapports pour la direction"],
 "audit-core":["Keeps who did what, and when","Garde qui a fait quoi, et quand"],
 "cell-lifecycle-core":["Hospital details and the opening of a new site","Fiche de l’hôpital et ouverture d’un nouveau site"],
 "clinical-content-core":["Lists of medicines, diagnoses and codes","Listes de médicaments, de diagnostics et de codes"],
 "hr-payroll-core":["Staff files, duty roster, leave and pay","Dossiers du personnel, planning, congés et paie"],
 "insurance-core":["Cover, claims and payments of the insurers","Prises en charge, réclamations et paiements des assureurs"],
 "integration-management-core":["Exchanges with partners and laboratory devices","Échanges avec les partenaires et les appareils de laboratoire"],
 "nutrition-core":["Diets and meals of the patients","Régimes et repas des patients"],
 "offline-sync-core":["Sends work done without network once it is back","Transmet le travail fait sans réseau dès son retour"],
 "operations-core":["Cash desk, stores, purchases and theatre","Caisse, magasin, achats et bloc opératoire"],
 "pharmacy-core":["Prescriptions, dispensing and medicine stock","Ordonnances, délivrance et stock de médicaments"],
 "portal-core":["What patients see on their phone","Ce que les patients voient sur leur téléphone"],
 "privacy-core":["Patient consent and requests about their data","Consentement des patients et demandes sur leurs données"],
 "programmes-core":["Vaccination, HIV, tuberculosis and other programmes","Vaccination, VIH, tuberculose et autres programmes"],
 "referrals-core":["Patients sent to or received from another hospital","Patients adressés à un autre hôpital ou reçus de lui"],
 "reliability-core":["This page, the backups and the incidents","Cette page, les sauvegardes et les incidents"],
 "scheduling-core":["Appointments and diaries","Rendez-vous et agendas"],
 "specialty-core":["Files of the specialist departments","Dossiers des services spécialisés"],
 "m07-nutrition-delivery":["Sends each diet ordered on the ward to the kitchen","Envoie à la cuisine chaque régime prescrit dans le service"],
 "m13-feed-relay":["Sends each prescription to the pharmacy","Envoie chaque ordonnance à la pharmacie"],
 "clinical-peer-tokens":["Lets the services recognise each other","Permet aux services de se reconnaître entre eux"],
 "m37-roster-token":["Lets the platform read who is on duty","Permet à la plateforme de lire qui est de garde"],
 "audit-relay":["Brings every action to the activity log","Porte chaque action au journal d’activité"],
 "analytics-feed":["Brings the day’s activity to the reports","Porte l’activité du jour aux rapports"],
};
export function serviceAbout(name:string,locale:Locale):string|null{return ABOUT[name]?.[locale==="fr"?1:0]??null;}

/** Services that are down first; the others keep the order of the answer. */
export function downFirst(list:readonly Probe[]):Probe[]{return [...list].sort((a,b)=>Number(a.up)-Number(b.up));}

/** A size in the unit people read on a disk; the used and the whole share the unit of the whole. */
function sizes(locale:Locale,...bytes:number[]):string{
 const units=locale==="fr"?["o","Ko","Mo","Go","To"]:["B","KB","MB","GB","TB"];
 let step=0;for(let n=bytes[bytes.length-1];n>=1024&&step<units.length-1;n/=1024)step++;
 const f=new Intl.NumberFormat(locale,{maximumFractionDigits:1});
 return bytes.map(b=>f.format(b/1024**step)).join(" / ")+" "+units[step];
}
/** A running time in its two largest useful units; null when it was not read. */
function duration(seconds:number|null|undefined,locale:Locale):string|null{
 if(seconds==null)return null;
 const tr=words(locale),d=Math.floor(seconds/86400),h=Math.floor(seconds%86400/3600),m=Math.floor(seconds%3600/60);
 return d>0?d+" "+(d===1?tr("day","jour"):tr("days","jours")):h>0?`${h} h ${m} min`:`${m} min`;
}

type Gauge={icon:Icon;label:string;value:string|null;note:string;percent:number|null};
/** The standard of disk_warn_free_pct, used until the hospital's value is read. */
const DISK_FREE=20;
/** The four measures of the machine. A figure that is missing in the answer is said to be missing. `diskFree`: the hospital warns when less than this share is free. */
/** `busyFrom` and `fullFrom`: the hospital calls the processor busy, or the memory almost full, from these shares. */
export function meters(d:View,locale:Locale,diskFree=DISK_FREE,busyFrom=80,fullFrom=85):Gauge[]{
 const tr=words(locale),h=d.host,none=notRead(locale);
 // A share and its words; the warning stands in the note, because the bar has one colour.
 const share=(icon:Icon,label:string,part:number|null,note:string,high:boolean,warning:string):Gauge=>({icon,label,percent:part,value:part===null?null:part+" %",note:part===null?none:high?note+". "+warning:note});
 const load=h.load1==null||!h.processors?null:Math.round(100*h.load1/h.processors);
 const memory=h.memoryTotalBytes&&h.memoryAvailableBytes!=null?{all:h.memoryTotalBytes,used:h.memoryTotalBytes-h.memoryAvailableBytes}:null;
 // The backups and the database may lie on two disks: the fullest one stops the work first, so it is the one shown.
 const disks=h.disks.flatMap(x=>x.totalBytes&&x.freeBytes!=null?[{name:x.name,all:x.totalBytes,used:x.totalBytes-x.freeBytes}]:[]).sort((a,b)=>b.used/b.all-a.used/a.all);
 const disk=disks[0],unread=h.disks.length>disks.length;
 const diskName=disk?.name==="backups"?tr("Backup disk","Disque des sauvegardes"):tr("Server disk","Disque du serveur");
 const running=duration(h.uptimeSeconds,locale),memoryUsed=memory&&Math.round(100*memory.used/memory.all);
 return [
  share(Cpu,tr("Processor load","Charge du processeur"),load,h.processors+" "+(h.processors===1?tr("processor","processeur"):tr("processors","processeurs")),load!==null&&load>=busyFrom,tr("Very busy","Très chargé")),
  share(MemoryStick,tr("Memory used","Mémoire utilisée"),memoryUsed,memory?sizes(locale,memory.used,memory.all):"",memoryUsed!==null&&memoryUsed>=fullFrom,tr("Almost full","Presque pleine")),
  share(HardDrive,tr("Disk used","Disque utilisé"),disk?Math.round(100*disk.used/disk.all):null,disk?`${diskName}${tr(": "," : ")}${sizes(locale,disk.used,disk.all)}${unread?tr(". Another disk could not be read",". Un autre disque n’a pas pu être lu"):""}`:"",/* Compared unrounded, as the overview and the warning of the server do. */!!disk&&100*(disk.all-disk.used)/disk.all<diskFree,tr("Almost full","Presque plein")),
  {icon:Clock,label:tr("Running for","En marche depuis"),percent:null,value:running,note:running===null?none:tr("Since ","Depuis le ")+showTime(new Date(d.serverTime).getTime()-h.uptimeSeconds!*1000)},
 ];
}

/** The security certificate: how long it still holds. One that was not read is never shown as good. */
export function certificateState(c:Certificate|undefined,locale:Locale):State{
 const tr=words(locale),n=c?.daysLeft;
 if(n==null)return {words:notRead(locale),tone:"warn"};
 if(n<0)return {words:tr("Ended","Expiré"),tone:"bad"};
 return {words:n+" "+(n===1?tr("day left","jour restant"):n===0?tr("days left","jour restant"):tr("days left","jours restants")),tone:n<=7?"bad":n<=30?"warn":"ok"};
}
/** The second copy of the database: could it take over now? Undefined while it is being read. */
function standbyState(f:Read<Failover>,locale:Locale):State{
 const tr=words(locale),d=f.data;
 if(f.failure)return f.failure.kind==="forbidden"?{words:tr("Not open to your job","Non ouvert à votre fonction"),tone:"off"}:{words:notRead(locale),tone:"warn"};
 if(!d)return {words:tr("Reading…","Lecture…"),tone:"off"};
 if(!d.configured)return {words:tr("None set up","Aucune"),tone:"off"};
 if(!d.reachable)return {words:tr("No answer","Pas de réponse"),tone:"bad"};
 return d.standbyReady?{words:tr("Ready to take over","Prête à prendre le relais"),tone:"ok"}:{words:tr("Not ready","Pas prête"),tone:"bad"};
}

/** Why the page has nothing to show: each reason has its own words, and "Try again" stands only where it can help. */
export function ReadFailure({failure,locale,retry}:{failure:Failure;locale:Locale;retry:()=>void}){
 const tr=words(locale);
 switch(failure.kind){
  case "forbidden":return <StateMessage kind="denied" lang={locale} message={tr("Your job may not see the state of the server.","Votre fonction ne permet pas de voir l’état du serveur.")}/>;
  case "unauthorized":return <StateMessage kind="login" lang={locale} message={tr("Your session has ended. Sign in again.","Votre session est terminée. Reconnectez-vous.")}/>;
  case "offline":return <StateMessage kind="unavailable" lang={locale} message={tr("This device has no network. The page reads again when it is back.","Cet appareil n’a pas de réseau. La page relit dès son retour.")} onRetry={retry}/>;
  case "notconfigured":return <StateMessage kind="unavailable" lang={locale} message={tr("Watching the server is not set up on this installation.","La surveillance du serveur n’est pas configurée sur cette installation.")}/>;
  default:return <StateMessage kind="error" lang={locale} message={tr("The state of the server could not be read. This does not say that the server is down.","L’état du serveur n’a pas pu être lu. Cela ne veut pas dire que le serveur est arrêté.")} onRetry={retry}/>;
 }
}

/** One service: its name and use, its state, how long it took to answer, and for a stopped one when it last worked and the way to report it. */
function ServiceRow({s,locale}:{s:Probe;locale:Locale}){
 const tr=words(locale),about=serviceAbout(s.name,locale),name=partWord(locale,s.name),report=tr("Report a problem","Signaler un problème");
 return <li className={styles.row+" "+own.service}>
  <div className={styles.what}><h4>{name}</h4>{about&&<p>{about}</p>}</div>
  <div>{s.up?<Pill tone="ok" icon={CircleCheck}>{tr("Up","En marche")}</Pill>:<Pill tone="bad" icon={CircleX}>{tr("Down","Arrêté")}</Pill>}</div>
  <div className={own.time}>{s.httpStatus===null?tr("No answer","Pas de réponse"):!s.up?tr("Answers with an error","Répond par une erreur"):s.responseMs===null?"—":s.responseMs+" ms"}
   {!s.up&&s.lastUpAt!==undefined&&<small>{s.lastUpAt?tr("Last seen up: ","Vu en marche : ")+showTime(s.lastUpAt):tr("Not seen up since the watch started","Pas vu en marche depuis le début de la surveillance")}</small>}</div>
  <div className={own.report}>{!s.up&&<Link className="button-secondary" href={screenPath("M40-S02")+"?service="+encodeURIComponent(s.name)} aria-label={report+(locale==="fr"?" : ":": ")+name}><Siren aria-hidden="true"/>{report}</Link>}</div>
 </li>;
}

/** The failures of the last 24 hours, newest first: what, where in the program, which version, how often and when. The words of the program stay as they are: the supplier needs them. */
function FailureList({f,locale}:{f:Failures;locale:Locale}){
 const tr=words(locale);
 if(f.kinds.length===0)return null;
 return <>
  <h3 className={styles.gh}>{tr("Failures in 24 hours","Pannes en 24 heures")} <small>{f.count}</small></h3>
  <ul className={styles.rows}>{f.kinds.map(k=><li key={[k.service,k.version,k.type,k.place].join()} className={styles.row+" "+own.service}>
   <div className={styles.what}><h4>{k.service==="several"?tr("Several services","Plusieurs services"):partWord(locale,k.service)}</h4><p className={own.failure}>{k.type}{k.place!=="-"&&<><br/>{k.place}</>}</p></div>
   <div>{k.count} ×</div>
   <div className={own.time}>{showTime(k.lastAt)}<small>{tr("First: ","Première : ")+showTime(k.firstAt)}</small><small>{tr("Version ","Version ")+k.version}</small></div>
  </li>)}</ul>
 </>;
}

/** What the server answered, drawn. */
export function ServerView({data:d,failover,locale,diskFree,busyFrom,fullFrom}:{data:View;failover:Read<Failover>;locale:Locale;diskFree?:number;busyFrom?:number;fullFrom?:number}){
 const tr=words(locale),db=d.database,none=notRead(locale),certificate=certificateState(d.certificate,locale),standby=standbyState(failover,locale);
 const takeover=failover.data?.standbyReady?failover.data.takeoverSeconds:0;
 return <>
  <div className={styles.g4}>{meters(d,locale,diskFree,busyFrom,fullFrom).map(m=><Meter key={m.label} {...m}/>)}</div>
  <div className={styles.two}>
   <Card icon={Database} title={tr("Database","Base de données")}><dl>
    <dt>{tr("Main copy","Copie principale")}</dt><dd><Pill tone={db.reachable?"ok":"bad"}>{db.reachable?tr("Up","En marche"):tr("No answer","Pas de réponse")}</Pill></dd>
    <dt>{tr("Standby copy","Copie de secours")}</dt><dd><Pill tone={standby.tone}>{standby.words}</Pill></dd>
    {takeover?<><dt>{tr("Takes over by itself after","Prend le relais seule après")}</dt><dd>{takeover} s</dd></>:null}
    <dt>{tr("Size","Taille")}</dt><dd>{db.sizeBytes==null?none:sizes(locale,db.sizeBytes)}</dd>
    <dt>{tr("Connections","Connexions")}</dt><dd>{db.connections==null||db.maxConnections==null?none:db.connections+" / "+db.maxConnections}</dd>
    <dt>{tr("Running for","En marche depuis")}</dt><dd>{duration(db.uptimeSeconds,locale)??none}</dd>
    <dt>{tr("Version","Version")}</dt><dd>{db.version??none}</dd>
   </dl></Card>
   <Card icon={ShieldCheck} title={tr("Server","Serveur")}><dl>
    <dt>{tr("Security certificate","Certificat de sécurité")}</dt><dd><Pill tone={certificate.tone}>{certificate.words}</Pill></dd>
    {d.certificate?.expiresAt&&<><dt>{tr("Certificate ends on","Fin du certificat")}</dt><dd>{showTime(d.certificate.expiresAt)}</dd></>}
    <dt>{tr("Errors in 24 hours","Erreurs en 24 heures")}</dt><dd>{d.failures?d.failures.running?d.failures.count:tr("No longer counted","Ne sont plus comptées"):d.errors.telemetryErrors??none}</dd>
    <dt>{tr("Open incidents","Incidents ouverts")}</dt><dd>{d.errors.openIncidents??none}</dd>
   </dl></Card>
  </div>
  <h3 className={styles.gh}>{tr("Services","Services")} <small>{d.services.filter(s=>s.up).length} / {d.services.length} {tr("up","en marche")}</small></h3>
  {d.services.length===0?<StateMessage kind="unavailable" lang={locale} message={tr("No service is being watched on this installation.","Aucun service n’est surveillé sur cette installation.")}/>
   :<ul className={styles.rows}>{downFirst(d.services).map(s=><ServiceRow key={s.name} s={s} locale={locale}/>)}</ul>}
  {d.failures&&<FailureList f={d.failures} locale={locale}/>}
  <div className={own.foot}>
   <p className={styles.n}>{tr("A stopped service is started again on the server itself, by the technician. This page cannot do it.","Un service arrêté se redémarre sur le serveur lui-même, par le technicien. Cette page ne peut pas le faire.")} {
    d.automaticRestart===true?tr("Automatic restart is on: a service that ends by itself is started again; one that a person stopped is not. This page cannot tell whether one that hangs is restarted too.","Le redémarrage automatique est activé : un service qui s’arrête de lui-même est relancé ; un service arrêté par une personne ne l’est pas. Cette page ne peut pas dire si un service bloqué est relancé aussi.")
    :d.automaticRestart===false?tr("Automatic restart is off.","Le redémarrage automatique est désactivé.")
    :tr("It cannot tell whether automatic restart is on.","Elle ne peut pas dire si le redémarrage automatique est activé.")}</p>
   <Link className="button-secondary" href={screenPath("M40-S02")}><Siren aria-hidden="true"/>{tr("Open the incidents page","Ouvrir la page des incidents")}</Link>
  </div>
 </>;
}

/** Reads the server and the standby copy when the section opens, each minute, and on demand. An answer older than the last one asked is dropped. */
function useServer(){
 const [server,setServer]=useState<Read<View>>({}),[failover,setFailover]=useState<Read<Failover>>({}),[busy,setBusy]=useState(false);
 const latest=useRef(0),ctl=useRef<AbortController|null>(null);
 const read=useCallback(async()=>{
  const id=++latest.current;ctl.current?.abort();
  const signal=(ctl.current=new AbortController()).signal;
  setBusy(true);
  const standby=call<Failover>("GET","failover",{signal}).then(r=>{if(id===latest.current)setFailover(r.ok?{data:r.data}:{failure:r});});
  const r=await call<View>("GET","server-health",{signal});
  if(id===latest.current){
   // The last good figures stay on screen with a warning; a refusal takes them away.
   setServer(old=>r.ok?{data:r.data}:{data:r.kind==="forbidden"||r.kind==="unauthorized"?undefined:old.data,failure:r});
   setBusy(false);
  }
  await standby;
 },[]);
 useEffect(()=>{void read();return()=>{latest.current++;ctl.current?.abort();};},[read]);
 useAutoRefresh(read,true,EVERY_MS);
 return {server,failover,busy,read};
}

export function Server({locale}:PanelProps){
 useFacilityProfile();
 const tr=words(locale),{server,failover,busy,read}=useServer(),{data,failure}=server;
 const diskFree=useFacilityNumber("/api/reliability/proxy/facility-settings","disk_warn_free_pct")??undefined;
 const busyFrom=useFacilityNumber("/api/reliability/proxy/facility-settings","processor_warn_pct")??undefined,fullFrom=useFacilityNumber("/api/reliability/proxy/facility-settings","memory_warn_pct")??undefined;
 const checked=data&&showTime(data.serverTime);
 return <>
  <Head about="server" locale={locale} title={tr("Server and services","Serveur et services")} note={(checked?tr(`Checked ${checked}. `,`Vérifié le ${checked}. `):"")+tr("The page asks again every minute.","La page redemande chaque minute.")}>
   <button type="button" className="button-secondary" disabled={busy} onClick={()=>void read()}><RefreshCw aria-hidden="true"/>{busy?tr("Checking…","Vérification…"):tr("Check now","Vérifier")}</button>
  </Head>
  {failure&&<ReadFailure failure={failure} locale={locale} retry={()=>void read()}/>}
  {failure&&checked&&<p className={styles.n}>{tr(`The figures below are those of ${checked}.`,`Les chiffres ci-dessous sont ceux du ${checked}.`)}</p>}
  {data?<ServerView data={data} failover={failover} locale={locale} diskFree={diskFree} busyFrom={busyFrom} fullFrom={fullFrom}/>:!failure&&<StateMessage kind="loading" lang={locale} message={tr("Reading the state of the server…","Lecture de l’état du serveur…")}/>}
 </>;
}
