"use client";
import {useCallback,useEffect,useState} from "react";
import {call} from "./client";
import {currencyDisplayName} from "./format";
import {useMayRead} from "../app-shell/viewer-access";

/**
 * The hospital's display name for a currency (M19 setting "currency_display_names") for screens outside billing, such as the bed board.
 * The settings are read once; if the job may not read them, or the read fails, the ISO code is shown. No currency name is written in the code.
 */
export function useCurrencyName(lang:"en"|"fr",enabled=true):(code:string)=>string{
 const [settings,setSettings]=useState<unknown>(null);
 const may=useMayRead("billing");
 useEffect(()=>{
  if(!enabled||!may)return;
  const ctl=new AbortController();
  void call<unknown>("GET","settings",{signal:ctl.signal}).then(r=>{if(!ctl.signal.aborted&&r.ok)setSettings(r.data);}).catch(()=>undefined);
  return()=>ctl.abort();
 },[enabled,may]);
 return useCallback((code:string)=>currencyDisplayName(settings,code,lang),[settings,lang]);
}
