"use client";
/** The identity documents the hospital accepts (m01.identityProof.documentTypes), each with a name in both languages. The other values of the same settings are
 * controls on the page itself. */
import {Save} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {bff} from "../../../../lib/clinical-bff";
import {linesOf,proofBody,rowsFrom,type CodeRow} from "../../../../lib/facility-configuration/patient-forms";
import {FormActions,FormError} from "../../../dashboards/kit";
import {words} from "../parts";
import {CodeRows,Reading,ReasonField,listWords,refusedWords,registry,savedWords,useSend,type FormProps} from "./patient-parts";

type State={state:"loading"|"denied"|"failed"}|{state:"ready";data:Record<string,unknown>};
export function IdentityDocuments({locale,onSaved}:FormProps){
 const tr=words(locale);
 const [read,setRead]=useState<State>({state:"loading"});
 const [rows,setRows]=useState<CodeRow[]>([]),[bad,setBad]=useState<number|null>(null);
 const [reason,setReason]=useState(""),[error,setError]=useState(""),[done,setDone]=useState("");
 const {busy,send}=useSend();
 const load=useCallback(async()=>{
  setRead({state:"loading"});
  const r=await bff<Record<string,unknown>>("registry","GET","identity-proof-settings");
  if(!r.ok){setRead({state:r.status===401||r.status===403?"denied":"failed"});return;}
  const now=r.data.documentTypes;
  if(typeof now!=="string"){setRead({state:"failed"});return;}
  setRows(rowsFrom(now));
  setRead({state:"ready",data:r.data});
 },[]);
 useEffect(()=>{void load();},[load]);
 if(read.state!=="ready")return <Reading state={read.state} locale={locale} retry={()=>void load()}/>;
 const save=async()=>{
  setBad(null);setError("");setDone("");
  const made=linesOf(rows,"code");
  if("bad" in made){setBad(made.bad);setError(listWords(made.bad,locale));return;}
  if(!reason){setError(tr("Choose the reason.","Choisissez le motif."));return;}
  const r=await send(JSON.stringify([made.lines,reason]),async command=>{
   const body=proofBody(read.data,"documentTypes",made.lines,reason,command);
   return body?registry("identity-proof-settings",body,command):{ok:false,status:422};
  });
  if(r.ok||r.status===409)await load();
  if(r.ok){setReason("");setDone(savedWords(locale));onSaved(false);return;}
  setError(refusedWords(r,locale));
 };
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void save();}}>
  <CodeRows rows={rows} kind="code" bad={bad} onChange={setRows} locale={locale}/>
  <ReasonField value={reason} onChange={setReason} locale={locale}/>
  <FormError message={error||null}/>
  <p role="status" aria-live="polite">{done}</p>
  <FormActions primary={tr("Save","Enregistrer")} icon={<Save aria-hidden="true"/>} busy={busy}/>
 </form>;
}
