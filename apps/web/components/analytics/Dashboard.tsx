"use client";
import {AnFrame,Badge,Empty,FailureView,Loading,fmtDay,fmtTime,styles,useAn,useLoad} from "./ui";
import {Figure,Watermark,metricName} from "./parts";
import {RefreshCw} from "lucide-react";
import {PanelAction,StatTile,TileList} from "../dashboards/kit";
import {call} from "../../lib/analytics/client";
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
 const maxVal=numericTiles.reduce((m,x)=>Math.max(m,Math.abs(Number(x.value))),1);
 const freshCount=freshness.filter(f=>!f.stale&&(f.quarantined??0)===0).length;
 const staleCount=freshness.filter(f=>f.stale).length;
 const quarantinedFeeds=freshness.filter(f=>!f.stale&&(f.quarantined??0)>0).length;
 const totalFeeds=Math.max(freshness.length,1);
 return <>
  <section className={styles.panel} aria-labelledby="tiles-h">
   <div className={styles.actions} style={{marginTop:0,justifyContent:"space-between"}}>
    <h2 id="tiles-h">{t("nav.dashboard")}</h2>
    <PanelAction onClick={d.reload} icon={RefreshCw}>{t("common.refresh")}</PanelAction>
   </div>
   {tiles.length===0?<Empty message="db.noTiles"/>:<>
    <TileList label={t("nav.dashboard")}>
     {tiles.map(x=><StatTile key={x.metricKey} label={metricName(lang,x)} value={<Figure row={x}/>}
      tone={x.stale?"warning":undefined}
      hint={`${t("db.period")}: ${fmtDay(x.periodStart)} → ${fmtDay(x.periodEnd)} · ${t("db.computed")}: ${fmtTime(lang,x.computedAt)}`}/>)}
    </TileList>
    {numericTiles.length>0&&<div className={styles.chartCard} style={{marginTop:16}}>
     <h3>{lang==="fr"?"Comparaison visuelle des indicateurs":"Visual comparison of indicators"}</h3>
     <svg className={styles.chartSvg} viewBox={`0 0 640 ${numericTiles.length*34+12}`} role="img" aria-label={lang==="fr"?"Graphique en barres des indicateurs de l’établissement":"Facility indicators bar chart"}>
      {numericTiles.map((x,i)=>{
       const val=Number(x.value);
       const pct=Math.max(4,Math.round((Math.abs(val)/maxVal)*320));
       const y=i*34+6;
       const label=metricName(lang,x);
       const shortLabel=label.length>28?label.slice(0,26)+"…":label;
       return <g key={x.metricKey} transform={`translate(0,${y})`}>
        <text x={0} y={17} fontSize="12" fill="currentColor">{shortLabel}</text>
        <rect x={220} y={4} width={320} height={18} rx={4} fill="var(--surface)" stroke="var(--border)"/>
        <rect x={220} y={4} width={pct} height={18} rx={4} fill={x.stale?"var(--warn-fg)":"var(--action,#1664D4)"}/>
        <text x={552} y={17} fontSize="12" fontWeight="700" fill="var(--navy)">{x.value}{x.unit==="PERCENT"?"%":""}</text>
       </g>;
      })}
     </svg>
    </div>}
   </>}
  </section>
  <section className={styles.panel} aria-labelledby="fresh-h">
   <h2 id="fresh-h">{t("db.freshness")}</h2>
   {freshness.length>0&&<div>
    <div className={styles.freshTrack} role="img" aria-label={`${t("db.fresh")}: ${freshCount}, ${t("db.stale")}: ${staleCount}`}>
     {freshCount>0&&<div style={{width:`${(freshCount/totalFeeds)*100}%`,background:"var(--ok-fg)"}} title={`${t("db.fresh")}: ${freshCount}`}/>}
     {quarantinedFeeds>0&&<div style={{width:`${(quarantinedFeeds/totalFeeds)*100}%`,background:"var(--warn-fg)"}} title={`Quarantined: ${quarantinedFeeds}`}/>}
     {staleCount>0&&<div style={{width:`${(staleCount/totalFeeds)*100}%`,background:"var(--danger-fg)"}} title={`${t("db.stale")}: ${staleCount}`}/>}
    </div>
    <p className={styles.freshLegend}>
     <span><span className={styles.freshDot} style={{background:"var(--ok-fg)"}}/>{t("db.fresh")}: {freshCount}</span>
     <span><span className={styles.freshDot} style={{background:"var(--warn-fg)"}}/>{lang==="fr"?"Avec quarantaine":"With quarantine"}: {quarantinedFeeds}</span>
     <span><span className={styles.freshDot} style={{background:"var(--danger-fg)"}}/>{t("db.stale")}: {staleCount}</span>
    </p>
   </div>}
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
 return <AnFrame active="dashboard" title="db.title" intro="db.intro"><Body/></AnFrame>;
}
