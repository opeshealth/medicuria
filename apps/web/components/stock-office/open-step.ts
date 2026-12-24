"use client";
/**
 * One press, one form (owner request 24 December 2026). A worded button of a list or of a home page leads to another page; the page it opens must
 * then show the form of that record at once, not a list where the same button has to be pressed again.
 *
 * The link says what to open: "do" is the step, "on" is the record. The page reads both once, takes them out of the address, and opens the form.
 * So a refresh, Back or a copied address shows the page alone and never opens a form by itself. It grants nothing: the form sends its command
 * to the same service, which checks the person and the state of the record.
 */
import {useEffect,useRef,useState} from "react";
import {fullAddress} from "../../lib/patient-context/plain-address";

export type OpenStep={step:string;on:string};
/** The address of a page with the step it must open, and the record when the page is a list. */
export function stepHref(href:string,step:string,on=""):string{
 const at=href.indexOf("#"),base=at<0?href:href.slice(0,at),part=at<0?"":href.slice(at);
 return base+(base.includes("?")?"&":"?")+"do="+encodeURIComponent(step)+(on?"&on="+encodeURIComponent(on):"")+part;
}
/** The step asked for by an address, and the same address without it. Only plain step names are taken. */
export function readStep(address:string):{asked:OpenStep|null;rest:string}{
 const u=new URL(address),step=u.searchParams.get("do")??"",on=u.searchParams.get("on")??"";
 u.searchParams.delete("do");u.searchParams.delete("on");
 return {asked:/^[a-z]{1,20}$/.test(step)&&on.length<=200?{step,on}:null,rest:u.toString()};
}
/** The step this page was opened for, or null. Read once, after the page is on screen; the address is cleaned at the same moment. */
export function useOpenStep():OpenStep|null{
 const [asked,setAsked]=useState<OpenStep|null>(null);
 useEffect(()=>{
  const now=fullAddress().href;
  if(!/[?&]do=/.test(now))return;
  const read=readStep(now);
  window.history.replaceState(window.history.state,"",read.rest);
  if(read.asked)setAsked(read.asked);
 },[]);
 return asked;
}
/** Runs `open` once, as soon as the step was asked for and the page has what the form needs (`ready`). */
export function useOpenOnce(asked:OpenStep|null,ready:boolean,open:(asked:OpenStep)=>void):void{
 const used=useRef<OpenStep|null>(null);const act=useRef(open);act.current=open;
 useEffect(()=>{if(asked&&ready&&used.current!==asked){used.current=asked;act.current(asked);}},[asked,ready]);
}
/** Brings a form that opened inside the page into view and puts the cursor in its first field. */
export function showForm(box:Element|null|undefined):void{
 if(!box)return;
 const first=box.querySelector<HTMLElement>("input:not([disabled]),select:not([disabled]),textarea:not([disabled]),button:not([disabled])");
 box.scrollIntoView?.({block:"nearest"});
 first?.focus();
}
