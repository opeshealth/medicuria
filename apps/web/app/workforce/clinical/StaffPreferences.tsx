"use client";
import {useCallback,useContext,useEffect,useState} from "react";
import Link from "next/link";
import {defaultPreferences,decodePreferences,encodePreferences,formatTime,PREFERENCE_KEY} from "../../../lib/workforce-preferences.mjs";
import type {UiPreferences} from "../../../lib/workforce-preferences.mjs";
import {InitialShellLanguage,readShellLang,setShellLang,useShellLangSync} from "../../../lib/app-shell/lang-sync";
import "./settings.css";
import {ArrowLeft,RotateCcw,Save} from "lucide-react";
function applyNonclinicalPreferences(p:UiPreferences){
 document.documentElement.lang=p.language;
 document.documentElement.dataset.medicuriaDensity=p.density;
 document.documentElement.dataset.medicuriaContrast=p.contrast;
 document.documentElement.dataset.medicuriaMotion=p.motion;
 document.documentElement.dataset.medicuriaTheme=p.theme;
}
const copy={
 en:{title:"Personal settings & accessibility",intro:"Your saved presentation preferences apply to this browser. No medical data or staff credentials are stored.",language:"Language",time:"Time display",density:"Layout density",contrast:"Contrast",motion:"Animation and motion",theme:"Color theme",themeLight:"Light (Warm Clinical)",themeDark:"Dark (Preview)",comfortable:"Comfortable",compact:"Compact",standard:"Standard",high:"Higher contrast",system:"Follow device preference",reduced:"Reduce motion",save:"Save preferences",reset:"Reset defaults",saved:"Preferences saved in this browser",error:"Browser storage unavailable; changes remain in memory",loaded:"Preferences loaded",sample:"Time display preview",back:"My workday",privacy:"Stored values are limited to language, time format, density, contrast, motion and theme preview. No patient data or passwords are stored here."},
 fr:{title:"Paramètres et accessibilité",intro:"Les préférences de présentation sont conservées dans ce navigateur sans données médicales ou identifiants de connexion.",language:"Langue",time:"Format de l’heure",density:"Densité de l’interface",contrast:"Contraste",motion:"Animation et mouvement",theme:"Thème de couleur",themeLight:"Clair (Clinique chaleureux)",themeDark:"Sombre (Aperçu)",comfortable:"Confortable",compact:"Compact",standard:"Standard",high:"Contraste élevé",system:"Selon l'appareil",reduced:"Réduire les animations",save:"Enregistrer les préférences",reset:"Réinitialiser",saved:"Préférences enregistrées dans le navigateur",error:"Stockage indisponible; changements conservés en mémoire",loaded:"Préférences chargées",sample:"Aperçu de l’heure",back:"Ma journée",privacy:"Seuls langue, format horaire, densité, contraste, mouvements et aperçu de thème sont stockés. Aucune donnée patient ni mot de passe n’est stocké ici."}
};
export default function StaffPreferences(){
 const requestLocale=useContext(InitialShellLanguage);
 const [p,setP]=useState<UiPreferences>(()=>({...defaultPreferences(),language:requestLocale??"en"}));
 const [message,setMessage]=useState(""),[mounted,setMounted]=useState(false);
 useEffect(()=>{
  try{
   const stored=window.localStorage.getItem(PREFERENCE_KEY);
   const value=decodePreferences(stored);
   const shellLanguage=readShellLang();
   const initial={...value,language:shellLanguage??(stored?value.language:requestLocale??value.language)};
   setP(initial);
   applyNonclinicalPreferences(initial);
   if(stored&&!shellLanguage)setShellLang(value.language);
  }
  catch{/* Browser may disallow storage */}finally{setMounted(true);}
  const onStorage=(e:StorageEvent)=>{
   if(e.key===PREFERENCE_KEY){
    const next=decodePreferences(e.newValue);
    setP(next);
    applyNonclinicalPreferences(next);
   }else if(e.key==="synq_lang"&&(e.newValue==="en"||e.newValue==="fr")){
    const language=e.newValue;
    document.documentElement.lang=language;
    setP(previous=>({...previous,language}));
   }
  };
  window.addEventListener("storage",onStorage);return()=>window.removeEventListener("storage",onStorage);
 },[requestLocale]);
 const applyShellLanguage=useCallback((language:UiPreferences["language"])=>{
  setP(previous=>previous.language===language?previous:{...previous,language});
 },[]);
 useShellLangSync(applyShellLanguage);
 const t=copy[p.language];
 function update<K extends keyof UiPreferences>(name:K,value:UiPreferences[K]){setP(prev=>({...prev,[name]:value}));setMessage("");}
 function persist(next:UiPreferences){
  try{window.localStorage.setItem(PREFERENCE_KEY,encodePreferences(next));applyNonclinicalPreferences(next);setMessage(copy[next.language].saved);}
  catch{applyNonclinicalPreferences(next);setMessage(copy[next.language].error);}
  setShellLang(next.language);
 }
 function reset(){const defaults=defaultPreferences();setP(defaults);persist(defaults);}
 return <section className="syn-settings" data-real-screen-id="G-S06" lang={p.language}>
  <nav className="syn-settings-breadcrumb"><Link href="/workforce"><ArrowLeft className="icon-md" aria-hidden="true"/>{t.back}</Link><span>/</span><span>{t.title}</span></nav>
  <header><h1>{t.title}</h1><p>{t.intro}</p></header>
  <form onSubmit={e=>{e.preventDefault();persist(p);}} className="syn-settings-form">
   <label>{t.language}<select aria-label={t.language} value={p.language} onChange={e=>update("language",e.target.value as UiPreferences["language"])}><option value="en" lang="en">English</option><option value="fr" lang="fr">Français</option></select></label>
   <label>{t.time}<select aria-label={t.time} value={p.timeFormat} onChange={e=>update("timeFormat",e.target.value as UiPreferences["timeFormat"])}><option value="24h">{p.language==="fr"?"24 heures":"24-hour"}</option><option value="12h">{p.language==="fr"?"12 heures":"12-hour"}</option></select></label>
   <label>{t.density}<select aria-label={t.density} value={p.density} onChange={e=>update("density",e.target.value as UiPreferences["density"])}><option value="comfortable">{t.comfortable}</option><option value="compact">{t.compact}</option></select></label>
   <label>{t.contrast}<select aria-label={t.contrast} value={p.contrast} onChange={e=>update("contrast",e.target.value as UiPreferences["contrast"])}><option value="standard">{t.standard}</option><option value="high">{t.high}</option></select></label>
   <label>{t.motion}<select aria-label={t.motion} value={p.motion} onChange={e=>update("motion",e.target.value as UiPreferences["motion"])}><option value="system">{t.system}</option><option value="reduced">{t.reduced}</option></select></label>
   <label>{t.theme}<select aria-label={t.theme} value={p.theme} onChange={e=>update("theme",e.target.value as UiPreferences["theme"])}><option value="light">{t.themeLight}</option><option value="dark">{t.themeDark}</option></select></label>
   <div className="syn-settings-actions"><button type="submit"><Save className="icon-md" aria-hidden="true"/>{t.save}</button><button type="button" onClick={reset}><RotateCcw className="icon-md" aria-hidden="true"/>{t.reset}</button></div>
  </form>
  <section className="syn-settings-note"><h2>{t.sample}</h2><p>{mounted?formatTime("2026-11-05T14:15:00.000Z",p.language,p.timeFormat):"—"}</p><p>{t.privacy}</p></section>
  {mounted&&<div role="status" aria-live="polite" className="syn-settings-status">{message||t.loaded}</div>}
 </section>;
}
