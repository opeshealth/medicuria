"use client";
import {Printer,RotateCw} from "lucide-react";
import {useEffect,useState} from "react";
import {DualPreview} from "../drawn-support/DualPreview";
import {call} from "../../lib/nutrition/client";
import {fmtTime,useNutrition,useStaffLabel} from "./ui";

/**
 * PA-15 / R-W6-02: the diet order (HT-REH-001) and tray verification (HT-REH-002) print models. The templates are not approved, so the
 * service marks every model SAMPLE_ONLY and not issuable; this preview says so on screen and on paper. It never issues a document.
 */
type Field={label:string;value:unknown;source:string};
type Model={templateId:string;templateName:string;issuable:boolean;watermark:string;blockers:string[];sections:{id:string;heading:string;fields:Field[]}[]};
const TEXT={
 en:{open:"Sample print preview",print:"Print sample",loading:"Loading the print data…",failed:"The print data could not be read.",retry:"Try again",
  sample:"SAMPLE ONLY — the template is not approved, so this is not an issued document and must not be filed as one.",notHeld:"Not held by the nutrition service",yes:"Yes",no:"No",
  blockers:"Why it cannot be issued"},
 fr:{open:"Aperçu d'impression (exemple)",print:"Imprimer l'exemple",loading:"Chargement des données d'impression…",failed:"Les données d'impression n'ont pas pu être lues.",retry:"Réessayer",
  sample:"EXEMPLE UNIQUEMENT — le modèle n'est pas approuvé : ce n'est pas un document délivré et il ne doit pas être classé comme tel.",notHeld:"Non détenu par le service de nutrition",yes:"Oui",no:"Non",
  blockers:"Pourquoi il ne peut pas être délivré"}
} as const;
/** French for the fixed headings and labels of the two models; anything else is shown as sent. */
const FR:Record<string,string>={"Therapeutic diet order":"Prescription diététique thérapeutique","Meal distribution and tray verification":"Distribution des repas et vérification des plateaux",
 Diet:"Régime",Safety:"Sécurité",Delivery:"Distribution",Meal:"Repas",Verification:"Vérification","Approved diet code":"Code de régime approuvé","Indication and duration":"Indication et durée",
 "Allergy and swallowing assessment":"Allergies et évaluation de la déglutition","Religious/cultural preferences":"Préférences religieuses ou culturelles","Kitchen notification and clinician":"Notification à la cuisine et clinicien",
 "Date and ward":"Date et service","Prescribed diet":"Régime prescrit","Patient and tray matching":"Correspondance patient et plateau",Restrictions:"Restrictions",Time:"Heure","Staff and unserved tray":"Personnel et plateau non servi"};
const STAFF_KEYS=/(By|Id)$/;

/** The printed page of a diet order or a tray, read from the nutrition service only when it is opened. */
export function NutritionPrintPreview({kind,id}:{kind:"orders"|"trays";id:string}){
 const {lang}=useNutrition();const t=TEXT[lang==="fr"?"fr":"en"];const staff=useStaffLabel();
 const [open,setOpen]=useState(false),[model,setModel]=useState<Model|null>(null),[failed,setFailed]=useState(false),[turn,setTurn]=useState(0);
 useEffect(()=>{
  if(!open)return;
  const control=new AbortController();setFailed(false);setModel(null);
  void call<Model>("GET",`print/${kind}/${id}`,{signal:control.signal}).then(r=>{if(control.signal.aborted)return;if(r.ok)setModel(r.data);else setFailed(true);});
  return()=>control.abort();
 },[open,kind,id,turn]);
 const words=(text:string)=>lang==="fr"?FR[text]??text:text;
 const show=(key:string,v:unknown):string=>{
  if(v===null||v===undefined||v==="")return "—";
  if(typeof v==="boolean")return v?t.yes:t.no;
  if(Array.isArray(v))return v.length?v.map(x=>show(key,x)).join(", "):"—";
  if(typeof v==="string"&&STAFF_KEYS.test(key)&&/^[0-9a-f-]{36}$/i.test(v))return staff(v);
  if(typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T/.test(v))return fmtTime(lang,v);
  if(typeof v==="string"&&/^[A-Z][A-Z0-9_]+$/.test(v))return v.charAt(0)+v.slice(1).toLowerCase().replaceAll("_"," ");
  return String(v);
 };
 const value=(f:Field):string=>f.value===null||f.value===undefined?t.notHeld
  :typeof f.value==="object"&&!Array.isArray(f.value)?Object.entries(f.value as Record<string,unknown>).map(([k,v])=>show(k,v)).filter(x=>x!=="—").join(" · ")||"—"
  :show("",f.value);
 const sections=model?model.sections.map(s=>({heading:words(s.heading),rows:s.fields.map(f=>{const v=value(f);return [words(f.label),v==="\u2014"?null:v] as [string,string|null];})})):[];
 const content=open&&model?{title:words(model.templateName),sections,warning:t.sample+(model.blockers.length?" "+t.blockers+": "+model.blockers.length+".":"")}:null;
 return <>
  <button type="button" className="button-secondary" aria-haspopup="dialog" onClick={()=>setOpen(true)}><Printer aria-hidden="true"/>{t.open}</button>
  {open&&!model&&!failed&&<p role="status">{t.loading}</p>}
  {open&&failed&&<p role="alert">{t.failed} <button type="button" onClick={()=>setTurn(n=>n+1)}><RotateCw aria-hidden="true"/>{t.retry}</button></p>}
  <DualPreview content={content} lang={lang==="fr"?"fr":"en"} onClose={()=>{setOpen(false);setModel(null);}}/>
 </>;
}