"use client";
/** One area of the drawn menu (9-hr.html, areaPage): "Choose a list." as tiles, plus the screens of that area that already exist in the application. */
import {areaById,EXTRAS,listsOf,pick} from "../../../lib/hr/people/model";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {isConnected} from "../../../lib/hr/people/source";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import type {Collection} from "../../../lib/hr/people/catalogue";
import {DwHead} from "../dw/Dw";
import {RotateCcw} from "lucide-react";
import {Btn,Tile} from "./blocks";
import {usePeople} from "./Frame";
import {icon} from "./icons";
import {useRows,useWaiting} from "./lists";

function ListTile({c,waiting}:{c:Collection;waiting:number}){
 const {t,lang}=usePeople();
 const connected=isConnected(c.key);
 const rows=useRows(c.key);
 // A list this job may not read was refused on purpose; it is not a service that failed.
 const failed=rows.failure?.kind==="forbidden"?t("Your job cannot read this list","Votre poste ne peut pas lire cette liste"):t("Did not answer","Sans réponse");
 const sub=!connected?t("Not connected","Non connecté"):rows.phase==="loading"?t("Loading…","Chargement…"):rows.phase==="failed"?failed:
  `${rows.total} ${t("records","fiches")}${waiting?` · ${waiting} ${t("waiting","en attente")}`:""}`;
 const tile=<Tile icon={c.icon} title={pick(c.title,lang)} sub={sub} href={HR_PATH.list(c.key)}/>;
 // A list that failed says so by name; the button reads the same list again (a refusal of rights is not retried).
 return rows.phase==="failed"&&rows.failure?.kind!=="forbidden"?<div>{tile}
  <p className="fnote" role="alert">{pick(c.title,lang)}: {t("the list could not be read.","la liste n’a pas pu être lue.")}</p>
  <Btn label={t("Try again","Réessayer")} icon={RotateCcw} onClick={rows.reload}/></div>:tile;
}

export function AreaPage({areaId}:{areaId:string}){
 const {t,lang,role,caps}=usePeople();
 const a=areaById(areaId);
 const w=useWaiting(role,caps.phase!=="loading");
 if(!a)return <DwHead title={t("Area not found","Rubrique introuvable")} icon={icon("Folder")}/>;
 const extras=(EXTRAS[a.id]??[]).filter(x=>x.roles.includes(role));
 return <>
  <DwHead title={pick(a.title,lang)} sub={t("Choose a list.","Choisissez une liste.")} icon={icon(a.icon)}/>
  <div className="tiles">
   {extras.map(x=><Tile key={x.id} icon={x.icon} title={pick(x.title,lang)} sub={t("Open","Ouvrir")} href={x.href??screenPath(x.screen!)}/>)}
   {listsOf(a,role).map(c=><ListTile key={c.key} c={c} waiting={w.items.filter(x=>x.c.key===c.key).length}/>)}
  </div>
 </>;
}
