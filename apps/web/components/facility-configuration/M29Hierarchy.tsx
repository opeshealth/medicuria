"use client";
/** Entry of the hospital settings page (clinical area, module M29): reads the hierarchy once, handles sign-in and refusal, and opens SettingsArea. */
import {stayOpen} from "../../lib/ui/forget-on-new-person";
import {useCallback,useContext,useEffect,useState} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import type {Hierarchy} from "../../lib/facility-configuration/hierarchy";
import {useFacilityProfile} from "../../lib/facility-profile";
import {M29ScreenFrame,type LoadState} from "./M29ScreenFrame";
import {SettingsArea} from "./SettingsArea";
import {UnderSettings} from "./under-settings";
import {AREA} from "./text";

/** The hospital settings page: every rule the hospital can change, in titled sections that save on their own. */
export function M29Hierarchy(_page:{name:string;nameFr:string}){
 const [locale,setLocale]=useShellLanguage();
 useFacilityProfile();
 const [state,setState]=useState<LoadState>("loading");
 const [tree,setTree]=useState<Hierarchy|null>(null);
 const [refused,setRefused]=useState(false);
 // An administrator still gets the sign-in settings and every other area when only the departments cannot be read.
 const drawn=useContext(UnderSettings)!==null;
 const [reloadKey,setReloadKey]=useState(0);
 const load=useCallback(async()=>{
  try{setTree(await call<Hierarchy>("M29/hierarchy"));setState("authorized");}
  catch(e){const status=e instanceof OperationsError?e.status:0;setRefused(status===403);setState(status===401?stayOpen("authorized","signin"):drawn?"authorized":status===403?"forbidden":"unavailable");}
 },[drawn]);
 useEffect(()=>{void load();},[load]);
 return <M29ScreenFrame screenId="M29-S01" title={AREA[locale].pageTitle} lead={AREA[locale].intro} locale={locale} setLocale={setLocale} state={state}
  onRefresh={()=>{setReloadKey(k=>k+1);void load();}}>
  {(tree||drawn)&&<SettingsArea tree={tree} treeDenied={refused} locale={locale} reloadKey={reloadKey}/>}
 </M29ScreenFrame>;
}
