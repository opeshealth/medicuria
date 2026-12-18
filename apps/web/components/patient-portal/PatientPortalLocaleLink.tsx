"use client";
import Link from "next/link";
import {Languages} from "lucide-react";
import {usePortalLocale} from "./use-portal-locale";
import {useEffect,useState} from "react";
import type {Screen} from "./portal-text";
type Locale="en"|"fr";
/** The other language, on the address the person is looking at (the screen is part of the address, so it is kept). */
export function PatientPortalLocaleLink({locale,initial}:{locale:Locale;initial?:Screen}){
 const currentLocale=usePortalLocale(locale);
 const [path,setPath]=useState("/portal/patient");
 const next=currentLocale==="fr"?"en":"fr";
 useEffect(()=>{
  const sync=()=>{
   const u=new URL(window.location.href);
   u.searchParams.set("lang",next);
   setPath(u.pathname+u.search);
  };
  sync();
  window.addEventListener("popstate",sync);
  window.addEventListener("medicuria:navigation-change",sync);
  return()=>{
   window.removeEventListener("popstate",sync);
   window.removeEventListener("medicuria:navigation-change",sync);
  };
 },[initial,next]);
 return <Link href={path} hrefLang={next}>
  <Languages className="icon-md" aria-hidden="true"/>
  {next==="fr"?"Français":"English"}
 </Link>;
}
