"use client";
/** One area of the drawn menu (9-hr.html, areaPage): "Choose a list." as tiles, plus the screens of that area that already exist in the application. */
import {areaById,EXTRAS,listsOf,pick} from "../../../lib/hr/people/model";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {isConnected,readOfList} from "../../../lib/hr/people/source";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {useMayReadAny} from "../../../lib/app-shell/viewer-access";
import {mayCreate,ownReport} from "./forms";
import {M24} from "../ui";
import {useCallback,useEffect,useState} from "react";
import type {Collection} from "../../../lib/hr/people/catalogue";
import {DwHead} from "../dw/Dw";
import {RotateCcw} from "lucide-react";
import {Btn,Tile} from "./blocks";
import {usePeople} from "./Frame";
import {icon} from "./icons";
import {useRows,useWaiting} from "./lists";

/** creates: the person can still send an entry of this list. onRefused: told when the service refuses the list, so that the area never ends up empty without a word. */
function ListTile({c,waiting,creates,onRefused}:{c:Collection;waiting:number;creates:boolean;onRefused:(key:string)=>void}){
 const {t,lang}=usePeople();
 const connected=isConnected(c.key);
 const rows=useRows(c.key);
 // A list this job may not read was refused on purpose; it is not a service that failed. Its tile stays only where the person can still send an entry.
 const refused=rows.phase==="failed"&&rows.failure?.kind==="forbidden",gone=refused&&!creates;
 useEffect(()=>{if(gone)onRefused(c.key);},[gone,onRefused,c.key]);
 if(gone)return null;
 const failed=refused?t("Open","Ouvrir"):t("Did not answer","Sans réponse");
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
 const mayRead=useMayReadAny();
 const [refused,setRefused]=useState<readonly string[]>([]);
 const onRefused=useCallback((key:string)=>setRefused(old=>old.includes(key)?old:[...old,key]),[]);
 if(!a)return <DwHead title={t("Area not found","Rubrique introuvable")} icon={icon("Folder")}/>;
 const extras=(EXTRAS[a.id]??[]).filter(x=>x.roles.includes(role));
 const creates=(c:Collection)=>ownReport(c.key,role)||c.create.includes(role)&&mayCreate(c,role==="self",caps.can(M24.staffManage));
 // A list the job may neither read nor add to is left out: its page could only refuse.
 const lists=listsOf(a,role).filter(c=>{const need=readOfList(c.key);return !need||mayRead(need)||creates(c);});
 return <>
  <DwHead title={pick(a.title,lang)} sub={t("Choose a list.","Choisissez une liste.")} icon={icon(a.icon)}/>
  <div className="tiles">
   {extras.map(x=><Tile key={x.id} icon={x.icon} title={pick(x.title,lang)} sub={t("Open","Ouvrir")} href={x.href??screenPath(x.screen!)}/>)}
   {lists.map(c=><ListTile key={c.key} c={c} creates={creates(c)} onRefused={onRefused} waiting={w.items.filter(x=>x.c.key===c.key).length}/>)}
  </div>
  {!extras.length&&lists.every(c=>refused.includes(c.key))&&<p className="fnote" role="status">{t("No list of this area is open to your job.","Aucune liste de cette rubrique n’est ouverte à votre poste.")}</p>}
 </>;
}
