"use client";
/** The smallest group a report may show: the panel of the statistics page, without its page frame. */
import {useCallback,useEffect,useMemo,useState} from "react";
import {translate} from "../../../../lib/analytics/i18n";
import {AnContext,useAn} from "../../../analytics/ui";
import SuppressionPolicies from "../../../analytics/SuppressionPolicies";
import {staffName,useStaffNames} from "../../../notes/use-staff-names";
import type {FormProps} from "./governed";

type Ctx=ReturnType<typeof useAn>;
/** Gives the panel what the page frame gives it: the language, the names of people and whether the computer is online. */
export function SuppressionLimits({locale,onSaved}:FormProps){
 const staff=useStaffNames(),[online,setOnline]=useState(true);
 useEffect(()=>{
  const now=()=>setOnline(navigator.onLine);now();
  window.addEventListener("online",now);window.addEventListener("offline",now);
  return()=>{window.removeEventListener("online",now);window.removeEventListener("offline",now);};
 },[]);
 const t=useCallback<Ctx["t"]>((k,v)=>translate(locale,k,v),[locale]);
 const who=useCallback<Ctx["who"]>(id=>id?staffName(staff,id,locale):"—",[staff,locale]);
 const value=useMemo<Ctx>(()=>({lang:locale,t,online,who}),[locale,t,online,who]);
 return <AnContext.Provider value={value}><SuppressionPolicies onSaved={onSaved}/></AnContext.Provider>;
}
