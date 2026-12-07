"use client";
import {AnFrame,Badge,Empty,FailureView,Loading,fmtDay,fmtTime,styles,useAn,useLoad} from "./ui";
import {BarChart,Figure,Watermark,metricName} from "./parts";
import {RefreshCw} from "lucide-react";
import {DistributionBar,PanelAction,StatTile,TileList} from "../dashboards/kit";
import {call,showValue} from "../../lib/analytics/client";
import {enumLabel} from "../../lib/analytics/i18n";

type Tile={metricKey:string;nameEn:string;nameFr:string;unit:string;periodStart:string;periodEnd:string;state:string;numerator:string|null;denominator:string|null;value:string|null;
 cohortSize:number;unknownCount:number;stale:boolean;computedAt:string};
type Fresh={sourceKey:string;name:string;domain:string;status:string;watermark:string|null;stale:boolean;quarantined:number|null;factCount:number|null};
type Dash={tiles:Tile[];freshness:Fresh[]};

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
