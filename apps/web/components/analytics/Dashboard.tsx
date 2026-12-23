"use client";
/** Statistics home: indicator tiles, how fresh each data source is, and the last reports. */
import {AnFrame,Badge,Empty,FailureView,Loading,fmtDay,fmtTime,styles,useAn,useLoad} from "./ui";
import {BarChart,Figure,Watermark,metricName} from "./parts";
import {RefreshCw} from "lucide-react";
import {screenLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {SheetActions} from "./SheetPreview";
import {runSheet,span,tilesSheet} from "./sheets";
import type {RunLike} from "./sheets";
import type {Page} from "../../lib/analytics/client";
import {DistributionBar,PanelAction,StatTile,TileList} from "../dashboards/kit";
import {call,showValue} from "../../lib/analytics/client";
import {enumLabel} from "../../lib/analytics/i18n";

type Tile={metricKey:string;nameEn:string;nameFr:string;unit:string;periodStart:string;periodEnd:string;state:string;numerator:string|null;denominator:string|null;value:string|null;
 cohortSize:number;unknownCount:number;stale:boolean;computedAt:string};
type Fresh={sourceKey:string;name:string;domain:string;status:string;watermark:string|null;stale:boolean;quarantined:number|null;factCount:number|null};
type Dash={tiles:Tile[];freshness:Fresh[]};
type Run=RunLike&{id:string;status:string;finishedAt:string|null;createdAt:string};

/** The latest finished reports, each ready to preview, print or export in one click. */
function RecentReports(){
 const {lang}=useAn();
 const runs=useLoad<Page<Run>>(s=>call("GET","runs",{query:{status:"SUCCEEDED",size:5},signal:s}),[]);
 const nm=(x:{nameEn:string;nameFr:string})=>lang==="fr"?x.nameFr:x.nameEn;
 const load=async(id:string)=>{const r=await call<Run>("GET",`runs/${id}`);return r.ok?runSheet(lang,r.data):null;};
 return <section className={styles.panel} aria-labelledby="recent-h">
  <h2 id="recent-h">{lang==="fr"?"Derniers rapports terminés":"Latest finished reports"}</h2>
  {runs.phase==="loading"&&!runs.data?<Loading/>:runs.phase==="failed"||!runs.data?<FailureView failure={runs.failure!} onRetry={runs.reload}/>:
   runs.data.items.length===0?<Empty message="rp.noRuns" hint={false}/>:
   <ul className={styles.reportList}>{runs.data.items.map(r=><li key={r.id}>
    <div>
     <strong>{nm(r)}</strong>
     <span className={styles.hint}>{span(lang,r.periodStart,r.periodEnd)} · {fmtTime(lang,r.finishedAt??r.createdAt)}</span>
    </div>
    <SheetActions label={nm(r)} build={()=>load(r.id)}/>
   </li>)}</ul>}
 </section>;
}

function Body(){
 const {t,lang}=useAn();
 const d=useLoad<Dash>(s=>call<Dash>("GET","dashboard",{signal:s}),[]);
 if(d.phase==="loading"&&!d.data)return <Loading/>;
 if(d.phase==="failed"||!d.data)return <FailureView failure={d.failure!} onRetry={d.reload}/>;
 const {tiles,freshness}=d.data;
 const numericTiles=tiles.filter(x=>x.value!==null&&Number.isFinite(Number(x.value))&&x.state==="AVAILABLE").slice(0,8);
 const freshCount=freshness.filter(f=>!f.stale&&(f.quarantined??0)===0).length;
 const staleCount=freshness.filter(f=>f.stale).length;
 const quarantinedFeeds=freshness.filter(f=>!f.stale&&(f.quarantined??0)>0).length;
 return <>
  <section className={styles.panel} aria-labelledby="tiles-h">
   <div className={`${styles.actions} ${styles.spread}`}>
    <h2 id="tiles-h">{t("nav.dashboard")}</h2>
    <PanelAction onClick={d.reload} icon={RefreshCw}>{t("common.refresh")}</PanelAction>
   </div>
   <div className={styles.toolbar}>
    <p className={styles.hint}>{lang==="fr"?`${tiles.length} ${tiles.length===1?"indicateur":"indicateurs"} · sources à jour : ${freshCount} sur ${freshness.length}`:`${tiles.length} ${tiles.length===1?"indicator":"indicators"} · sources up to date: ${freshCount} of ${freshness.length}`}</p>
    <SheetActions disabled={tiles.length===0} build={()=>tilesSheet(lang,screenLabel("M28-S01",lang),tiles)}/>
   </div>
   {tiles.length===0?<Empty message="db.noTiles"/>:<>
    <TileList label={t("nav.dashboard")}>
     {tiles.map(x=><StatTile key={x.metricKey} label={metricName(lang,x)} value={<Figure row={x}/>}
      tone={x.stale?"warning":undefined}
      hint={`${t("db.period")}: ${fmtDay(x.periodStart)} → ${fmtDay(x.periodEnd)} · ${t("db.computed")}: ${fmtTime(lang,x.computedAt)}`}/>)}
    </TileList>
    {numericTiles.length>1&&<BarChart title={lang==="fr"?"Comparaison des indicateurs":"Indicators compared"}
     bars={numericTiles.map(x=>({key:x.metricKey,label:metricName(lang,x),value:Number(x.value),text:showValue(x,lang),warn:x.stale}))}/>}
   </>}
  </section>
  <RecentReports/>
  <section className={styles.panel} aria-labelledby="fresh-h">
   <h2 id="fresh-h">{t("db.freshness")}</h2>
   {freshness.length>0&&<DistributionBar quiet label={t("db.freshness")} empty={t("state.empty")} segments={[
    {key:"fresh",label:t("db.fresh"),value:freshCount,tone:"good"},
    {key:"held",label:lang==="fr"?"Avec des données mises de côté":"With data set aside",value:quarantinedFeeds,tone:"warning"},
    {key:"stale",label:t("db.stale"),value:staleCount,tone:"urgent"}]}/>}
   {freshness.length===0?<Empty hint={false}/>:
    <div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t("an.source")}</th><th>{t("common.status")}</th><th>{t("db.watermark")}</th><th>{t("db.freshness")}</th><th>{t("db.quarantineCol")}</th></tr></thead>
     <tbody>{freshness.map(f=><tr key={f.sourceKey}>
      <td>{f.name}</td>
      <td>{enumLabel(lang,"source",f.status)}</td><td>{f.watermark?<Watermark iso={f.watermark}/>:"—"}</td>
      <td><Badge tone={f.stale?"warn":"ok"}>{f.stale?t("db.stale"):t("db.fresh")}</Badge></td>
      <td>{f.quarantined===null?"—":f.quarantined>0?<Badge tone="warn">{t("db.quarantined",{n:f.quarantined})}</Badge>:"0"}</td>
     </tr>)}</tbody>
    </table></div>}
   <ul className={styles.cards}>
    {freshness.map(f=><li key={f.sourceKey} className={styles.card}>
     <strong>{f.name}</strong>
     <dl><dt>{t("db.watermark")}</dt><dd>{f.watermark?<Watermark iso={f.watermark}/>:"—"}</dd>
     <dt>{t("db.freshness")}</dt><dd>{f.stale?t("db.stale"):t("db.fresh")}</dd>
     <dt>{t("db.quarantineCol")}</dt><dd>{f.quarantined??"—"}</dd></dl>
    </li>)}
   </ul>
  </section>
 </>;
}
export default function Dashboard(){
 return <AnFrame active="dashboard" intro="db.intro"><Body/></AnFrame>;
}
