"use client";
/** Wall poster and door card of a consultation point, with the QR code a patient scans to register. Used by the point settings and the reception desk;
 * the words come from point-posters.ts. Only known facts are printed. */
/* eslint-disable @next/next/no-img-element */
import {Fragment,type ReactNode} from "react";
import {Building2,DoorOpen,Layers,Printer,Stethoscope,UserRound} from "lucide-react";
import {Seal} from "../brand/Brand";
import {useFacilityProfile} from "../../lib/facility-profile";
import {printDocument} from "../print/PrintPreview";
import {htmlFrom} from "../print/print-page";
import type {PrintDoc} from "../print/print-doc";
import {bilingual,placeCells,pointTeam,sheetCss,type PosterLang,type PosterPoint} from "./point-posters";
import styles from "./consultation.module.css";

const TEXT={
 en:{poster:"Wall poster (A4)",card:"Door card",printPoster:"Print poster",printCard:"Print door card",
  noName:"The hospital name is not set in Hospital settings. The sheets would print without it.",noDoor:"No door is set for this point: the sheets print without block, floor and door. Set the door below."},
 fr:{poster:"Affiche murale (A4)",card:"Carte de porte",printPoster:"Imprimer l’affiche",printCard:"Imprimer la carte de porte",
  noName:"Le nom de l’hôpital n’est pas renseigné dans les paramètres. Les feuilles seraient imprimées sans lui.",noDoor:"Aucune porte n’est définie pour ce point : les feuilles sont imprimées sans bloc, étage ni porte. Définissez la porte ci-dessous."}
} as const;

type Point=PosterPoint&{pointId:string;code:string;/** The department in French, for a sheet in French alone. */departmentFr?:string};
type Profile=ReturnType<typeof useFacilityProfile>["values"];
type SheetProps={kind:"poster"|"card";point:Point;door:string|null|undefined;qrImage:string;lang:PosterLang;drawn?:boolean;only?:PosterLang;profile:Profile};
/**
 * One of the two printouts of a check-in point: the A4 wall poster (tells people without a phone to go to reception) or the smaller door card (adds the
 * doctor and the assisting nurse).
 * `drawn` (reception): the reception drawing's sheets, English first whatever the screen language: navy band with the hospital, department and
 * names, place cells with icons, grey foot. The administrator page keeps the sheet with the seal, the address and the point code.
 * `only`: the sheet in that one language, chosen in the print preview; without it both languages are printed.
 */
function PointSheet({kind,point,door,qrImage,lang:screen,drawn=false,only,profile}:SheetProps){
 const big=kind==="poster",lang:PosterLang=only??(drawn?"en":screen);
 // One language: the second text of each pair is empty and its line is left out.
 const one=(p:[string,string]):[string,string]=>only?[p[0],""]:p,join=(...x:string[])=>x.filter(Boolean).join(" · ");
 const cells=placeCells(point,door);
 const team=pointTeam(point.staff);
 const first=(fr:string,en:string)=>one(lang==="fr"?[fr,en]:[en,fr]);
 const [nameA,nameB]=first(point.nameFr,point.nameEn);
 const [scanA,scanB]=one(bilingual(lang,big?"scan":"scanShort")),[noAccA,noAccB]=one(bilingual(lang,"noAccount")),[phoneA,phoneB]=one(bilingual(lang,"noPhone"));
 const [qrA]=bilingual(lang,"qr"),[docA,docB]=one(bilingual(lang,"doctor")),[nurA,nurB]=one(bilingual(lang,"nurse"));
 const hospital=profile.hospitalName??"",department=only==="fr"&&point.departmentFr||point.department;
 const head=drawn?<div data-part="band" className={styles.sheetBand}>
  <p data-part="hospital" className={styles.sheetBandHospital}>{[hospital,department].filter(Boolean).join(" · ")}</p>
  <p data-part="name" className={styles.sheetBandName}>{nameA}</p>{nameB&&<p data-part="name-other" lang="fr">{nameB}</p>}
 </div>:<><div data-part="head" className={styles.sheetHead}>
  <Seal hospitalName={profile.hospitalName} city={profile.city} sealMediaType={profile.sealMediaType} sealBase64={profile.sealBase64} size={big?64:40} id={big?"poster-seal":"card-seal"}/>
  <div>{hospital&&<p data-part="hospital" className={styles.sheetHospital}>{hospital}</p>}{department&&<p data-part="department" className={styles.sheetMuted}>{department}</p>}</div>
 </div><p data-part="name" className={styles.sheetName}>{nameA}</p>{nameB&&<p data-part="name-other">{nameB}</p>}</>;
 const cellIcon={block:Building2,floor:Layers,door:DoorOpen} as const;
 const place=cells.length>0&&<div data-part="place" className={styles.sheetPlace}>{cells.map(c=>{const I=cellIcon[c.key];return <div key={c.key}>
  <span data-part="place-label" className={styles.sheetMuted}>{drawn&&<><I aria-hidden="true"/> </>}{only?c[only]:lang==="fr"?c.fr+" · "+c.en:c.en+" · "+c.fr}</span>
  <span data-part="place-value" data-floor={c.key==="floor"||undefined} className={styles.sheetValue}>{only==="fr"&&c.valueFr?c.valueFr:c.value}{drawn&&!only&&c.valueFr&&<small data-part="place-value-fr" lang="fr">{c.valueFr}</small>}</span></div>;})}</div>;
 /** The drawn sheets pad everything under the band; the other sheets keep their flat order. */
 const body=(children:ReactNode)=>drawn?<div data-part="body" className={styles.sheetBody}>{children}</div>:<Fragment>{children}</Fragment>;

 if(big)return <div data-sheet="poster" data-drawn={drawn||undefined} className={styles.sheet} lang={lang}>
  {head}
  {body(<>{place}
  <div data-part="qr-row" className={styles.sheetQrRow}><img data-part="qr" className={styles.qr} src={qrImage} alt={qrA} width="220" height="220"/>
   <div><p data-part="scan" className={styles.sheetScan}>{scanA}</p>{scanB&&<p data-part="scan-other">{scanB}</p>}<p data-part="note" className={styles.sheetMuted}>{join(noAccA,noAccB)}</p></div></div></>)}
  <div data-part="foot" className={styles.sheetFoot}><p>{phoneA}</p>{phoneB&&<p>{phoneB}</p>}</div>
  {!drawn&&<p data-part="address" className={styles.sheetMuted}>{[profile.address,profile.city,profile.phone].filter(Boolean).join(" · ")}{point.code?" · "+point.code:""}</p>}
 </div>;
 return <div data-sheet="card" data-drawn={drawn||undefined} className={styles.sheet} data-small lang={lang}>
  {head}
  {body(<>{place}
  <div data-part="qr-row" className={styles.sheetQrRow} data-row><img data-part="qr" className={styles.qrSmall} src={qrImage} alt={qrA} width="120" height="120"/>
   <div><p data-part="scan" className={styles.sheetScan}>{scanA}</p>{scanB&&<p data-part="scan-other">{scanB}</p>}</div></div>
  {(team.doctor||team.nurse)&&<div data-part="team" className={styles.sheetTeam}>
   {team.doctor&&<p>{drawn&&<><Stethoscope aria-hidden="true"/> </>}<span className={styles.sheetMuted}>{join(docA,docB)}:</span> <strong>{team.doctor}</strong></p>}
   {team.nurse&&<p>{drawn&&<><UserRound aria-hidden="true"/> </>}<span className={styles.sheetMuted}>{join(nurA,nurB)}:</span> <strong>{team.nurse}</strong></p>}
  </div>}</>)}
 </div>;
}

/** The sheet as a paper of the print engine: one page of its real size (A4 poster, A5 with the door card), in both languages or in one, without the
 * letterhead. Call it from a button or a timer, never while drawing. */
export function pointPaper(x:Omit<SheetProps,"only">):PrintDoc{
 const poster=x.kind==="poster",sheet=(only?:PosterLang)=>'<div class="mp-point">'+htmlFrom(<PointSheet {...x} only={only}/>)+"</div>";
 return {kind:"label",bare:true,bilingual:true,paper:poster?"A4":"A5",label:poster?{width:210,height:297}:{width:148,height:210},file:(poster?"poster-":"door-card-")+x.point.code,
  title:poster?{en:"Check-in wall poster",fr:"Affiche d’enregistrement"}:{en:"Door card",fr:"Carte de porte"},
  sections:[{type:"drawing",html:{both:sheet(),en:sheet("en"),fr:sheet("fr")},css:sheetCss(x.kind)}],
  record:{kind:poster?"CHECKIN_POSTER":"DOOR_CARD",ref:"point:"+x.point.pointId,title:poster?"Affiche d’enregistrement / Check-in wall poster":"Carte de porte / Door card"}};
}
/** What the reader should know before printing: the hospital's name or the door is not set. */
export function pointHint(point:PosterPoint,door:string|null|undefined,profile:Profile,lang:PosterLang):string|undefined{
 return [profile.hospitalName?"":TEXT[lang].noName,placeCells(point,door).some(c=>c.key==="door")?"":TEXT[lang].noDoor].filter(Boolean).join(" ")||undefined;
}

/** Both printouts of a check-in point on the administrator's page, each with its print button. */
export function PointPosters({point,door,qrImage,lang}:{point:Point;door:string|null|undefined;qrImage:string;lang:PosterLang}){
 const t=TEXT[lang],profile=useFacilityProfile().values;
 const figure=(kind:"poster"|"card",name:string,button:string)=><figure className={styles.sheetFigure}>
  <figcaption>{name}</figcaption>
  <PointSheet kind={kind} point={point} door={door} qrImage={qrImage} lang={lang} profile={profile}/>
  <button type="button" className={kind==="card"?"secondary":undefined} aria-haspopup="dialog" onClick={()=>printDocument(pointPaper({kind,point,door,qrImage,lang,profile}),lang)}><Printer aria-hidden="true"/>{button}</button>
 </figure>;
 return <div className={styles.sheets}>
  {!profile.hospitalName&&<p role="status">{t.noName}</p>}
  {!placeCells(point,door).some(c=>c.key==="door")&&<p role="status">{t.noDoor}</p>}
  {figure("poster",t.poster,t.printPoster)}
  {figure("card",t.card,t.printCard)}
 </div>;
}
