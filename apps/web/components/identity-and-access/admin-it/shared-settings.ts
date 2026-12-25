/** The two rows of the drawn Settings page that belong to another page: the time zone (appointments) and the default language (hospital profile). Shown here, changed there. */
import {useEffect,useState} from "react";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {detailedPath} from "../../../lib/app-shell/detailed-view.mjs";
import {SHARED_ROWS} from "./shared-rows";

/** "refused": this job may not read it. Undefined: not read yet, or the service did not answer. */
export type SharedValue={value?:string;refused?:boolean;href:string};
/** The value in force of each shared row, from the page that owns it: staff sign-in's own copies are never shown as the hospital's answer. */
export function useSharedSettings():Record<string,SharedValue>{
 const profile=useFacilityProfile();
 const [zone,setZone]=useState<{value?:string;refused?:boolean}>({});
 useEffect(()=>{
  let live=true;
  void (async()=>{
   try{
    const res=await fetch("/api/scheduling/proxy/facility/settings",{credentials:"same-origin",cache:"no-store",headers:{"Accept":"application/json"}});
    const body=res.ok?await res.json() as {timeZone?:unknown}:null;
    if(live)setZone({value:typeof body?.timeZone==="string"?body.timeZone:undefined,refused:res.status===403});
   }catch{/* Not reached: the row shows "—" and the link to the page that owns the value. */}
  })();
  return ()=>{live=false;};
 },[]);
 // The hospital's zone comes with its profile, which every signed-in job may read: a job without the appointments settings (the IT administrator) sees it too.
 const known=zone.value??profile.timeZone??undefined;
 return {tz:{value:known,refused:!known&&zone.refused,href:detailedPath(SHARED_ROWS.tz.screen)},
  lang:{value:profile.configured?profile.values.defaultLanguage:undefined,href:screenPath(SHARED_ROWS.lang.screen)}};
}
