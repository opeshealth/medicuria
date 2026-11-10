"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
type Locale="en"|"fr";
type Screen="S01"|"S02"|"S03"|"S04"|"S05"|"S06"|"S08"|"S09";
const SCREENS=new Set(["S01","S02","S03","S04","S05","S06","S08","S09"]);
export function PatientPortalLocaleLink({locale,initial}:{locale:Locale;initial?:Screen}){
 const next=locale==="fr"?"en":"fr";
 const [screen,setScreen]=useState<Screen>(initial||"S01");
 useEffect(()=>{
  const sync=()=>{
   const raw=new URLSearchParams(window.location.search).get("screen");
   const code=raw?.startsWith("M18-")?raw.slice(4):"S01";
   setScreen(SCREENS.has(code)?code as Screen:"S01");
  };
  sync();
  window.addEventListener("popstate",sync);
  window.addEventListener("synqoria:navigation-change",sync);
  return()=>{
   window.removeEventListener("popstate",sync);
   window.removeEventListener("synqoria:navigation-change",sync);
  };
 },[]);
 return <Link href={"/portal/patient?screen=M18-"+screen+"&lang="+next} hrefLang={next}>
  {next==="fr"?"Français":"English"}
 </Link>;
}
