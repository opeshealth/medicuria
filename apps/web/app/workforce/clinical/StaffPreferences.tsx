"use client";
/** A person's own display choices: language, density, contrast and motion. They change how pages look, never what the person may do. */
import {useCallback,useContext,useEffect,useState} from "react";
import {appliedTheme,DARK_THEME_PREVIEW,defaultPreferences,decodePreferences,encodePreferences,formatTime,PREFERENCE_KEY,sessionOnlyPreferences} from "../../../lib/workforce-preferences.mjs";
import type {UiPreferences} from "../../../lib/workforce-preferences.mjs";
import {InitialShellLanguage,readShellLang,setShellLang,useShellLangSync} from "../../../lib/app-shell/lang-sync";
import {ViewerAccess} from "../../../lib/app-shell/viewer-access";
import {screenLabel} from "../../../lib/app-shell/workforce-routes.mjs";
import {Button,Field,FormActions,FormSection} from "../../../components/dashboards/kit";
import "./settings.css";
import {RotateCcw,Save} from "lucide-react";
function applyNonclinicalPreferences(p:UiPreferences){
 document.documentElement.lang=p.language;
 document.documentElement.dataset.medicuriaDensity=p.density;
 document.documentElement.dataset.medicuriaContrast=p.contrast;
 document.documentElement.dataset.medicuriaMotion=p.motion;
 document.documentElement.dataset.medicuriaTheme=appliedTheme(p.theme);
}
const copy={
 en:{intro:"These preferences are saved in this browser.",display:"Display",language:"Language",time:"Time display",density:"Layout density",contrast:"Contrast",motion:"Animation and motion",theme:"Colour theme",themeLight:"Light",themeDark:"Dark",comfortable:"Comfortable",compact:"Compact",standard:"Standard",high:"Higher contrast",system:"Follow device preference",reduced:"Reduce motion",save:"Save preferences",reset:"Reset to defaults",saved:"Preferences saved.",error:"This browser did not keep the preferences. They apply until you close the page.",sample:"Time display preview",hours24:"24-hour",start:"Start page",startHint:"Used from your next sign-in.",startWork:"My work",startQueue:"Patient queue",hours12:"12-hour"},
 fr:{intro:"Ces préférences sont enregistrées dans ce navigateur.",display:"Affichage",language:"Langue",time:"Format de l’heure",density:"Densité de l’interface",contrast:"Contraste",motion:"Animation et mouvement",theme:"Thème de couleur",themeLight:"Clair",themeDark:"Sombre",comfortable:"Confortable",compact:"Compact",standard:"Standard",high:"Contraste élevé",system:"Selon l'appareil",reduced:"Réduire les animations",save:"Enregistrer les préférences",reset:"Rétablir les valeurs par défaut",saved:"Préférences enregistrées.",error:"Ce navigateur n’a pas conservé les préférences. Elles s’appliquent jusqu’à la fermeture de la page.",sample:"Aperçu de l’heure",hours24:"24 heures",start:"Page d’accueil",startHint:"Prise en compte à votre prochaine connexion.",startWork:"Mon travail",startQueue:"File d’attente",hours12:"12 heures"}
};
/** Language, theme, density, contrast and motion of this browser. They are kept in the browser only and touch no clinical data. */
export default function StaffPreferences(){
 const requestLocale=useContext(InitialShellLanguage);
 const [p,setP]=useState<UiPreferences>(()=>({...defaultPreferences(),language:requestLocale??"en"}));
 // The patient queue is offered as start page only to a person who may open it.
 const queue=useContext(ViewerAccess)?.M03==="available";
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
  catch{applyNonclinicalPreferences(sessionOnlyPreferences(next));setMessage(copy[next.language].error);}
  setShellLang(next.language);
 }
 function reset(){const defaults=defaultPreferences();setP(defaults);persist(defaults);}
 return <section className="syn-settings" data-real-screen-id="G-S06" lang={p.language}>
  <header><h1>{screenLabel("G-S06",p.language)}</h1><p className="form-note">{t.intro}</p></header>
  <form onSubmit={e=>{e.preventDefault();persist(p);}} className="form-stack">
   {/* Open once the saved choices are read: a choice made before that would be lost without a word. */}
   <FormSection legend={t.display} columns={2}>
    <Field label={t.language} lang={p.language}><select disabled={!mounted} value={p.language} onChange={e=>update("language",e.target.value as UiPreferences["language"])}><option value="en" lang="en">English</option><option value="fr" lang="fr">Français</option></select></Field>
    <Field label={t.time} lang={p.language}><select disabled={!mounted} value={p.timeFormat} onChange={e=>update("timeFormat",e.target.value as UiPreferences["timeFormat"])}><option value="24h">{t.hours24}</option><option value="12h">{t.hours12}</option></select></Field>
    <Field label={t.density} lang={p.language}><select disabled={!mounted} value={p.density} onChange={e=>update("density",e.target.value as UiPreferences["density"])}><option value="comfortable">{t.comfortable}</option><option value="compact">{t.compact}</option></select></Field>
    <Field label={t.contrast} lang={p.language}><select disabled={!mounted} value={p.contrast} onChange={e=>update("contrast",e.target.value as UiPreferences["contrast"])}><option value="standard">{t.standard}</option><option value="high">{t.high}</option></select></Field>
    <Field label={t.motion} lang={p.language}><select disabled={!mounted} value={p.motion} onChange={e=>update("motion",e.target.value as UiPreferences["motion"])}><option value="system">{t.system}</option><option value="reduced">{t.reduced}</option></select></Field>
    <Field label={t.theme} lang={p.language}><select disabled={!mounted} value={appliedTheme(p.theme)} onChange={e=>update("theme",e.target.value as UiPreferences["theme"])}><option value="light">{t.themeLight}</option>{DARK_THEME_PREVIEW&&<option value="dark">{t.themeDark}</option>}</select></Field>
    {queue&&<Field label={t.start} lang={p.language} hint={t.startHint}><select disabled={!mounted} value={p.startPage} onChange={e=>update("startPage",e.target.value as UiPreferences["startPage"])}><option value="work">{t.startWork}</option><option value="queue">{t.startQueue}</option></select></Field>}
    <div className="syn-settings-note form-note"><span>{t.sample}</span><p>{mounted?formatTime("2026-11-05T14:15:00.000Z",p.language,p.timeFormat):"—"}</p></div>
    <p role="status" aria-live="polite" className="syn-settings-status">{message}</p>
    <FormActions primary={t.save} icon={<Save aria-hidden="true"/>} secondary={<Button icon={RotateCcw} onClick={reset}>{t.reset}</Button>}/>
   </FormSection>
  </form>
 </section>;
}
