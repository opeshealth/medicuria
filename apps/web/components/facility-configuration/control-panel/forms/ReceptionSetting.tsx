"use client";
/** The reception settings that are a list, edited row by row. The simple ones are controls on the page. */
import {Save} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {bff} from "../../../../lib/clinical-bff";
import {RECEPTION,fieldOf,linesOf,receptionBody,receptionValue,rowsFrom,type CodeRow} from "../../../../lib/facility-configuration/patient-forms";
import {FormActions,FormError} from "../../../dashboards/kit";
import {words} from "../parts";
import {CodeRows,Reading,ReasonField,listWords,refusedWords,registry,savedWords,useSend,type FormProps} from "./patient-parts";

type State={state:"loading"|"denied"|"failed"}|{state:"ready";data:unknown};
export function ReceptionSetting({s,locale,onSaved}:FormProps){
 const tr=words(locale),name=fieldOf(s.key),kind=RECEPTION[name];
 const [read,setRead]=useState<State>({state:"loading"});
 const [rows,setRows]=useState<CodeRow[]>([]),[bad,setBad]=useState<number|null>(null);
 const [reason,setReason]=useState(""),[error,setError]=useState(""),[done,setDone]=useState("");
 const {busy,send}=useSend();
 const load=useCallback(async()=>{
  setRead({state:"loading"});
  const r=await bff<unknown>("registry","GET","reception-settings");
  if(!r.ok){setRead({state:r.status===401||r.status===403?"denied":"failed"});return;}
  const now=receptionValue(r.data,s.key);
  if(now===undefined){setRead({state:"failed"});return;}
  setRows(rowsFrom(now));
  setRead({state:"ready",data:r.data});
 },[s.key]);
 useEffect(()=>{void load();},[load]);
 if(read.state!=="ready")return <Reading state={read.state} locale={locale} retry={()=>void load()}/>;
 const save=async()=>{
  setBad(null);setError("");setDone("");
  const made=linesOf(rows,kind);
  if("bad" in made){setBad(made.bad);setError(listWords(made.bad,locale));return;}
  const next=made.lines;
  if(!reason){setError(tr("Choose the reason.","Choisissez le motif."));return;}
  const r=await send(JSON.stringify([s.key,next,reason]),async command=>{
   const body=receptionBody(read.data,s.key,next,reason,command);
   return body?registry("reception-settings",body,command):{ok:false,status:422};
  });
  if(r.ok||r.status===409)await load();
  if(r.ok){setReason("");setDone(savedWords(locale));onSaved(false);return;}
  setError(refusedWords(r,locale));
 };
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void save();}}>
  <CodeRows rows={rows} kind={kind} bad={bad} onChange={setRows} locale={locale}/>
  <ReasonField value={reason} onChange={setReason} locale={locale}/>
  <FormError message={error||null}/>
  <p role="status" aria-live="polite">{done}</p>
  <FormActions primary={tr("Save","Enregistrer")} icon={<Save aria-hidden="true"/>} busy={busy}/>
 </form>;
}
