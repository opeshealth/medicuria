"use client";
/** Wall poster and door card of a consultation point, with the QR code a patient scans to register. Used by the point settings and the reception desk;
 * the words come from point-posters.ts. Only known facts are printed. */
/* eslint-disable @next/next/no-img-element */
import {Fragment,useEffect,useRef,useState,type ReactNode} from "react";
import {Building2,DoorOpen,Layers,Printer,Stethoscope,UserRound} from "lucide-react";
import {Seal} from "../brand/Brand";
import {useFacilityProfile} from "../../lib/facility-profile";
import {bilingual,placeCells,pointTeam,sheetColours,sheetCss,type PosterLang,type PosterPoint} from "./point-posters";
import {PRINT_FRAME_SANDBOX} from "./print-document";
import {printAndReturn} from "../print/print-frame";
import styles from "./consultation.module.css";

const TEXT={
 en:{poster:"Wall poster (A4)",card:"Door card",printPoster:"Print poster",printCard:"Print door card",failed:"Printing did not start. Try again.",
  noName:"The hospital name is not set in Hospital settings. The sheets would print without it.",noDoor:"No door is set for this point: the sheets print without block, floor and door. Set the door below."},
 fr:{poster:"Affiche murale (A4)",card:"Carte de porte",printPoster:"Imprimer l’affiche",printCard:"Imprimer la carte de porte",failed:"L’impression n’a pas démarré. Réessayez.",
  noName:"Le nom de l’hôpital n’est pas renseigné dans les paramètres. Les feuilles seraient imprimées sans lui.",noDoor:"Aucune porte n’est définie pour ce point : les feuilles sont imprimées sans bloc, étage ni porte. Définissez la porte ci-dessous."}
} as const;

/**
 * The two printouts of a check-in point, previewed as they print: the A4 wall poster (tells people without a phone to go to reception) and the
 * smaller door card (adds the doctor and the assisting nurse). Each prints alone from its own frame: white, no workspace around it.
 * `drawn` (reception): the reception drawing's sheets, English first whatever the screen language: navy band with the hospital, department and
 * names, place cells with icons, grey foot. The administrator page keeps the sheet with the seal, the address and the point code.
 * `only` (with `drawn`): the sheet in that one language, chosen in the reception print preview; without it both languages are printed.
 * `onPrintReady` hands the page the print command, so its own Print button prints the sheet on show.
 */
export function PointPosters({point,door,qrImage,lang:screen,drawn=false,only,onPrintReady}:{point:PosterPoint&{code:string};door:string|null|undefined;qrImage:string;lang:PosterLang;drawn?:boolean;only?:PosterLang;
 onPrintReady?:(print:((kind:"poster"|"card")=>void)|null)=>void}){
 const lang:PosterLang=drawn?only??"en":screen;   // language order on the sheet; buttons and notes stay in the screen language
 // One language: the second text of each pair is empty and its line is left out.
 const one=(p:[string,string]):[string,string]=>only?[p[0],""]:p,join=(...x:string[])=>x.filter(Boolean).join(" · ");
 const t=TEXT[screen];
 const profile=useFacilityProfile().values;
 const poster=useRef<HTMLDivElement>(null),card=useRef<HTMLDivElement>(null),frame=useRef<HTMLIFrameElement|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>()=>{frame.current?.remove();},[]);
 const cells=placeCells(point,door);
 const team=pointTeam(point.staff);
 const first=(fr:string,en:string)=>one(lang==="fr"?[fr,en]:[en,fr]);
 const [nameA,nameB]=first(point.nameFr,point.nameEn);
 const [scanA,scanB]=one(bilingual(lang,"scan")),[shortA,shortB]=one(bilingual(lang,"scanShort")),[noAccA,noAccB]=one(bilingual(lang,"noAccount")),[phoneA,phoneB]=one(bilingual(lang,"noPhone"));
 const [qrA]=bilingual(lang,"qr"),[docA,docB]=one(bilingual(lang,"doctor")),[nurA,nurB]=one(bilingual(lang,"nurse"));
 const hospital=profile.hospitalName??"";
 const head=(big:boolean)=>drawn?<div data-part="band" className={styles.sheetBand}>
  <p data-part="hospital" className={styles.sheetBandHospital}>{[hospital,point.department].filter(Boolean).join(" · ")}</p>
  <p data-part="name" className={styles.sheetBandName}>{nameA}</p>{nameB&&<p data-part="name-other" lang="fr">{nameB}</p>}
 </div>:<><div data-part="head" className={styles.sheetHead}>
  <Seal hospitalName={profile.hospitalName} city={profile.city} sealMediaType={profile.sealMediaType} sealBase64={profile.sealBase64} size={big?64:40} id={big?"poster-seal":"card-seal"}/>
  <div>{hospital&&<p data-part="hospital" className={styles.sheetHospital}>{hospital}</p>}{point.department&&<p data-part="department" className={styles.sheetMuted}>{point.department}</p>}</div>
 </div><p data-part="name" className={styles.sheetName}>{nameA}</p><p data-part="name-other">{nameB}</p></>;
 const cellIcon={block:Building2,floor:Layers,door:DoorOpen} as const;
 const place=cells.length>0&&<div data-part="place" className={styles.sheetPlace}>{cells.map(c=>{const I=cellIcon[c.key];return <div key={c.key}>
  <span data-part="place-label" className={styles.sheetMuted}>{drawn&&<><I aria-hidden="true"/> </>}{only?c[only]:lang==="fr"?c.fr+" · "+c.en:c.en+" · "+c.fr}</span>
  <span data-part="place-value" data-floor={c.key==="floor"||undefined} className={styles.sheetValue}>{only==="fr"&&c.valueFr?c.valueFr:c.value}{drawn&&!only&&c.valueFr&&<small data-part="place-value-fr" lang="fr">{c.valueFr}</small>}</span></div>;})}</div>;
 /** The drawn sheets pad everything under the band; the other sheets keep their flat order. */
 const body=(children:ReactNode)=>drawn?<div data-part="body" className={styles.sheetBody}>{children}</div>:<Fragment>{children}</Fragment>;

 function print(el:HTMLDivElement|null,kind:"poster"|"card"){
  frame.current?.remove();setFailed(false);
  if(!el){setFailed(true);return;}
  const f=document.createElement("iframe");frame.current=f;
  f.setAttribute("aria-hidden","true");f.tabIndex=-1;f.style.cssText="position:fixed;width:1px;height:1px;border:0;inset:0;opacity:0;pointer-events:none";f.setAttribute("sandbox",PRINT_FRAME_SANDBOX);
  document.body.appendChild(f);
  const doc=f.contentDocument,win=f.contentWindow;if(!doc||!win){setFailed(true);return;}
  const root=getComputedStyle(document.documentElement);
  doc.documentElement.lang=lang;doc.title=point.code;
  const style=doc.createElement("style");style.textContent=sheetCss(kind,sheetColours(n=>root.getPropertyValue(n)));doc.head.appendChild(style);
  // The preview's markup as React rendered it (every value already escaped); the frame runs no script.
  const copy=el.cloneNode(true) as HTMLElement;copy.removeAttribute("class");copy.querySelectorAll("[class]").forEach(n=>n.removeAttribute("class"));
  doc.body.appendChild(doc.importNode(copy,true));
  const images=Array.from(doc.images);
  void Promise.all(images.map(i=>i.decode().catch(()=>undefined))).then(()=>{if(f.isConnected)printAndReturn(win);}).catch(()=>setFailed(true));
 }
 // The page's Print button runs this component's own print of the latest sheet; the page forgets it when the sheet closes.
 useEffect(()=>{onPrintReady?.(kind=>print(kind==="poster"?poster.current:card.current,kind));});
 useEffect(()=>()=>onPrintReady?.(null),// eslint-disable-next-line react-hooks/exhaustive-deps
 []);

 return <div className={styles.sheets}>
  {!hospital&&<p role="status">{t.noName}</p>}
  {!cells.some(c=>c.key==="door")&&<p role="status">{t.noDoor}</p>}
  <figure className={styles.sheetFigure}>
   <figcaption>{t.poster}</figcaption>
   <div ref={poster} data-sheet="poster" data-drawn={drawn||undefined} className={styles.sheet} lang={lang}>
    {head(true)}
    {body(<>{place}
    <div data-part="qr-row" className={styles.sheetQrRow}><img data-part="qr" className={styles.qr} src={qrImage} alt={qrA} width="220" height="220"/>
     <div><p data-part="scan" className={styles.sheetScan}>{scanA}</p>{scanB&&<p data-part="scan-other">{scanB}</p>}<p data-part="note" className={styles.sheetMuted}>{join(noAccA,noAccB)}</p></div></div></>)}
    <div data-part="foot" className={styles.sheetFoot}><p>{phoneA}</p>{phoneB&&<p>{phoneB}</p>}</div>
    {!drawn&&<p data-part="address" className={styles.sheetMuted}>{[profile.address,profile.city,profile.phone].filter(Boolean).join(" · ")}{point.code?" · "+point.code:""}</p>}
   </div>
   <button type="button" onClick={()=>print(poster.current,"poster")}><Printer aria-hidden="true"/>{t.printPoster}</button>
  </figure>
  <figure className={styles.sheetFigure}>
   <figcaption>{t.card}</figcaption>
   <div ref={card} data-sheet="card" data-drawn={drawn||undefined} className={styles.sheet} data-small lang={lang}>
    {head(false)}
    {body(<>{place}
    <div data-part="qr-row" className={styles.sheetQrRow} data-row><img data-part="qr" className={styles.qrSmall} src={qrImage} alt={qrA} width="120" height="120"/>
     <div><p data-part="scan" className={styles.sheetScan}>{shortA}</p>{shortB&&<p data-part="scan-other">{shortB}</p>}</div></div>
    {(team.doctor||team.nurse)&&<div data-part="team" className={styles.sheetTeam}>
     {team.doctor&&<p>{drawn&&<><Stethoscope aria-hidden="true"/> </>}<span className={styles.sheetMuted}>{join(docA,docB)}:</span> <strong>{team.doctor}</strong></p>}
     {team.nurse&&<p>{drawn&&<><UserRound aria-hidden="true"/> </>}<span className={styles.sheetMuted}>{join(nurA,nurB)}:</span> <strong>{team.nurse}</strong></p>}
    </div>}</>)}
   </div>
   <button type="button" className="secondary" onClick={()=>print(card.current,"card")}><Printer aria-hidden="true"/>{t.printCard}</button>
  </figure>
  {failed&&<p role="alert">{t.failed}</p>}
 </div>;
}
