"use client";
/** What the signed-in person may do, for the buttons and counts of the administration pages: the rights the server read for this page, and the steps the identity database allows. Hints only; every service checks again. */
import {useCallback,useContext,useEffect,useState} from "react";
import {ViewerAccess} from "../../../lib/app-shell/viewer-access";
import {mayWork} from "../../../lib/app-shell/work-rights.mjs";
import {SCREENS,call as access} from "../../../lib/identity-and-access/client";

/** "register.step" (work-rights.mjs): false only when the service said the right is missing. */
export function useMayWork():(step:string)=>boolean{
 const statuses=useContext(ViewerAccess);
 return useCallback((step:string)=>mayWork(statuses,step),[statuses]);
}
/** The steps of this person; none when the service refuses the question (an answer, not a failure); null when it did not answer. */
export async function readAuthorities():Promise<string[]|null>{
 const r=await access<{screens?:unknown}>("GET","my-authorities",{base:SCREENS});
 if(!r.ok&&r.status===403)return [];
 return r.ok&&Array.isArray(r.data.screens)?r.data.screens.filter((x):x is string=>typeof x==="string"):null;
}
/** The steps this person may take with access rights (REQUEST, APPROVE, REVOKE): undefined until known or not asked, null when the service does not say. */
export function useGrantSteps(ask=true):string[]|null|undefined{
 const [held,setHeld]=useState<string[]|null|undefined>(undefined);
 useEffect(()=>{if(!ask)return;let live=true;void access<{grants?:unknown}>("GET","my-authorities",{base:SCREENS}).then(r=>{
  if(live)setHeld(r.ok&&Array.isArray(r.data.grants)?r.data.grants.filter((x):x is string=>typeof x==="string"):null);});return ()=>{live=false;};},[ask]);
 return held;
}
/** The steps written in the identity database for this person (ONBOARD, PRIV_APPROVE ...); null until they are known. */
export function useAuthorities():string[]|null{
 const [held,setHeld]=useState<string[]|null>(null);
 useEffect(()=>{let live=true;void readAuthorities().then(x=>{if(live)setHeld(x);});return ()=>{live=false;};},[]);
 return held;
}
