"use client";
import {useCallback,useEffect,useState} from "react";
import {QrCode} from "lucide-react";
import {ArrivalDesk} from "../../consultation/ArrivalDesk";
import {usePointDoor} from "../../consultation/PointDoor";
import {POINTS_BASE,readPoints,request,type Point} from "../../../lib/consultation/admin";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {Badge,CriticalAlert,CriticalAlerts,Panel,StateMessage} from "../kit/index";
import styles from "./office.module.css";

type Lang="en"|"fr";
const TEXT={
 en:{emergency:"Emergency? Send the person to the emergency room first. Register and pay afterwards.",arrivals:"Waiting at the desk",
  arrivalsNote:"People who scanned a check-in QR code or were given a number at the desk. Confirm who they are, then they join the queue.",
  points:"Self check-in",pointsNote:"Each point has its own QR code. A closed point registers nobody.",loading:"Loading the check-in points",failed:"The check-in points could not be read.",
  retry:"Try again",none:"No check-in point has been set up.",open:"Open",closed:"Closed",door:"Door",noDoor:"No door set"},
 fr:{emergency:"Urgence ? Envoyez d’abord la personne aux urgences. L’enregistrement et le paiement se font ensuite.",arrivals:"En attente à l’accueil",
  arrivalsNote:"Personnes qui ont scanné un code QR d’enregistrement ou reçu un numéro à l’accueil. Confirmez leur identité, puis elles rejoignent la file.",
  points:"Auto-enregistrement",pointsNote:"Chaque point a son propre code QR. Un point fermé n’enregistre personne.",loading:"Chargement des points d’enregistrement",failed:"Les points d’enregistrement n’ont pas pu être lus.",
  retry:"Réessayer",none:"Aucun point d’enregistrement n’a été créé.",open:"Ouvert",closed:"Fermé",door:"Porte",noDoor:"Aucune porte définie"}
} as const;

/**
 * The reception parts of the drawing that the office board does not carry: the emergency rule, the people waiting at the desk (QR self check-in
 * and desk numbers, with identity confirmation) and the state of the check-in points. Rendered only for a session that may open the consultation
 * arrivals (M03); nothing is fetched otherwise. A refusal from the service hides the part instead of showing an error.
 */
export function ReceptionDesk({lang,arrivals}:{lang:Lang;arrivals:boolean}){
 const t=TEXT[lang];
 return <>
  <section aria-label={t.emergency} data-reception-emergency><CriticalAlerts label={t.emergency}><CriticalAlert id="reception-emergency" title={t.emergency}/></CriticalAlerts></section>
  {arrivals&&<div className={styles.deskRow}>
   <div className={styles.deskMain} data-reception-arrivals><Panel title={t.arrivals} description={t.arrivalsNote} span={12}><ArrivalDesk lang={lang} titled={false} hideWhenDenied/></Panel></div>
   <div className={styles.deskSide}><CheckInPoints lang={lang}/></div>
  </div>}
 </>;
}

function CheckInPoints({lang}:{lang:Lang}){
 const t=TEXT[lang];
 const [state,setState]=useState<{kind:"loading"|"denied"|"failed"}|{kind:"ready";points:Point[]}>({kind:"loading"});
 const load=useCallback(async()=>{
  const r=await request(POINTS_BASE+"/points");
  const read=r.ok?readPoints(r.data):null;
  setState(read?{kind:"ready",points:read.points}:!r.ok&&(r.status===401||r.status===403||r.status===404)?{kind:"denied"}:{kind:"failed"});
 },[]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(()=>void load(),state.kind!=="denied",60000);
 if(state.kind==="denied")return null;
 return <Panel title={t.points} description={t.pointsNote} icon={QrCode} span={12}>
  <div data-reception-points={state.kind}>
   {state.kind==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
   {state.kind==="failed"&&<StateMessage kind="unavailable" message={t.failed} onRetry={()=>void load()} retryLabel={t.retry} lang={lang}/>}
   {state.kind==="ready"&&(state.points.length===0?<StateMessage kind="empty" message={t.none}/>
    :<ul className={styles.pointList}>{state.points.map(p=><PointRow key={p.pointId} point={p} lang={lang}/>)}</ul>)}
  </div>
 </Panel>;
}

function PointRow({point:p,lang}:{point:Point;lang:Lang}){
 const t=TEXT[lang];
 const door=usePointDoor(p.pointId,p.revision);
 return <li className={styles.pointRow}>
  <QrCode aria-hidden="true"/>
  <span className={styles.pointName}><strong>{lang==="fr"?p.nameFr:p.nameEn}</strong>
   <span className={styles.quiet}>{[p.department,door?t.door+" "+door:door===null?t.noDoor:""].filter(Boolean).join(" · ")}</span></span>
  <Badge tone={p.active?"good":"warning"}>{p.active?t.open:t.closed}</Badge>
 </li>;
}
