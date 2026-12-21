"use client";
/** The drawing's side panel (#veil and #box) for a record opened from a drawn list: Close at the top right, the title, the body. Escape closes it and focus goes back to the button that opened it. */
import {useEffect,useId,useRef,useState,type ReactNode} from "react";
import {createPortal} from "react-dom";
import {QrCode,ScanLine,X} from "lucide-react";
import {bff} from "../../../lib/clinical-bff";
import {Dw6} from "../../drawn/Dw6";
import {drawnOverrides,f,pages} from "../lab-classes";

export function SidePanel({open,onClose,title,closeLabel,children}:{open:boolean;onClose:()=>void;title:ReactNode;closeLabel:string;children:ReactNode}){
 const id=useId(),opener=useRef<Element|null>(null),close=useRef(onClose);
 close.current=onClose;
 useEffect(()=>{
  if(!open)return;
  opener.current=document.activeElement;
  const key=(e:KeyboardEvent)=>{if(e.key==="Escape")close.current();};
  window.addEventListener("keydown",key);
  return()=>{window.removeEventListener("keydown",key);if(opener.current instanceof HTMLElement)opener.current.focus();};
 },[open]);
 if(!open)return null;
 return <div className={f.veil} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div className={f.box} role="dialog" aria-modal="true" aria-labelledby={id}>
   <button type="button" className={f.close} aria-label={closeLabel} onClick={onClose} autoFocus><X aria-hidden="true"/></button>
   <h3 id={id}>{title}</h3>
   {children}
  </div></div>;
}

type Found=Record<string,unknown>;
const list=(v:unknown):Found[]=>Array.isArray(v)?v as Found[]:[];
const same=(v:unknown,wanted:string)=>typeof v==="string"&&v.toUpperCase()===wanted;
/**
 * The drawing's "Scan barcode" panel (6-laboratory.html, modal "scan"): a scanner types the number and presses Enter, or a person types it. The
 * number is looked for on the bench first, then among the latest orders; onOrder gets the order id. It reads the laboratory service itself and
 * brings the drawing's own wrapper, so the dashboard and every laboratory page can mount the same panel.
 */
export function LabScanDialog({open,lang,onClose,onOrder}:{open:boolean;lang:"en"|"fr";onClose:()=>void;onOrder:(orderId:string)=>void}){
 const [code,setCode]=useState(""),[problem,setProblem]=useState(""),[busy,setBusy]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 const say=(en:string,fr:string)=>lang==="fr"?fr:en;
 // Each opening starts empty, with the cursor in the field so a scanner can type at once.
 useEffect(()=>{if(!open)return;setCode("");setProblem("");const wait=setTimeout(()=>input.current?.focus(),0);return()=>clearTimeout(wait);},[open]);
 const find=async()=>{
  const wanted=code.trim().toUpperCase();if(!wanted||busy)return;
  setBusy(true);setProblem("");
  const bench=await bff<{specimens:Found[]}>("lab","GET","worklist");
  let order=bench.ok?list(bench.data.specimens).find(x=>same(x.accessionNo,wanted))?.orderId:undefined,read=bench.ok;
  if(!order){
   const all=await bff<{orders:Found[]}>("lab","GET","orders");
   read=read&&all.ok;
   // accessionNos: the sample numbers of the order, given by the order list (samples still to collect or to receive are not on the bench).
   if(all.ok)order=list(all.data.orders).find(o=>Array.isArray(o.accessionNos)&&o.accessionNos.some(n=>same(n,wanted)))?.orderId;
  }
  setBusy(false);
  if(typeof order==="string"&&order){onClose();onOrder(order.toLowerCase());}
  // A failed read is never shown as "no such sample".
  else setProblem(read?say("No sample with this number was found on the bench or among the latest 500 orders.","Aucun échantillon avec ce numéro n’a été trouvé sur la paillasse ni parmi les 500 dernières demandes.")
   :say("The samples could not be read. Try again in a moment.","Les échantillons n’ont pas pu être lus. Réessayez dans un instant."));
 };
 if(!open)return null;
 return createPortal(<Dw6 className={drawnOverrides.host}><div lang={lang}>
  <SidePanel open onClose={onClose} title={say("Scan barcode","Scanner le code-barres")} closeLabel={say("Close","Fermer")}>
   <div className={f.m} style={{height:200,display:"flex",alignItems:"center",justifyContent:"center",color:"var(--muted)"}}><ScanLine aria-hidden="true" style={{width:90,height:90}}/></div>
   <label htmlFor="lab-scan-code">{say("Or type the sample number","Ou saisissez le numéro de l’échantillon")}</label>
   <input id="lab-scan-code" ref={input} className={f.in} value={code} placeholder="LAB-26-104" autoComplete="off" spellCheck={false} onChange={e=>setCode(e.target.value)}
    onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void find();}}}/>
   {problem&&<p className={pages.err} role="alert">{problem}</p>}
   <div className={f.acts}><button type="button" className={pages.chip+" "+pages.chipPrimary} disabled={busy||!code.trim()} onClick={()=>void find()}><QrCode aria-hidden="true"/>{say("Find sample","Trouver l’échantillon")}</button></div>
  </SidePanel></div></Dw6>,document.body);
}
