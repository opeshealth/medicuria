"use client";
/**
 * The working forms the drawn administration pages do not carry. The drawing shows one page, so these forms stay closed behind a button in
 * the drawn page's head and open below it. Whether they are open is kept in the address (?forms=open): a reload, a link and the back button
 * all show the same page. Nothing is removed: every form keeps all it could do.
 */
import {createContext,useCallback,useContext,useEffect,useRef,type ReactNode} from "react";
import {useSearchParams} from "next/navigation";
import {fullAddress} from "../../../lib/patient-context/plain-address.ts";
import {Btn} from "./ui";
import css from "./admin-it.module.css";
import {UnderDrawnHeading} from "../Drawn15";

type Older={open:boolean;toggle:()=>void};
const OlderCtx=createContext<Older|null>(null);
const SECTION="older-forms";

/** Around a drawn page that has older forms. */
export function OlderFormsProvider({children}:{children:ReactNode}){
 const open=useSearchParams().get("forms")==="open";
 const toggle=useCallback(()=>{
  const u=new URL(fullAddress().href);
  if(open)u.searchParams.delete("forms");else u.searchParams.set("forms","open");
  window.history.pushState(null,"",u.pathname+u.search);
 },[open]);
 return <OlderCtx.Provider value={{open,toggle}}>{children}</OlderCtx.Provider>;
}

/** Opens the working forms from a drawn button; null on a page without them. */
export function useOpenOlderForms():(()=>void)|null{
 const older=useContext(OlderCtx);
 return older?()=>{
  if(!older.open){older.toggle();return;}
  const box=document.getElementById(SECTION);box?.focus({preventScroll:true});box?.scrollIntoView({block:"start"});
 }:null;
}

/** The button in the page head; nothing on a page without older forms. */
export function OlderFormsButton({lang}:{lang:"en"|"fr"}){
 const older=useContext(OlderCtx);
 if(!older)return null;
 return <Btn icon={older.open?"x":"file-text"} expanded={older.open} controls={older.open?SECTION:undefined} onClick={older.toggle}
  label={older.open?(lang==="fr"?"Fermer les autres formulaires":"Close the other forms"):(lang==="fr"?"Autres formulaires":"Other forms")}/>;
}

/** The forms themselves: they are not built, and read nothing, until they are opened. */
export function OlderForms({lang,label,children}:{lang:"en"|"fr";label?:string;children:ReactNode}){
 const older=useContext(OlderCtx);
 const box=useRef<HTMLElement>(null),before=useRef(older?.open??false);
 const open=older?.open??false;
 useEffect(()=>{if(open&&!before.current){box.current?.focus({preventScroll:true});box.current?.scrollIntoView({block:"start"});}before.current=open;},[open]);
 if(!open)return null;
 const title=lang==="fr"?"Autres formulaires":"Other forms";
 return <section ref={box} id={SECTION} tabIndex={-1} className={css.classic} aria-label={label??title}>
  <div className={css.classicBand}><b>{title}</b></div>
  <UnderDrawnHeading>{children}</UnderDrawnHeading></section>;
}
