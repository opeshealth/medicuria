"use client";
import {useEffect,useState} from "react";
import {DisplayLanguageProvider} from "../components/app-shell/DisplayLanguageProvider";
import {PageProblem} from "../components/app-shell/PageProblem";
import {browserLanguage,displayLanguage,LANGUAGE_PREFERENCE,type DisplayLanguage} from "../lib/app-shell/display-language";
import "./globals.css";

/** The saved display language, else the browser's (audit I18N-09). Read after mounting so the server and browser first render agree. */
function savedLanguage():DisplayLanguage{
 const cookie=document.cookie.split(";").map(x=>x.trim()).find(x=>x.startsWith(LANGUAGE_PREFERENCE+"="));
 return displayLanguage(cookie?decodeURIComponent(cookie.slice(LANGUAGE_PREFERENCE.length+1)):null)??browserLanguage(navigator.language);
}

/** Replaces the root layout when the layout itself fails, so it renders its own document. */
export default function GlobalErrorPage({error,reset}:{error:Error;reset:()=>void}){
 const [language,setLanguage]=useState<DisplayLanguage>("en");
 useEffect(()=>{setLanguage(savedLanguage());},[]);
 return <html lang={language}><body><DisplayLanguageProvider language={language}><main className="entry"><PageProblem kind="error" error={error} reset={reset}/></main></DisplayLanguageProvider></body></html>;
}
