"use client";
import {useEffect,useState} from "react";
import {TriangleAlert} from "lucide-react";
/**
 * Says plainly on the vital signs pages that the hospital has no critical limit in force, because a saved dangerous reading then raises no alert
 * by itself. Read from the alert list (criticalLimitsSet), which never shows the limits. A viewer without the alert right gets nothing.
 */
export const LIMIT_WORDS={
 en:{none:"No critical limits are set. A dangerous reading does not alert the doctor by itself: tell the doctor.",unread:"It could not be checked whether critical limits are set. Tell the doctor about any dangerous reading."},
 fr:{none:"Aucune limite critique n’est définie. Une mesure dangereuse n’alerte pas le médecin d’elle-même : prévenez le médecin.",unread:"Impossible de vérifier si des limites critiques sont définies. Prévenez le médecin de toute mesure dangereuse."},
} as const;
/** Warns that no critical limits are in force, or that this could not be checked. A viewer without the right to the alerts sees nothing. */
export function NoCriticalLimits({lang}:{lang:"en"|"fr"}){
 const [say,setSay]=useState<""|"none"|"unread">("");
 useEffect(()=>{
  const c=new AbortController();
  void (async()=>{
   try{
    const r=await fetch("/api/clinical/observation-governance/alerts?limit=1",{credentials:"same-origin",cache:"no-store",redirect:"error",signal:c.signal,headers:{Accept:"application/json"}});
    if([401,403,404].includes(r.status))return;
    if(r.status!==200){if(!c.signal.aborted)setSay("unread");return;}
    const set=(await r.json() as {criticalLimitsSet?:unknown}).criticalLimitsSet;
    if(!c.signal.aborted&&set!==true)setSay(set===false?"none":"unread");
   }catch{if(!c.signal.aborted)setSay("unread");}
  })();
  return()=>c.abort();
 },[]);
 return say?<p role="note" data-critical-limits={say}><TriangleAlert aria-hidden="true" size={16}/> {LIMIT_WORDS[lang][say]}</p>:null;
}
