"use client";
import {createElement,useEffect,useState,useSyncExternalStore,type ReactNode} from "react";
import {currentPrintRelease,subscribePrintRelease,verifyUrlOf} from "./print-release";
import {useFacilityProfile} from "../../lib/facility-profile";
import {LETTERHEAD_CSS,deskFootNode,footNode,headNode,letterheadModel,patientNode,signsNode,titleNode,watermarkNode,type DeskFootWords,type LetterheadModel,type LhNode,type Paper,type PrintLang,type TitleMeta} from "./letterhead-model";

/**
 * The universal letterhead and footer (owner's drawing 0-letterhead.html) for documents rendered by React. The markup is the same node
 * tree the frame-printed documents use (./letterhead-model.ts); the styles travel with it in one style element, so a document copied into a
 * print frame keeps them. Put PrintWatermark, PrintLetterhead and PrintFooter inside the document's paper and add the class mc-lh-paper
 * to that paper: the document's own content goes between the letterhead and the footer, unchanged.
 */
function toReact(n:LhNode,key?:number):ReactNode{
 if(!n||typeof n==="string")return n;
 const [tag,attrs,...kids]=n;
 const props:Record<string,unknown>={key};
 for(const [k,v] of Object.entries(attrs))props[k==="class"?"className":k]=v;
 return createElement(tag,props,...kids.map((c,i)=>toReact(c,i)));
}

/** Hospital identity for a print, from the M29 hospital profile and the M31 print branding of the signed-in facility. Nothing is invented. */
export function usePrintLetterhead(lang:PrintLang):LetterheadModel{
 const profile=useFacilityProfile();
 const [branding,setBranding]=useState<Record<string,unknown>>({});
 useEffect(()=>{void fetch("/api/operations/proxy/M31/print-branding",{credentials:"same-origin",cache:"no-store"})
  .then(async r=>{if(r.ok)setBranding((await r.json()).branding??{});}).catch(()=>{});},[]);
 return letterheadModel(profile,branding,lang);
}

/** The letterhead styles, once per printed document. */
export function LetterheadStyles(){return <style data-letterhead-styles="">{LETTERHEAD_CSS}</style>;}
export function PrintWatermark({model}:{model:LetterheadModel}){return toReact(watermarkNode(model));}
export function PrintLetterhead({model,paper="a4",lang}:{model:LetterheadModel;paper?:Paper;lang:PrintLang}){
 return <><LetterheadStyles/>{toReact(headNode(model,paper,lang))}</>;
}
export function PrintTitle({title,paper="a4",lang,...meta}:{title:string;paper?:Paper;lang:PrintLang}&TitleMeta){
 return toReact(titleNode(title,paper,lang,meta));
}
export function PrintPatient({rows,paper="a4",lang}:{rows:[string,string][];paper?:Paper;lang:PrintLang}){return toReact(patientNode(rows,paper,lang));}
export function PrintSigns({paper="a4",lang}:{paper?:Paper;lang:PrintLang}){return toReact(signsNode(paper,lang));}
/** The footer drawn on the reception sheets: code, printed by and copy number as text (deskFootNode). */
export function PrintDeskFooter({model,paper="a4",words,printedAt,printedBy,copyNumber,pages}:{model:LetterheadModel;paper?:Paper;words:DeskFootWords;printedAt:string;printedBy?:string|null;copyNumber?:number|null;pages?:number|null}){
 return toReact(deskFootNode(model,paper,words,{printedAt,printedBy,copyNumber,pages}));
}
export function PrintFooter({model,paper="a4",lang,printedAt,printedBy,copyNumber,checkCode,verifyUrl}:{model:LetterheadModel;paper?:Paper;lang:PrintLang;printedAt?:string|null;printedBy?:string|null;copyNumber?:number|null;checkCode?:string|null;verifyUrl?:string|null}){
 // A paper printed through printWithRelease shows the copy number and QR the release service gave, unless the caller passed its own.
 const rel=useSyncExternalStore(subscribePrintRelease,currentPrintRelease,()=>null);
 return toReact(footNode(model,paper,lang,{printedAt,printedBy,copyNumber:copyNumber??rel?.copyNumber??null,checkCode:checkCode??rel?.verificationCode??null,verifyUrl:verifyUrl??verifyUrlOf(rel)}));
}
