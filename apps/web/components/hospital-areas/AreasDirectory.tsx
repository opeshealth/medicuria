"use client";
/** /workforce/hospital-areas: the areas of the hospital with links to each (AreaPage.tsx). The list comes from the hospital settings; an area grants no
 * right to its patients. */
import Link from "next/link";
import {MapPin,UserCheck} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {KINDS,areaHref,areaName,isMine,kindLabel,sortAreas,type Area} from "../../lib/hospital-areas/areas.mjs";
import {PrintListLink} from "../print-lists/PrintListLink";
import {useHospitalAreas,useMyPlaces} from "./data";
import {KIND_ICONS,TEXT,type Lang,type Text} from "./text";
import {Dw,DwCard,DwHead,Msg,Tag} from "./drawn";

function AreaTable({title,icon,areas,lang,t,places}:{title:string;icon:typeof MapPin;areas:Area[];lang:Lang;t:Text;places:{pointIds:string[];wardIds:string[]}}){
 return <DwCard title={title} icon={icon}><div className="cx-tb"><table className="list-rows"><caption className="visually-hidden">{title}</caption>
  <thead><tr><th scope="col">{t.title}</th><th scope="col">{lang==="fr"?"Type":"Kind"}</th><th scope="col"><span className="visually-hidden">{t.openArea}</span></th></tr></thead>
  <tbody>{areas.map(a=>{const Icon=KIND_ICONS[a.kind];return <tr key={a.code}>
   <td data-l={t.title}><div><b><Icon aria-hidden="true" width={16} height={16}/> {areaName(a,lang)}</b>{isMine(a,places)&&<> <Tag tone="info">{t.mineHint}</Tag></>}</div></td>
   <td data-l={lang==="fr"?"Type":"Kind"}><div>{kindLabel(a.kind,lang)}</div></td>
   <td><div><Link className="button-secondary b" href={areaHref(a.code)}>{t.openArea}</Link></div></td></tr>;})}</tbody></table></div></DwCard>;
}

/** Every active area of the hospital, grouped by kind; the person's own areas first. */
export function AreasDirectory({reads}:{reads?:{points:boolean;shifts:boolean}}={}){
 const [lang]=useShellLanguage();
 const l:Lang=lang==="fr"?"fr":"en",t=TEXT[l];
 const {state,reload}=useHospitalAreas();
 const places=useMyPlaces(reads);
 const areas=state.phase==="ready"?sortAreas(state.areas,l):[];
 const mine=areas.filter(a=>isMine(a,places));
 return <Dw>
  <DwHead icon={MapPin} title={t.title} sub={t.lead} acts={areas.length>0&&<PrintListLink list="hospital-areas" className="button-secondary b"/>}/>
  {state.phase==="loading"&&<Msg kind="loading" message={t.loading}/>}
  {state.phase==="failed"&&<Msg kind="unavailable" message={t.failed} onRetry={reload} retryLabel={t.retry}/>}
  {state.phase==="ready"&&areas.length===0&&<Msg kind="empty" message={t.notConfigured}/>}
  {mine.length>0&&<AreaTable title={t.mine} icon={UserCheck} areas={mine} lang={l} t={t} places={places}/>}
  {KINDS.map(k=>{
   const list=areas.filter(a=>a.kind===k.kind);
   if(!list.length)return null;
   return <AreaTable key={k.kind} title={l==="fr"?k.fr:k.en} icon={KIND_ICONS[k.kind]} areas={list} lang={l} t={t} places={places}/>;
  })}
 </Dw>;
}
