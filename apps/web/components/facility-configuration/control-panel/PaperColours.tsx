"use client";
/** "Colours of the papers": one shade for each meaning, picked among the ones that can be read (components/print/print-colours.ts), with a sample paper made by
 * the print engine itself. The picks are ordinary registered settings: nothing is saved before "Save", each with its version and the reason. */
import {useContext,useEffect,useMemo,useRef,useState} from "react";
import {Check,RotateCcw,Save,TriangleAlert} from "lucide-react";
import {readSettings,saveSetting,type SettingsView} from "../../../lib/settings/client";
import {whoChanges} from "../../../lib/facility-configuration/setting-rights.mjs";
import {uuidV4} from "../../../lib/uuid";
import {PRINT_FRAME_SANDBOX} from "../../consultation/print-document";
import {refusedWords} from "../../settings/ModuleSettingsPanel";
import {usePrintLetterhead} from "../../print/Letterhead";
import {CHOICES,COLOUR_NAMES,SHADES,sameColours,STANDARD_COLOURS,type ColourName,type PaperColours as Colours,type ShadeCode} from "../../print/print-colours";
import {fontCss,layOut,PRINT_CSS} from "../../print/print-engine";
import {PRINT_KEYS,printSettingsOf,takePrintSettings,type PrintSettings} from "../../print/print-settings";
import {COLOUR_WORDS,colourSample} from "../../print/print-test-page";
import {Unsaved} from "../under-settings";
import type {Locale} from "../text";
import {styles,words} from "./parts";
import css from "./PaperColours.module.css";

const BASE="/api/operations/proxy/M31/facility-settings",AREA="paper-colours";
const chosenIn=(view:SettingsView|null):PrintSettings=>printSettingsOf(view?Object.fromEntries(view.settings.map(s=>[s.key,s.value??s.default])):null);
const coloursOf=(s:PrintSettings):Colours=>Object.fromEntries(COLOUR_NAMES.map(n=>[n,s[n]])) as Colours;

export function PaperColours({locale}:{locale:Locale}){
 const tr=words(locale);
 const [view,setView]=useState<SettingsView|null>(null),[state,setState]=useState<"loading"|"ready"|"failed">("loading"),[again,setAgain]=useState(0);
 const [picked,setPicked]=useState<Partial<Colours>>({}),[reason,setReason]=useState(""),[error,setError]=useState(""),[done,setDone]=useState(""),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;void readSettings(BASE).then(r=>{if(!live)return;if(r.ok)setView(r.view);setState(r.ok?"ready":"failed");});return ()=>{live=false;};},[again]);
 const settings=useMemo(()=>chosenIn(view),[view]),saved=coloursOf(settings),now:Colours={...saved,...picked},changed=COLOUR_NAMES.filter(n=>now[n]!==saved[n]);
 const known=!!view&&COLOUR_NAMES.every(n=>view.settings.some(s=>s.key===PRINT_KEYS[n][0])),may=known&&view.canEdit,twins=sameColours(now);
 const standard=COLOUR_NAMES.every(n=>now[n]===STANDARD_COLOURS[n]);
 const nameOf=(n:ColourName)=>COLOUR_WORDS.find(x=>x.colour===n)!.name[locale];
 // The page asks before it moves away from colours that are not saved.
 const unsaved=useContext(Unsaved),dirty=changed.length>0;
 useEffect(()=>{const list=unsaved?.current;if(!list||!dirty)return;list.add(AREA);return ()=>{list.delete(AREA);};},[unsaved,dirty]);
 // The same change sent again after a lost answer carries the same command, so that it is never made twice.
 const commands=useRef(new Map<string,string>());
 const save=async()=>{
  if(reason.trim().length<5){setError(tr("Write the reason, in at least 5 characters.","Écrivez le motif, en au moins 5 caractères."));return;}
  setBusy(true);setError("");setDone("");
  let latest=view!;
  for(const n of changed){
   const key=PRINT_KEYS[n][0],id=[key,now[n],reason.trim()].join("|");
   if(!commands.current.has(id))commands.current.set(id,uuidV4());
   const r=await saveSetting(BASE,key,now[n],latest.settings.find(s=>s.key===key)?.version??0,reason.trim(),commands.current.get(id)!);
   if(!r.ok){
    setView(latest);setBusy(false);setError(nameOf(n)+": "+refusedWords(r,locale));
    if(r.code==="stale_version")setAgain(x=>x+1);
    return;
   }
   commands.current.delete(id);latest=r.view;
  }
  setView(latest);takePrintSettings(Object.fromEntries(latest.settings.map(s=>[s.key,s.value??s.default])));
  setPicked({});setReason("");setBusy(false);setDone(tr("Saved. The screens and the next papers have these colours.","Enregistré. Les écrans et les prochains papiers ont ces couleurs."));
 };
 const pick=(n:ColourName,code:ShadeCode)=>{setDone("");setError("");setPicked(p=>({...p,[n]:code}));};
 return <section className={styles.card+" "+css.colours} aria-labelledby="paper-colours">
  <h3 id="paper-colours">{tr("Colours of the papers","Couleurs des papiers")}</h3>
  <p>{tr("One colour for each meaning, the same on the screens, on the print, in the preview and on the test page. A word or a sign always stands beside the colour.","Une couleur pour chaque signification, la même à l’écran, à l’impression, dans l’aperçu et sur la page de test. Un mot ou un signe accompagne toujours la couleur.")}</p>
  {state==="loading"&&<p role="status">{tr("Reading the colours…","Lecture des couleurs…")}</p>}
  {state==="failed"&&<p className={css.warn} role="alert"><TriangleAlert aria-hidden="true"/><span>{tr("The saved colours could not be read. The standard ones are shown.","Les couleurs enregistrées n’ont pas pu être lues. Les couleurs habituelles sont affichées.")}</span>
   <button type="button" className="button-secondary" onClick={()=>{setState("loading");setAgain(x=>x+1);}}><RotateCcw aria-hidden="true"/>{tr("Try again","Réessayer")}</button></p>}
  {state==="ready"&&!known&&<p className={css.warn} role="status"><TriangleAlert aria-hidden="true"/><span>{tr("This server cannot keep these colours yet: papers print in the standard ones. You can try them on the sample, but not save them.","Ce serveur ne peut pas encore garder ces couleurs : les papiers s’impriment dans les couleurs habituelles. Vous pouvez les essayer sur l’exemple, mais pas les enregistrer.")}</span></p>}
  {known&&!view.canEdit&&<p className={css.note}>{tr("Changed by: ","Modifié par : ")+(whoChanges("m31:configure",locale)??"")}</p>}
  {settings.colour==="BLACK"&&<p className={css.warn} role="status"><TriangleAlert aria-hidden="true"/><span>{tr("Papers are set to “Black only”: these colours are printed again when that choice is “Colour”.","Les papiers sont réglés sur « Noir seulement » : ces couleurs s’impriment de nouveau quand ce choix est « Couleur ».")}</span></p>}
  <div className={css.sides}>
   <div className={css.list}>{COLOUR_WORDS.map(x=>{
    const [ink,pale]=SHADES[now[x.colour]],solid=x.colour==="colourCritical",plain=!x.tone;
    return <fieldset key={x.colour} className={css.meaning} data-meaning={x.colour} disabled={busy||known&&!view.canEdit} aria-describedby={"use-"+x.colour}>
     <legend>{x.name[locale]}</legend>
     <p id={"use-"+x.colour}>{x.use[locale]}</p>
     <span className={css.sample} style={solid?{background:ink,color:"#FFFFFF",borderColor:ink}:plain?{color:ink,background:"#FFFFFF",borderColor:"transparent"}:{color:ink,background:pale,borderColor:ink}}>{solid?"! ":""}{x.sample[locale]}</span>
     <div className={css.swatches}>{CHOICES[x.colour].map(code=><label key={code} className={css.swatch}>
      <input type="radio" name={"paper-"+x.colour} value={code} checked={now[x.colour]===code} onChange={()=>pick(x.colour,code)}/>
      <i aria-hidden="true" style={{background:SHADES[code][0]}}><Check/></i><span>{SHADES[code][locale==="fr"?3:2]}</span></label>)}</div>
    </fieldset>;})}</div>
   <Sample settings={{...settings,...now,colour:"COLOUR"}} locale={locale}/>
  </div>
  {twins.length>0&&<p className={css.warn} role="alert"><TriangleAlert aria-hidden="true"/><span>{twins.map(([a,b])=>tr(`“${nameOf(a)}” and “${nameOf(b)}” have the same colour.`,`« ${nameOf(a)} » et « ${nameOf(b)} » ont la même couleur.`)).join(" ")+" "+tr("Only the words tell them apart.","Seuls les mots les distinguent.")}</span></p>}
  <form className={css.foot} noValidate onSubmit={e=>{e.preventDefault();void save();}}>
   {may&&dirty&&<label>{tr("Reason","Motif")}<input value={reason} maxLength={300} autoComplete="off" aria-invalid={!!error||undefined} aria-describedby="paper-colours-said" disabled={busy} onChange={e=>{setReason(e.target.value);setError("");}}/></label>}
   {may&&dirty&&<button type="submit" className="button-primary" disabled={busy}><Save aria-hidden="true"/>{busy?tr("Saving…","Enregistrement…"):tr("Save the colours","Enregistrer les couleurs")}</button>}
   {dirty&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>{setPicked({});setError("");}}>{tr("Cancel","Annuler")}</button>}
   <button type="button" className="button-secondary" disabled={busy||standard||known&&!view.canEdit} onClick={()=>{setDone("");setError("");setPicked({...STANDARD_COLOURS});}}><RotateCcw aria-hidden="true"/>{tr("Back to the standard colours","Revenir aux couleurs habituelles")}</button>
  </form>
  <p id="paper-colours-said" className={error?css.error:css.note} role={error?"alert":"status"}>{error||done}</p>
 </section>;
}
const SHELL='<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>';
/** One real sheet of the print engine, laid out again at each pick. */
function Sample({settings,locale}:{settings:PrintSettings;locale:Locale}){
 const tr=words(locale),frame=useRef<HTMLIFrameElement>(null),[loaded,setLoaded]=useState(false),[room,setRoom]=useState(0),[size,setSize]=useState({w:559,h:794});
 const letterhead=usePrintLetterhead(locale,true),key=JSON.stringify([settings,letterhead]);
 useEffect(()=>{const f=frame.current;if(!f)return;const o=new ResizeObserver(()=>setRoom(f.clientWidth));o.observe(f);return ()=>o.disconnect();},[]);
 useEffect(()=>{
  const d=frame.current?.contentDocument;
  if(!loaded||!d?.body)return;
  let live=true;
  void (async()=>{
   if(!d.getElementById("mp-style")){const style=d.createElement("style");style.id="mp-style";style.textContent=fontCss(window.location.origin)+PRINT_CSS+"\n@media screen{.mp-root{padding:0!important}.mp-page{margin:0!important}}";d.head.append(style);}
   await Promise.all(["400","600","700"].map(w=>d.fonts?.load(w+" 12px Inter"))).catch(()=>{});
   if(!live)return;
   const [own,hospital]=JSON.parse(key) as [PrintSettings,typeof letterhead],root=d.body.firstElementChild as HTMLElement??d.body.appendChild(d.createElement("div"));
   const laid=layOut(d,root,{doc:colourSample(),lang:locale,settings:own,hospital,printedAt:"—",paper:"A5",orientation:"portrait"});
   setSize({w:laid.width+2,h:Math.max(...[...root.querySelectorAll<HTMLElement>(".mp-page")].slice(0,1).map(p=>p.offsetHeight))+2});
  })();
  return ()=>{live=false;};
 },[loaded,key,locale]);
 const zoom=room?Math.min(1,room/size.w):1;
 useEffect(()=>{(frame.current?.contentDocument?.body.firstElementChild as HTMLElement|null)?.style.setProperty("--zoom",String(zoom));},[zoom,size,key,loaded]);
 return <figure className={css.paper}><figcaption>{tr("Sample paper","Papier d’exemple")}</figcaption>
  <iframe ref={frame} title={tr("Sample paper in these colours","Papier d’exemple dans ces couleurs")} tabIndex={-1} sandbox={PRINT_FRAME_SANDBOX} srcDoc={SHELL} scrolling="no" style={{blockSize:Math.ceil(size.h*zoom)}} onLoad={()=>setLoaded(true)}/></figure>;
}
