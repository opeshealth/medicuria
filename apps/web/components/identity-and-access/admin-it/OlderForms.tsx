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
/** Asks a working page to open one record itself (detail: its id), when the record may stand on a tab that is not shown; it answers with preventDefault. */
export const OPEN_RECORD="older-forms:open-record";
const OlderCtx=createContext<Older|null>(null);
const SECTION="older-forms";
/** Brings the form a drawn button promised onto the screen and puts the cursor in it. The forms read their lists first, so the form is waited for, at
 *  most eight seconds; a page without a form shows the top of its section. A step on a record is not taken in the first form (that one makes a new
 *  record) but from the page's list, so the list is shown to choose the record. A page with several forms marks the one of a step (data-older-form). */
const MAKES=new Set(["create","new"]);
/** A step on a record first looks for that very record (data-record-id on its button); for four seconds, because the list is being read. */
function toRecord(page:HTMLElement|null,key:string):boolean{
 if(!page)return false;
 if(!window.dispatchEvent(new CustomEvent(OPEN_RECORD,{detail:key,cancelable:true})))return true;
 const button=Array.from(page.querySelectorAll<HTMLElement>("[data-record-id]")).find(x=>x.dataset.recordId===key);
 if(!button)return false;
 button.scrollIntoView({block:"nearest"});button.focus({preventScroll:true});button.click();
 window.setTimeout(()=>page.querySelector("[data-record-panel]")?.scrollIntoView({block:"start"}),300);
 return true;
}
function toForm(step:string,key?:string,tries=40){
 const page=document.getElementById(SECTION);
 if(key&&tries>20){
  if(!toRecord(page,key))window.setTimeout(()=>toForm(step,key,tries-1),200);
  return;
 }
 // A new job is made with a button inside the page, which only a person who keeps the jobs has.
 if(step==="role"){
  const button=page?.querySelector<HTMLElement>('[data-older-form="role"] button');
  if(button){button.scrollIntoView({block:"nearest"});button.click();}
  else if(tries>0)window.setTimeout(()=>toForm(step,key,tries-1),200);
  else page?.scrollIntoView({block:"start"});
  return;
 }
 if(!MAKES.has(step)){
  const list=page?.querySelector<HTMLElement>("table,ul");
  if(!list&&tries>0){window.setTimeout(()=>toForm(step,key,tries-1),200);return;}
  (list?.closest<HTMLElement>("section")??page)?.scrollIntoView({block:"start"});
  (list?.querySelector<HTMLElement>("button,a[href]")??page)?.focus({preventScroll:true});
  return;
 }
 const own=page?.querySelector<HTMLElement>('[data-older-form="'+step+'"]'),box=own??page,field="input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea:not([disabled])";
 // Some working pages are written without a form element: after two seconds the part around the first field is the form.
 // A create form that opens in front of its list (owner, 28 December 2026: page actions stand in the page head) is closed until its button is
 // pressed: that button is pressed here, and the form takes the cursor itself. A form that stands on the page is still gone to as before.
 const first=box?.querySelector<HTMLElement>("form"),onPage=(f:HTMLElement)=>!f.closest("dialog:not([open])");
 const visible=first&&onPage(first)?first:Array.from(box?.querySelectorAll<HTMLElement>("form")??[]).find(onPage);
 const opener=box?.querySelector<HTMLElement>("[data-open-create]")??(visible?null:box?.querySelector<HTMLElement>('button.button-primary[aria-haspopup="dialog"]'));
 if(opener){opener.scrollIntoView({block:"nearest"});opener.click();return;}
 const form=visible??(tries<30?box?.querySelector<HTMLElement>(field)?.closest<HTMLElement>("section")??(own?.firstElementChild as HTMLElement|null|undefined):null);
 if(!form&&tries>0){window.setTimeout(()=>toForm(step,key,tries-1),200);return;}
 const target=form??page;
 target?.scrollIntoView({block:"start"});
 (form?.querySelector<HTMLElement>(field)??page)?.focus({preventScroll:true});
}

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

/** Opens the working forms from a drawn button, at the record it stands on when `key` is given; null on a page without them. */
export function useOpenOlderForms():((step:string,key?:string)=>void)|null{
 const older=useContext(OlderCtx);
 return older?(step,key)=>{
  if(!older.open)older.toggle();
  window.setTimeout(()=>toForm(step,key),100);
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
