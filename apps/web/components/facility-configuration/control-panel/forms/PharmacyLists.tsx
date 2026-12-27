"use client";
/** Controlled medicines, reasons and checks of the pharmacy: the editor of the pharmacy's own settings page, opened in the dialog. */
import {useCallback,useState} from "react";
import {bff} from "../../../../lib/clinical-bff";
import {serverMessage} from "../../../../lib/clinical/server-message";
import {PharmacySettings} from "../../../pharmacy/PharmacySettings";
import {words} from "../parts";
import {Outcome,formStyles,send,type FormProps} from "./governed";

export function PharmacyLists({locale,onSaved}:FormProps){
 const tr=words(locale),[busy,setBusy]=useState(false),[done,setDone]=useState(""),[error,setError]=useState("");
 const get=useCallback(async<X,>(route:string):Promise<X|null>=>{
  const r=await bff<X>("pharmacy","GET",route);
  if(r.ok)return r.data;
  setError(serverMessage(r.error,locale));
  return null;
 },[locale]);
 const post=async(route:string,body:Record<string,unknown>)=>{
  setBusy(true);setDone("");setError("");
  const r=await send("/api/pharmacy/proxy/"+route,body);
  setBusy(false);
  if(!r.ok){setError(serverMessage(r.code,locale));return false;}
  setDone(tr("Saved. A proposal applies once a second person has approved it.","Enregistré. Une proposition s’applique après l’approbation d’une seconde personne."));onSaved();
  return true;
 };
 return <div className={formStyles.stack}><Outcome done={done} error={error}/><PharmacySettings lang={locale} get={get} post={post} busy={busy} setNotice={setError}/></div>;
}
