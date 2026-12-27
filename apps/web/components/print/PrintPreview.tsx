"use client";
/**
 * The one print preview, and the one way to print. Everything a page needs is printDocument(doc,lang) from a button, or <PrintPreview doc …/> where the
 * page keeps the open paper itself. The sheets are laid out by print-engine.ts in a frame of their own; Print prints that frame, so the page behind never
 * reaches the paper, whatever its styles say. Each print is recorded first (print-release.ts), which gives the copy number and the check code.
 */
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {Download,FileDown,Minus,Plus,Printer,StretchHorizontal,X} from "lucide-react";
import {InFrontDialog,type InFrontHostApi} from "../dashboards/kit";
import {call as hrCall} from "../../lib/hr/client";
import {facilityProfileRead,showTime} from "../../lib/facility-profile";
import {PRINT_FRAME_SANDBOX} from "../consultation/print-document";
import {usePrintLetterhead} from "./Letterhead";
import {readPrintBranding} from "./print-branding";
import {commandFor,isPrintKey,readPublicOrigin,recordPrintRelease,type PrintReleaseRequest,releaseRef,verifyUrlOf,type PrintRelease} from "./print-release";
import {printAndReturn} from "./print-frame";
import {languageFor,usePrintSettings,type PrintSettings} from "./print-settings";
import {words,type Orientation,type PaperLang,type PaperSize,type PrintDoc} from "./print-doc";
import {own} from "./print-text";
import {fontCss,layOut,paperOf,PRINT_CSS,stampSheets,withCopies,type Laid,type PrintJob} from "./print-engine";
import {letterheadModel,type LetterheadModel,type PrintLang} from "./letterhead-model";
import type {PublicIdentity} from "../../lib/patient-portal/public-identity";
import css from "./print-preview.module.css";

const T={
 en:{print:"Print",exportFile:"Export for Excel",pdf:"Save as PDF",pdfHow:"In the print window, choose “Save as PDF” as the printer.",close:"Close",paper:"Paper",language:"Language",both:"French and English",page:"page",pages:"pages",wide:"landscape",roll:"roll",
  view:"Document view",sheet:"Print preview",read:"On screen",smaller:"Smaller",larger:"Larger",fit:"Fit to width",preparing:"Preparing the document…",failed:"The document could not be prepared. Close it and try again.",
  unrecorded:"This print could not be recorded, so the paper carries no copy number and no check code.",printing:"Printing…",useButton:"Use the Print button of the preview, so that this print is recorded."},
 fr:{print:"Imprimer",exportFile:"Exporter pour Excel",pdf:"Enregistrer en PDF",pdfHow:"Dans la fenêtre d’impression, choisissez « Enregistrer au format PDF » comme imprimante.",close:"Fermer",paper:"Papier",language:"Langue",both:"Français et anglais",page:"page",pages:"pages",wide:"paysage",roll:"rouleau",
  view:"Affichage du document",sheet:"Aperçu avant impression",read:"À l’écran",smaller:"Réduire",larger:"Agrandir",fit:"Adapter à la largeur",preparing:"Préparation du document…",failed:"Le document n’a pas pu être préparé. Fermez-le et réessayez.",
  unrecorded:"Cette impression n’a pas pu être enregistrée : le papier ne porte ni numéro d’exemplaire ni code de vérification.",printing:"Impression…",useButton:"Utilisez le bouton Imprimer de l’aperçu, pour que cette impression soit enregistrée."},
};
/** The sizes offered for a sheet; a roll and a label keep to their own. */
const SHEETS=["A4 portrait","A4 landscape","A5 portrait","A5 landscape","80mm portrait","58mm portrait"] as const;
const KIND={document:"DOCUMENT",report:"REPORT",list:"LIST",receipt:"RECEIPT",label:"LABEL"} as const;
const SHELL='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0"></body></html>';
// Software timing, not a hospital choice: how long a paper waits for the hospital's name and printing choices before it is laid out without them.
const WAIT_MS=5000;

/** Who prints: the signed-in person's own staff name, read once for the page. Left out when there is none. */
let person:Promise<string|null>|null=null;
const readPerson=()=>person??=hrCall<{linked?:boolean;employment?:{givenName?:string|null;familyName?:string|null}}>("GET","me/profile")
 .then(r=>r.ok&&r.data?.linked?[r.data.employment?.givenName,r.data.employment?.familyName].filter(Boolean).join(" ")||null:null).catch(()=>null);

export type PreviewProps={
 /** null: closed. */doc:PrintDoc|null;/** The reader's language. */lang:PrintLang;onClose:()=>void;
 /** Asked at each print, before anything else: null lets it go, words are the refusal and nothing is printed. For a paper whose service must first
  *  write down that it leaves (statistics, reports for the authorities). */beforePrint?:()=>Promise<string|null>;
 /** After a print was sent, with its record; null when it could not be recorded. */onPrinted?:(release:PrintRelease|null)=>void;
 /** The same rows as a file, for a paper that has one. */onExport?:()=>void;
 /** A stored copy (doc.lang): asks its service for a copy in another language. The caller then gives the new paper; an answer is a refusal, in words. */onLanguage?:(lang:PaperLang)=>Promise<string>;
 /** Something to know before printing, said above the sheet (a value that is not set). */hint?:string;
 /** Choices to show in place of the hospital's saved ones (the test page of the control panel). */settings?:PrintSettings;
 /** Prints at once, without the window (setting "Show the preview before printing" off). */quiet?:boolean;
};
export function PrintPreview(p:PreviewProps){return p.doc?<Opened {...p} doc={p.doc}/>:null;}

/** The hospital on the paper. Who has no staff session (a patient, a visitor) gets the hospital's public name, address and seal. */
export function useAnyLetterhead(lang:PrintLang):LetterheadModel{
 const own=usePrintLetterhead(lang,true),[open,setOpen]=useState<PublicIdentity|null>(null),none=!own.name;
 useEffect(()=>{if(!none)return;let live=true;void publicHospital().then(x=>{if(live)setOpen(x);});return ()=>{live=false;};},[none]);
 return none&&open?.configured&&open.hospitalName?letterheadModel({values:{...open}},{},lang):own;
}
let hospitalRead:Promise<PublicIdentity|null>|null=null;
const publicHospital=()=>hospitalRead??=fetch("/api/public/hospital-identity",{credentials:"omit",headers:{Accept:"application/json"},signal:AbortSignal.timeout(WAIT_MS)}).then(async r=>r.ok?await r.json() as PublicIdentity:null).catch(()=>null);

function Opened({doc,lang,onClose,onPrinted,onExport,onLanguage,beforePrint,hint,settings:given,quiet}:PreviewProps&{doc:PrintDoc}){
 const t=T[lang],saved=usePrintSettings(),settings=given??saved,letterhead=useAnyLetterhead(doc.lang==="en"||doc.lang==="fr"?doc.lang:lang);
 // The letterhead is made anew at each drawing: the sheets are laid out again only when something in it changed.
 const letterKey=JSON.stringify(letterhead),hospital=useMemo(()=>JSON.parse(letterKey) as typeof letterhead,[letterKey]);
 const frame=useRef<HTMLIFrameElement>(null),root=useRef<HTMLElement|null>(null),busy=useRef(false);
 const [ready,setReady]=useState(false),[loaded,setLoaded]=useState(false),[who,setWho]=useState<string|null>(null);
 const [laid,setLaid]=useState<Laid|null>(null),[failed,setFailed]=useState(false),[note,setNote]=useState(hint??""),[asking,setAsking]=useState(false);
 const [view,setView]=useState<"paper"|"read">("paper"),[paper,setPaper]=useState(""),[wanted,setWanted]=useState<PaperLang|null>(null);
 const [room,setRoom]=useState(0),[zoom,setZoom]=useState(0),[at]=useState(()=>new Date().toISOString());
 const spoken=doc.lang??wanted??languageFor(doc,settings,lang);
 // Printed without the preview, and something has to be said: the window opens after all.
 const [shownAnyway,setShownAnyway]=useState(false);
 // The command of a print that was not answered is sent again with the next press, so that one paper is never counted twice.
 const command=useRef({id:"",of:""});

 useEffect(()=>{let live=true;
  void Promise.all([facilityProfileRead(WAIT_MS),readPrintBranding(true),readPublicOrigin(),doc.printedBy===undefined?readPerson().then(n=>{if(live)setWho(n);}):null]).then(()=>{if(live)setReady(true);});
  return ()=>{live=false;};},[doc.printedBy]);
 const [size,turned]=paper?paper.split(" ") as [PaperSize,Orientation]:[undefined,undefined];
 const job=useMemo<PrintJob>(()=>({doc,lang:spoken,settings,hospital:doc.issuer?{...hospital,...doc.issuer}:hospital,printedAt:doc.printedAt??showTime(at,{zone:true}),printedBy:who,paper:size,orientation:turned}),[doc,spoken,settings,hospital,at,who,size,turned]);

 // The sheets, made again when a choice changes. The typeface is loaded first: line breaks depend on it.
 useEffect(()=>{
  const d=frame.current?.contentDocument;
  if(!ready||!loaded||!d?.body)return;
  let live=true;
  void (async()=>{
   try{
    if(!d.getElementById("mp-style")){const style=d.createElement("style");style.id="mp-style";style.textContent=fontCss(window.location.origin)+PRINT_CSS;d.head.append(style);}
    await Promise.all(["400","600","700"].map(w=>d.fonts?.load(w+" 12px Inter"))).catch(()=>{});
    if(!live)return;
    d.title=doc.file??words(doc.title,spoken==="both"?lang:spoken);d.documentElement.lang=spoken==="both"?lang:spoken;
    root.current??=d.body.appendChild(d.createElement("div"));
    setLaid(layOut(d,root.current,job));setFailed(false);
   }catch(e){console.error("print layout",e);if(live)setFailed(true);}
  })();
  return ()=>{live=false;};
 },[ready,loaded,job,doc,lang,spoken]);

 // The sheet is as wide as the window lets it be, at most a little above its real size; a phone shows the same sheet, smaller.
 useEffect(()=>{const f=frame.current;if(!f)return;const o=new ResizeObserver(()=>setRoom(f.clientWidth));o.observe(f);return ()=>o.disconnect();},[shownAnyway]);
 const width=laid?.width??794,fit=room?Math.min(1.25,Math.max(.2,(room-(room<500?14:48))/(width+2))):1,shown=zoom||fit;
 useEffect(()=>{root.current?.style.setProperty("--zoom",String(shown));if(root.current)root.current.dataset.view=view;},[shown,view,laid]);

 /** true: the paper was sent to the printer. */
 const print=useCallback(async(say=""):Promise<boolean>=>{
  const win=frame.current?.contentWindow,sheets=root.current;
  if(!win||!sheets||busy.current)return false;
  busy.current=true;setNote(say);
  try{
   const refused=await beforePrint?.();
   if(refused){setNote(refused);return false;}
   let rel:PrintRelease|null=null;
   if(typeof doc.record!=="string"){
    const r=doc.record??{kind:KIND[doc.kind]},kind=/^[A-Z][A-Z0-9_]{1,47}$/.test(r.kind)?r.kind:"DOCUMENT",on=paperOf(job);
    const release:PrintReleaseRequest={documentKind:kind,documentRef:releaseRef(r.ref,kind),documentVersion:r.version,documentTitle:(r.title??words(doc.title,lang)).slice(0,160)||null,purpose:r.purpose,
     ...(doc.bilingual?{language:spoken}:{}),...(on==="A4"||on==="A5"?{paper:on}:on==="80mm"?{paper:"THERMAL_80" as const}:on==="58mm"?{paper:"THERMAL_58" as const}:{})};
    rel=await recordPrintRelease(release,commandFor(command.current,release));
    if(rel)command.current={id:"",of:""};else if(!quiet||shownAnyway)setNote(t.unrecorded);
    stampSheets(sheets,rel,verifyUrlOf(rel),own("scan",spoken),doc.markCopies?"DUPLICATA · DUPLICATE":null);
   }
   await Promise.all([...sheets.querySelectorAll("img")].map(i=>i.decode().catch(()=>undefined)));
   const undo=withCopies(sheets,doc.kind==="document"||doc.kind==="receipt"?settings.copies:1);
   // The browser names the PDF after the page it prints from; some take the page around the frame.
   const title=document.title;document.title=win.document.title;
   printAndReturn(win);
   document.title=title;undo();onPrinted?.(rel);
   return true;
  }finally{busy.current=false;}
 },[beforePrint,doc,job,lang,onPrinted,quiet,shownAnyway,settings.copies,spoken,t.unrecorded]);

 // Without the preview: the sheets are printed as soon as they are laid out. When that fails or is refused, the window opens and says so.
 const sent=useRef(false);
 useEffect(()=>{if(quiet&&laid&&!sent.current){sent.current=true;void print().catch(e=>{console.error("print",e);setNote(t.failed);return false;}).then(done=>{
  if(done){onClose();return;}
  // The window has a frame of its own: the sheets are laid out again in it.
  root.current=null;setLoaded(false);setLaid(null);setShownAnyway(true);
 });}},[quiet,laid,print,onClose,t.failed]);
 useEffect(()=>{if(failed)setShownAnyway(true);},[failed]);

 // Keys pressed while the sheets have the focus are heard here: Escape closes, Ctrl+P prints this paper.
 const keys=useRef<(e:KeyboardEvent)=>void>(()=>{});
 const onLoad=()=>{frame.current?.contentDocument?.addEventListener("keydown",e=>keys.current(e));setLoaded(true);};
 useBrowserPrint(root,!quiet||shownAnyway,beforePrint?t.useButton:"",typeof doc.record==="string");
 const sheet=<iframe ref={frame} className={css.frame} title={words(doc.title,lang)} tabIndex={0} sandbox={PRINT_FRAME_SANDBOX} srcDoc={SHELL} onLoad={onLoad}/>;
 if(quiet&&!shownAnyway)return <div className={css.away} aria-hidden="true">{sheet}</div>;

 const chosen=paper||(laid?laid.paper+" "+laid.orientation:""),roll=(p:string)=>p.startsWith("80mm")||p.startsWith("58mm");
 const paperWord=(p:string)=>{const [s,o]=p.split(" ");return roll(p)?s.replace("mm"," mm ")+t.roll:s+(o==="landscape"?" "+t.wide:"");};
 const speak=(l:PaperLang)=>{if(!onLanguage){setWanted(l);return;}setAsking(true);setNote("");void onLanguage(l).then(setNote).finally(()=>setAsking(false));};
 const move=(by:number)=>setZoom(Math.round(Math.min(2,Math.max(.25,shown+by))*10)/10);
 return <InFrontDialog open host onClose={onClose} title={words(doc.title,lang)} lang={lang} initialFocus="close" dirty={false} hostProps={{"data-print-preview":""}}>{({requestClose}:InFrontHostApi)=>{
  keys.current=e=>{if(e.key==="Escape"){e.preventDefault();requestClose("escape");}else if(isPrintKey(e)){e.preventDefault();if(!e.repeat)void print();}};
  return <div className={css.window}>
   <header className={css.head}><h2>{words(doc.title,lang)}</h2>{laid&&<span className={css.count} role="status">{doc.kind==="label"||roll(chosen)?"":laid.pages+" "+(laid.pages===1?t.page:t.pages)}</span>}
    <div className={css.main}><button type="button" className="button-primary" data-print-now="" disabled={!laid||failed} onClick={()=>void print()}><Printer aria-hidden="true"/>{t.print}</button>
     <button type="button" className="button-secondary" disabled={!laid||failed} title={t.pdfHow} onClick={()=>void print(t.pdfHow)}><FileDown aria-hidden="true"/><span>{t.pdf}</span></button>
     {onExport&&<button type="button" className="button-secondary" data-print-export="" onClick={onExport}><Download aria-hidden="true"/><span>{t.exportFile}</span></button>}
     <button type="button" className={"button-secondary "+css.close} title={t.close} onClick={()=>requestClose("close")}><X aria-hidden="true"/><span>{t.close}</span></button></div></header>
   <div className={css.bar}>
    <div className={css.views} role="group" aria-label={t.view}><button type="button" aria-pressed={view==="paper"} onClick={()=>setView("paper")}>{t.sheet}</button><button type="button" aria-pressed={view==="read"} onClick={()=>setView("read")}>{t.read}</button></div>
    {doc.kind!=="label"&&<label>{t.paper}<select value={chosen} disabled={!laid} onChange={e=>setPaper(e.target.value)}>{SHEETS.map(p=><option key={p} value={p}>{paperWord(p)}</option>)}</select></label>}
    {(doc.bilingual||onLanguage)&&<label>{t.language}<select value={spoken} disabled={asking} onChange={e=>speak(e.target.value as PaperLang)}><option value="both">{t.both}</option><option value="fr">Français</option><option value="en">English</option></select></label>}
    {view==="paper"&&<div className={css.zoom} role="group" aria-label={t.fit}><button type="button" className="button-secondary" aria-label={t.smaller} title={t.smaller} onClick={()=>move(-.1)}><Minus aria-hidden="true"/></button><span>{Math.round(shown*100)} %</span>
     <button type="button" className="button-secondary" aria-label={t.larger} title={t.larger} onClick={()=>move(.1)}><Plus aria-hidden="true"/></button><button type="button" className="button-secondary" aria-label={t.fit} title={t.fit} aria-pressed={!zoom} onClick={()=>setZoom(0)}><StretchHorizontal aria-hidden="true"/></button></div>}
   </div>
   {note&&<p className={css.note} role="status">{note}</p>}
   <div className={css.stage}>{!laid&&<p className={css.wait} role={failed?"alert":"status"}>{failed?t.failed:t.preparing}</p>}{sheet}</div>
  </div>;}}</InFrontDialog>;
}
/** The browser's own menu can print while the preview is open. The page behind then steps aside for a copy of the sheets, or, when a print must be
 *  written down first, for the words `instead`. `numbered`: a stored copy keeps the number and the code it was given; any other paper has none yet. */
function useBrowserPrint(root:{current:HTMLElement|null},on:boolean,instead:string,numbered:boolean){
 useEffect(()=>{
  if(!on)return;
  let host:HTMLElement|null=null,style:HTMLStyleElement|null=null;
  const clear=()=>{host?.remove();style?.remove();host=style=null;};
  const before=()=>{
   if(!root.current||host)return;
   host=document.createElement("div");host.dataset.printSheets="";
   if(instead){host.textContent=instead;style=document.createElement("style");style.textContent="@media print{body>*:not([data-print-sheets]){display:none!important}}";document.body.append(host);document.head.append(style);return;}
   const shade=host.attachShadow({mode:"open"}),rules=document.createElement("style");rules.textContent=PRINT_CSS;
   const copy=document.importNode(root.current,true);if(!numbered)copy.classList.add("mp-off");
   shade.append(rules,copy);document.body.append(host);
   style=document.createElement("style");style.textContent="@media print{body>*:not([data-print-sheets]){display:none!important}}"+(root.current.querySelector(":scope>style:last-of-type")?.textContent??"");
   document.head.append(style);
  };
  window.addEventListener("beforeprint",before);window.addEventListener("afterprint",clear);
  return ()=>{window.removeEventListener("beforeprint",before);window.removeEventListener("afterprint",clear);clear();};
 },[on,root,instead,numbered]);
}

/**
 * Prints one paper from anywhere: it opens the preview, or prints at once when the hospital chose so. Nothing has to stand on the page for it.
 * `lang` is the reader's language.
 */
export function printDocument(doc:PrintDoc,lang:PrintLang,more:Pick<PreviewProps,"onPrinted"|"onExport"|"hint"|"settings"|"beforePrint">={}):void{
 if(typeof document==="undefined")return;
 const host=document.body.appendChild(document.createElement("div")),view=createRoot(host);
 const close=()=>{view.unmount();host.remove();};
 // The page that calls this may be drawing: the window is taken away after its own work is done.
 const later=()=>{setTimeout(close,0);};
 void readPrintBranding(true).then(()=>view.render(<Asked doc={doc} lang={lang} onClose={later} {...more}/>));
}
function Asked(p:Omit<PreviewProps,"quiet">){const s=usePrintSettings();return <PrintPreview {...p} quiet={!(p.settings??s).previewFirst}/>;}
