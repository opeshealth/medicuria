"use client";
import {useEffect,useRef,useState} from "react";
/** The longest a card below the screen waits before it is read anyway (for printing and screen readers). */
const BELOW_WAIT_MS=4000;
/** True once the card is about to be scrolled into view, or after a short wait: a card nobody sees yet does not compete with the queue and the alerts. */
export function useNearScreen<E extends HTMLElement=HTMLElement>(){
 const ref=useRef<E>(null),[near,setNear]=useState(false);
 useEffect(()=>{
  const el=ref.current;
  if(!el||typeof IntersectionObserver==="undefined"){setNear(true);return;}
  const show=()=>{setNear(true);stop();};
  const seen=new IntersectionObserver(all=>{if(all.some(x=>x.isIntersecting))show();},{rootMargin:"200px"});
  const timer=setTimeout(show,BELOW_WAIT_MS);
  const stop=()=>{seen.disconnect();clearTimeout(timer);window.removeEventListener("beforeprint",show);};
  seen.observe(el);window.addEventListener("beforeprint",show);
  return stop;
 },[]);
 return {ref,near};
}
