"use client";
import {AlertTriangle,Clock,Cpu,Database,HardDrive,MemoryStick,RefreshCw,Server,Activity} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {partWord} from "./state-words";
import {Badge,Empty,FailureView,Loading,fmtTime,styles,toneFor,useLoad,useRl,humanize} from "./ui";
import {call} from "../../lib/reliability/client";
import {useFacilityNumber} from "../../lib/settings/use-facility-codes";
import {enumLabel} from "../../lib/reliability/i18n";
import type {Key} from "../../lib/reliability/i18n";

type Probe={name:string;up:boolean;httpStatus:number|null;responseMs:number|null};
type Disk={name:string;totalBytes:number|null;freeBytes:number|null};
type Host={processors:number;load1?:number|null;uptimeSeconds:number|null;memoryTotalBytes?:number|null;memoryAvailableBytes?:number|null;serviceUptimeSeconds:number;disks:Disk[]};
type Db={reachable:boolean;version?:string;sizeBytes?:number;connections?:number;maxConnections?:number;uptimeSeconds?:number};
type Ev={occurredAt:string;level:string;eventType:string;message:string};
/** null: not counted, because the database that keeps them did not answer. */
type Errs={telemetryErrors:number|null;telemetryWarnings:number|null;openIncidents:number|null;failedBackups:number|null;failedCopies:number|null;recent:Ev[]};
type Certificate={expiresAt:string|null;daysLeft:number|null};
type View={serverTime:string;host:Host;certificate?:Certificate;services:Probe[];servicesUp:number;servicesTotal:number;database:Db;errors:Errs};

export function bytes(n:number|null|undefined):string{
 if(n===null||n===undefined)return "—";
 const u=["B","KB","MB","GB","TB"];let i=0;let v=n;
 while(v>=1024&&i<u.length-1){v/=1024;i++;}
 return `${v.toFixed(v<10&&i>0?1:0)} ${u[i]}`;
}
function pct(part:number|null|undefined,whole:number|null|undefined){return part==null||!whole?null:Math.round(100*part/whole);}

/** IT administrator server view (M40-S01): host load, memory, disk, uptime, every service probed now, the database and the last day's problems. Read only. */
export function ServerPanel(){
 const {t,lang}=useRl();
 const v=useLoad<View>(s=>call<View>("GET","server-health",{signal:s}),[]);
 // The limit of the disk warning the administrator receives (ServerWatch); until it is read, the shipped one.
 const diskWarn=useFacilityNumber("/api/reliability/proxy/facility-settings","disk_warn_free_pct")??20;
 // The shares from which the processor and the memory change colour; until they are read, the shipped ones.
 const cpuWarn=useFacilityNumber("/api/reliability/proxy/facility-settings","processor_warn_pct")??80,cpuBad=useFacilityNumber("/api/reliability/proxy/facility-settings","processor_crit_pct")??100;
 const memWarn=useFacilityNumber("/api/reliability/proxy/facility-settings","memory_warn_pct")??85,memBad=useFacilityNumber("/api/reliability/proxy/facility-settings","memory_crit_pct")??95;
 // Someone without the IT permission sees nothing rather than an error: the board below still serves them.
 if(v.phase==="failed"&&v.failure?.status===403)return null;
 if(v.phase==="loading"&&!v.data)return <Loading/>;
 if(v.phase==="failed"||!v.data)return <FailureView failure={v.failure!} onRetry={v.reload}/>;
 const d=v.data,h=d.host;
 const dur=(s:number|null|undefined)=>{
  if(s==null)return t("sh.unknown");
  const days=Math.floor(s/86400),hrs=Math.floor(s%86400/3600),min=Math.floor(s%3600/60);
  return days>0?t("sh.days",{d:days,h:hrs}):t("sh.hours",{h:hrs,m:min});
 };
 const memUsed=h.memoryTotalBytes!=null&&h.memoryAvailableBytes!=null?h.memoryTotalBytes-h.memoryAvailableBytes:null;
 const memPct=pct(memUsed,h.memoryTotalBytes);
 const disk=h.disks[0];const diskFreePct=pct(disk?.freeBytes,disk?.totalBytes);
 // Compared unrounded, as the server does, so the panel and the warning agree. Nearly full (5 % or less) stays the worst state whatever the limit is.
 const diskLow=!!disk?.totalBytes&&disk.freeBytes!=null&&100*disk.freeBytes/disk.totalBytes<diskWarn;
 const loadPct=h.load1==null?null:Math.round(100*h.load1/h.processors);
 const level=(p:number|null,warn:number,bad:number)=>p==null?"UNKNOWN":p>=bad?"DOWN":p>=warn?"DEGRADED":"HEALTHY";
 const tiles:{icon:LucideIcon;label:Key;value:string;sub?:string;state:string}[]=[
  {icon:Cpu,label:"sh.cpu",value:h.load1==null?"—":h.load1.toFixed(2),sub:t("sh.cpuOf",{n:h.processors}),state:level(loadPct,cpuWarn,cpuBad)},
  {icon:MemoryStick,label:"sh.memory",value:memPct==null?"—":`${memPct} %`,sub:`${bytes(memUsed)} / ${bytes(h.memoryTotalBytes)}`,state:level(memPct,memWarn,memBad)},
  {icon:HardDrive,label:"sh.disk",value:diskFreePct==null?"—":`${diskFreePct} %`,sub:disk?`${bytes(disk.freeBytes)} / ${bytes(disk.totalBytes)}`:undefined,state:diskFreePct==null?"UNKNOWN":diskFreePct<=5?"DOWN":diskLow?"DEGRADED":"HEALTHY"},
  {icon:Clock,label:"sh.uptime",value:dur(h.uptimeSeconds),sub:`${t("sh.svcUptime")}: ${dur(h.serviceUptimeSeconds)}`,state:"HEALTHY"},
  {icon:Server,label:"sh.services",value:`${d.servicesUp} / ${d.servicesTotal}`,state:d.servicesTotal===0?"UNKNOWN":d.servicesUp===d.servicesTotal?"HEALTHY":"DOWN"},
  {icon:Database,label:"sh.db",value:d.database.reachable?t("sh.dbUp"):lang==="fr"?"Pas de réponse":"No answer",sub:d.database.reachable?`${t("sh.dbConn")}: ${d.database.connections} / ${d.database.maxConnections}`:undefined,state:d.database.reachable?"HEALTHY":"DOWN"},
 ];
 const e=d.errors;
 const counts:[Key,number|null][]=[["sh.errErrors",e.telemetryErrors],["sh.errWarnings",e.telemetryWarnings],["sh.errIncidents",e.openIncidents],["sh.errBackups",e.failedBackups],["sh.errCopies",e.failedCopies]];
 const down=d.services.filter(s=>!s.up);
 return <section className={styles.panel} aria-labelledby="sh-h">
  <h2 id="sh-h">{t("sh.title")}</h2>
  <p className={styles.hint}>{t("sh.intro")} {fmtTime(lang,d.serverTime)}</p>
  <div className={styles.actions}><button type="button" className="button-secondary" onClick={v.reload}><RefreshCw aria-hidden="true"/>{t("common.refresh")}</button></div>
  <ul className={styles.hub}>
   {tiles.map(x=><li key={x.label} className={styles.card}>
    <h3><x.icon aria-hidden="true" size={18}/> {t(x.label)}</h3>
    <strong className={styles.mono}>{x.value}</strong> <Badge tone={toneFor(x.state)}>{enumLabel(lang,"health",x.state)}</Badge>
    {x.sub&&<p className={styles.hint}>{x.sub}</p>}
   </li>)}
  </ul>
  <h3><Activity aria-hidden="true" size={18}/> {t("sh.services")}</h3>
  {d.services.length===0?<Empty message="hl.none" hint={false}/>:<>
   {down.length>0&&<p><Badge tone={toneFor("DOWN")}>{t("sh.down")}</Badge> {down.map(s=>partWord(lang,s.name)).join(", ")}</p>}
   <div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t("sh.svcName")}</th><th>{t("sh.svcState")}</th><th>{t("sh.svcMs")}</th></tr></thead>
    <tbody>{d.services.map(s=><tr key={s.name}><td>{partWord(lang,s.name)}</td><td><Badge tone={toneFor(s.up?"HEALTHY":"DOWN")}>{t(s.up?"sh.up":"sh.down")}</Badge></td><td>{s.responseMs??"—"}</td></tr>)}</tbody>
   </table></div>
   <ul className={styles.cards}>{d.services.map(s=><li key={s.name} className={styles.card}><span>{partWord(lang,s.name)}</span> <Badge tone={toneFor(s.up?"HEALTHY":"DOWN")}>{t(s.up?"sh.up":"sh.down")}</Badge></li>)}</ul>
  </>}
  {d.database.reachable&&<dl className={styles.kv}>
   <dt>{t("sh.dbVersion")}</dt><dd className={styles.mono}>{d.database.version}</dd>
   <dt>{t("sh.dbSize")}</dt><dd>{bytes(d.database.sizeBytes)}</dd>
   {d.certificate&&<><dt>{t("sh.certEnds")}</dt><dd>{d.certificate.expiresAt===null?t("sh.unknown"):`${fmtTime(lang,d.certificate.expiresAt)} (${t("sh.certDays",{n:d.certificate.daysLeft??0})})`}</dd></>}
  </dl>}
  <h3><AlertTriangle aria-hidden="true" size={18}/> {t("sh.errors")}</h3>
  <ul className={styles.hub}>{counts.map(([k,n])=><li key={k} className={styles.card}><h3>{t(k)}</h3><strong className={styles.mono}>{n??"—"}</strong> </li>)}</ul>
  <h3><Clock aria-hidden="true" size={18}/> {t("sh.recent")}</h3>
  {!d.database.reachable?<p className={styles.hint}>{lang==="fr"?"La base de données ne répond pas : les problèmes récents n’ont pas pu être lus.":"The database does not answer: the recent problems could not be read."}</p>:e.recent.length===0?<p className={styles.hint}>{t("sh.noRecent")}</p>:
   <ul className={styles.list}>{e.recent.map((r,i)=><li key={i}><Badge tone={toneFor(r.level==="ERROR"?"DOWN":"DEGRADED")}>{enumLabel(lang,"level",r.level)}</Badge> {fmtTime(lang,r.occurredAt)} <span>{humanize(r.eventType)}</span> — {r.message}</li>)}</ul>}
 </section>;
}
