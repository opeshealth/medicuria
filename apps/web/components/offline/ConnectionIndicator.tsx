"use client";
import {useCallback,useEffect,useState} from "react";
import {RefreshCw} from "lucide-react";
import {Badge,styles,useOf} from "./ui";
import {call} from "../../lib/offline/client";

type Link="checking"|"online"|"offline"|"unreachable";
/** Online/offline indicator: browser state plus a real probe of the M38 service (GET status through the allow-listed proxy). */
export default function ConnectionIndicator(){
 const {t}=useOf();
 const [link,setLink]=useState<Link>("checking");
 const probe=useCallback(async()=>{
  if(typeof navigator!=="undefined"&&navigator.onLine===false){setLink("offline");return;}
  const r=await call("GET","status");
  setLink(r.ok||r.kind==="forbidden"||r.kind==="unauthorized"?"online":r.kind==="offline"?"offline":"unreachable");
 },[]);
 useEffect(()=>{
  void probe();
  const up=()=>{void probe();},down=()=>setLink("offline");
  window.addEventListener("online",up);window.addEventListener("offline",down);
  return()=>{window.removeEventListener("online",up);window.removeEventListener("offline",down);};
 },[probe]);
 const label=link==="online"?t("ind.online"):link==="offline"?t("ind.offline"):link==="unreachable"?t("ind.unreachable"):t("state.loading");
 return <div className={styles.actions} role="status" aria-live="polite" aria-label={t("ind.label")}>
  <Badge tone={link==="online"?"ok":link==="checking"?"neutral":"warn"}>{label}</Badge>
  <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>void probe()}><RefreshCw className="icon-md" aria-hidden="true"/>{t("ind.check")}</button>
 </div>;
}
