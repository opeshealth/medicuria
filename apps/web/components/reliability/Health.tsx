"use client";
/** Health of the services and of the standby database. */
import {RefreshCw,ServerCog,HeartPulse} from "lucide-react";
import {ModuleSettingsPanel} from "../settings/ModuleSettingsPanel";
import {stateWord} from "./state-words";
import {ServerPanel} from "./ServerPanel";
import {ServiceLinks} from "./ServiceLinks";
import {useContext} from "react";
import {Badge,Empty,FailureView,Loading,RlFrame,ServerShownAbove,styles,toneFor,useLoad,useRl} from "./ui";
import {call} from "../../lib/reliability/client";
import type {Page} from "../../lib/reliability/client";
import {enumLabel} from "../../lib/reliability/i18n";

type Svc={id:string;serviceKey:string;name:string;tier:string;ownerRef:string;recoveryBoundary:string;sloTargetPct:string|number;health:string;dependencyDegraded:boolean;signals:Record<string,string|number>};
type Board={services:Svc[];serverTime:string;freshnessSeconds:number};
type Member={name:string;role:"LEADER"|"SYNC_STANDBY"|"STANDBY";state:string;lagBytes:number|null};
type FailoverState={configured:boolean;reachable:boolean;leader?:string|null;standbyReady?:boolean;members:Member[];takeoverSeconds?:number};

/** The database failover set: which server leads and whether the standby could take over now. Read only; the values are facility settings. */
function Failover(){
 const {t,lang}=useRl();
 const f=useLoad<FailoverState>(s=>call<FailoverState>("GET","failover",{signal:s}),[]);
 if(!f.data)return null;
 const d=f.data;
 return <section className={styles.panel} aria-labelledby="fo-h">
  <h2 id="fo-h"><ServerCog aria-hidden="true" size={20}/> {t("fo.title")}</h2>
  {!d.configured?<p className={styles.hint}>{t("fo.off")}</p>:!d.reachable?<p><Badge tone={toneFor("DOWN")}>{t("fo.down")}</Badge></p>:<>
   <p className={styles.hint}>{t("fo.intro")}</p>
   <p><Badge tone={toneFor(d.standbyReady?"HEALTHY":"DOWN")}>{t(d.standbyReady?"fo.ready":"fo.notReady")}</Badge></p>
   <div className={`${styles.tableWrap} ${styles.tableKeep}`}><table className={styles.table}>
    <thead><tr><th>{t("fo.server")}</th><th>{t("fo.role")}</th><th>{t("fo.state")}</th><th>{t("fo.behind")}</th></tr></thead>
    <tbody>{d.members.map(x=><tr key={x.name}><td className={styles.mono}>{x.name}</td><td>{t(`fo.${x.role}`)}</td><td>{stateWord(lang,x.state)}</td><td>{x.lagBytes===null?"—":String(Math.ceil(x.lagBytes/1024))}</td></tr>)}</tbody>
   </table></div>
   {d.takeoverSeconds?<p className={styles.hint}>{t("fo.takeover",{n:d.takeoverSeconds})} {t("fo.change")}</p>:null}
  </>}
 </section>;
}

/** State of every service, and the number of open incidents. */
function Body(){
 const {t,lang}=useRl();
 // Under the drawn Service health page the server and the links between services already stand on that page: they are not shown twice.
 const above=useContext(ServerShownAbove);
 const b=useLoad<Board>(s=>call<Board>("GET","health-board",{signal:s}),[]);
 const open=useLoad<Page<unknown>>(s=>call("GET","incidents",{query:{status:"OPEN",size:1},signal:s}),[]);
 if(b.phase==="loading"&&!b.data)return <Loading/>;
 // The board alone failed: the server, the links, the standby database and the settings have answers of their own.
 if(b.phase==="failed"||!b.data)return <><FailureView failure={b.failure!} onRetry={b.reload}/>
  {b.failure?.kind!=="unauthorized"&&b.failure?.kind!=="forbidden"&&<>{!above&&<><ServerPanel/><ServiceLinks/></>}<Failover/><ModuleSettingsPanel base="/api/reliability/proxy/facility-settings" lang={lang}/></>}</>;
 const sv=b.data.services;
 const num=(v:string|number|undefined)=>v===undefined?"—":String(v);
 return <>
  {!above&&<><ServerPanel/><ServiceLinks/></>}
  <ul className={styles.hub}>
   {(["HEALTHY","DEGRADED","DOWN","UNKNOWN"] as const).map(h=><li key={h} className={styles.card}>
    <h3><Badge tone={toneFor(h)}>{enumLabel(lang,"health",h)}</Badge></h3><strong className={styles.mono}>{sv.filter(x=>x.health===h).length}</strong></li>)}
   <li className={styles.card}><h3>{t("hl.openIncidents")}</h3><strong className={styles.mono}>{open.data?String(open.data.total):"—"}</strong></li>
  </ul>
  <p className={styles.hint}>{t("hl.freshness",{n:b.data.freshnessSeconds})}</p>
  <section className={styles.panel} aria-labelledby="sv-h">
   <h2 id="sv-h"><HeartPulse aria-hidden="true" size={20}/> {t("hl.services")}</h2>
   <div className={styles.actions}><button type="button" className="button-secondary" onClick={()=>{b.reload();open.reload();}}><RefreshCw aria-hidden="true"/>{t("common.refresh")}</button></div>
   {sv.length===0?<Empty message="hl.none" hint={false}/>:<>
    <div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t("common.service")}</th><th>{t("common.status")}</th><th>{t("hl.saturation")}</th><th>{t("hl.backlog")}</th><th>{t("hl.latency")}</th><th>{t("hl.errors")}</th><th>{t("hl.boundary")}</th></tr></thead>
     <tbody>{sv.map(x=><tr key={x.id}>
      <td><strong>{x.name}</strong><br/><span className={styles.mono}>{x.serviceKey}</span> · {enumLabel(lang,"tier",x.tier)} · {t("hl.owner")}: {x.ownerRef}</td>
      <td><Badge tone={toneFor(x.health)}>{enumLabel(lang,"health",x.health)}</Badge>{x.dependencyDegraded&&<span className={styles.note}>{t("hl.dependency")}</span>}</td>
      <td>{num(x.signals.SATURATION_PCT)}</td><td>{num(x.signals.BACKLOG)}</td><td>{num(x.signals.LATENCY_P95_MS)}</td><td>{num(x.signals.ERROR_RATE_PCT)}</td><td>{x.recoveryBoundary}</td>
     </tr>)}</tbody>
    </table></div>
    <ul className={styles.cards}>{sv.map(x=><li key={x.id} className={styles.card}>
     <strong>{x.name}</strong> <Badge tone={toneFor(x.health)}>{enumLabel(lang,"health",x.health)}</Badge>
     <dl><dt>{t("hl.saturation")}</dt><dd>{num(x.signals.SATURATION_PCT)}</dd><dt>{t("hl.backlog")}</dt><dd>{num(x.signals.BACKLOG)}</dd><dt>{t("hl.boundary")}</dt><dd>{x.recoveryBoundary}</dd></dl>
    </li>)}</ul>
   </>}
  </section>
  <Failover/>
  <ModuleSettingsPanel base="/api/reliability/proxy/facility-settings" lang={lang}/>
 </>;
}
export default function Health(){return <RlFrame active="health" intro="hl.intro"><Body/></RlFrame>;}
