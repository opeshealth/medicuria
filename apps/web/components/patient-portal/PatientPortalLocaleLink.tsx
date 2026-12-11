"use client";
import {screenPath,patientTabForHref} from "../../lib/app-shell/workforce-routes.mjs";
import Link from "next/link";
import {Languages} from "lucide-react";
import {usePortalLocale} from "./use-portal-locale";
import {useEffect,useState} from "react";
type Locale="en"|"fr";
type Screen="S01"|"S02"|"S03"|"S04"|"S05"|"S06"|"S08"|"S09";
const SCREENS=new Set(["S01","S02","S03","S04","S05","S06","S08","S09"]);
export function PatientPortalLocaleLink({locale,initial}:{locale:Locale;initial?:Screen}){
 const currentLocale=usePortalLocale(locale);
 const [screen,setScreen]=useState<Screen>(initial||"S01");
 const next=currentLocale==="fr"?"en":"fr";
 useEffect(()=>{
  const sync=()=>{
   const code=patientTabForHref(window.location.pathname+window.location.search+window.location.hash)??(initial||"S01");
   setScreen(SCREENS.has(code)?code as Screen:"S01");
  };
  sync();
  window.addEventListener("popstate",sync);
  window.addEventListener("medicuria:navigation-change",sync);
  return()=>{
   window.removeEventListener("popstate",sync);
   window.removeEventListener("medicuria:navigation-change",sync);
  };
 },[initial]);
 return <Link href={screenPath("M18-"+screen)+"?lang="+next} hrefLang={next}>
  <Languages className="icon-md" aria-hidden="true"/>
  {next==="fr"?"Français":"English"}
 </Link>;
}
