"use client";
/** Saved staff-file entries (V510 staff records): notes and attachment references of a record, and family, education,
 *  previous jobs and courses of a person. Shown in the drawn card where "Not connected" stood; the card itself is unchanged. */
import {useEffect,useState} from "react";
import {loadStaffEntries,type StaffEntry} from "../../../lib/hr/people/source";
import {DwTable} from "../dw/Dw";
import {usePeople} from "./Frame";

export function Entries({kinds,staffId,on,labels,tick=0}:{kinds:string[];staffId?:string;on?:string;labels:Record<string,string>;tick?:number}){
 const {t}=usePeople();
 const [st,setSt]=useState<{phase:"loading"|"ready"|"refused"|"failed";rows:StaffEntry[]}>({phase:"loading",rows:[]});
 const key=kinds.join(",");
 useEffect(()=>{
  const c=new AbortController();
  void loadStaffEntries(key.split(","),{staffId,on},c.signal).then(r=>{if(c.signal.aborted)return;setSt(r.ok?{phase:"ready",rows:r.data}:{phase:r.kind==="forbidden"?"refused":"failed",rows:[]});});
  return ()=>c.abort();
 },[key,staffId,on,tick]);
 if(st.phase==="loading")return <p className="fnote" role="status">{t("Loading…","Chargement…")}</p>;
 /* Refused on purpose is said in words, never as a service that failed. */
 if(st.phase==="refused")return <p className="fnote">{t("Your job does not show this list.","Votre poste n’affiche pas cette liste.")}</p>;
 if(st.phase==="failed")return <p className="fnote" role="alert">{t("The HR service did not answer.","Le service RH n’a pas répondu.")}</p>;
 if(!st.rows.length)return <p className="fnote">{t("Nothing here.","Rien ici.")}</p>;
 return <DwTable cols={[t("Date","Date"),t("What","Objet"),t("Details","Détails")]} keys={st.rows.map(r=>r.id)} label={t("Entries","Entrées")}
  rows={st.rows.map(r=>[r.at.slice(0,10),labels[r.kind]??r.kind,Object.entries(r.fields).filter(([k])=>k!=="on").map(([,v])=>v).join(" · ")])}/>;
}
