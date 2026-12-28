"use client";
import {useEffect,useId,useMemo,useState} from "react";
import type {LucideIcon} from "lucide-react";
import styles from "./action-button.module.css";

export type CapabilityService="nutrition"|"hr"|"operations";
type Lang="en"|"fr";

/**
 * What the signed-in person may do on a screen, asked once for the permission names the screen's buttons need.
 * `can(p)` is true or false when the answer is known, and null while loading or when it could not be decided: then the button
 * stays enabled and the service decides, exactly as before. Presentation only — the service checks every command.
 */
export type Capabilities={phase:"loading"|"known"|"unknown";can:(permission:string|null|undefined)=>boolean|null};

/** Software timing: how long an answer is shared. The time runs on the page's own clock, which a corrected computer clock does not move. */
const KEPT_MS=60_000;
const cache=new Map<string,{at:number;answer:Promise<string[]|null>}>();
/** Asks a service which of these rights the person has. The answer is shared by all buttons for a minute. */
function ask(service:CapabilityService,names:string[]):Promise<string[]|null>{
 const key=service+"|"+names.join(",");
 const kept=cache.get(key);
 // A sign-in can change: the answer is reused for one minute only. No timer is left running for it.
 if(kept&&performance.now()-kept.at<KEPT_MS)return kept.answer;
 const answer=fetch(`/api/${service}/capabilities?p=${encodeURIComponent(names.join(","))}`,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
  .then(async r=>{const v=await r.json().catch(()=>null) as {granted?:unknown}|null;return r.ok&&v&&Array.isArray(v.granted)?v.granted.filter((x):x is string=>typeof x==="string"):null;})
  .catch(()=>null);
 cache.set(key,{at:performance.now(),answer});
 return answer;
}

/** The rights a page needs for its buttons. They only decide what is shown; the service checks again at every action. */
export function useCapabilities(service:CapabilityService,permissions:readonly (string|null|undefined)[]):Capabilities{
 const names=useMemo(()=>[...new Set(permissions.filter((p):p is string=>!!p))].sort(),[permissions.join(",")]);// eslint-disable-line react-hooks/exhaustive-deps
 const [granted,setGranted]=useState<{key:string;value:string[]|null}|null>(null);
 const key=names.join(",");
 useEffect(()=>{
  if(names.length===0)return;
  let live=true;
  void ask(service,names).then(value=>{if(live)setGranted({key,value});});
  return()=>{live=false;};
 },[service,key]);// eslint-disable-line react-hooks/exhaustive-deps
 const current=granted&&granted.key===key?granted.value:undefined;
 const phase=names.length===0?"unknown":current===undefined?"loading":current===null?"unknown":"known";
 return {phase,can:p=>!p||phase!=="known"?null:current!.includes(p)};
}

const NOT_ALLOWED:Record<Lang,string>={en:"Your role does not include this action.",fr:"Votre rôle ne comprend pas cette action."};
/** The visible sentence under a button the person's role cannot use. */
export function notAllowedReason(lang:Lang){return NOT_ALLOWED[lang];}
/** The reason a permission-gated action is disabled, or null when it may be tried. */
export function permissionReason(caps:Capabilities,permission:string|null|undefined,lang:Lang):string|null{
 return caps.can(permission)===false?NOT_ALLOWED[lang]:null;
}

/**
 * A button that is wired to an action, or disabled with the reason written under it — never enabled only to be refused after
 * the click. `allowed===false` (the role lacks the permission) takes the role sentence; `reason` covers every other cause
 * (state, missing input, offline). One icon on the left; design-system button classes only.
 */
export function ActionButton({label,icon:Icon,onClick,lang,allowed,reason,tone="secondary",busy,disabled,type="button",className}:{
 label:string;icon:LucideIcon;onClick?:()=>void;lang:Lang;allowed?:boolean|null;reason?:string|null;
 tone?:"primary"|"secondary"|"danger"|"quiet";busy?:boolean;
 /** Disabled for a cause already shown next to the form (incomplete input); prefer `reason` when there is a sentence to show. */
 disabled?:boolean;type?:"button"|"submit";className?:string;
}){
 const id=useId();
 const why=allowed===false?NOT_ALLOWED[lang]:reason||null;
 return <span className={className?styles.action+" "+className:styles.action}>
  <button type={type} className={`button-${tone}`} disabled={!!why||busy||disabled} aria-busy={busy||undefined} aria-describedby={why?id:undefined} onClick={onClick}>
   <Icon aria-hidden="true"/>{label}
  </button>
  {why&&<span id={id} className={styles.note}>{why}</span>}
 </span>;
}
