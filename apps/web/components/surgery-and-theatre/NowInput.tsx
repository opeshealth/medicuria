"use client";
import {useEffect,useRef,useState} from "react";
import {FacilityDateTimeInput,facilityNowInput} from "../dashboards/kit";

/**
 * Date and time of something done now, in the hospital's time; whoever records something done earlier changes it.
 * It follows the clock while the form is open: the page of an operation stays open for hours, and the minute it was opened is not the end of the operation.
 * It stops at the first change by the person, and once a complete form is sent: a retry after a lost answer must send the same time, or it would be saved twice.
 */
export function NowInput({name,label,lang}:{name:string;label:string;lang:"en"|"fr"}){
 const [at,setAt]=useState(()=>facilityNowInput());
 const own=useRef(false),box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const follow=setInterval(()=>{if(!own.current)setAt(facilityNowInput());},10_000);
  const form=box.current?.closest("form");
  const sent=()=>{if(form?.checkValidity())own.current=true;};
  form?.addEventListener("submit",sent);
  return()=>{clearInterval(follow);form?.removeEventListener("submit",sent);};
 },[]);
 return <div ref={box} style={{display:"contents"}}><FacilityDateTimeInput name={name} label={label} lang={lang} required value={at} onChange={v=>{own.current=true;setAt(v);}}/></div>;
}
