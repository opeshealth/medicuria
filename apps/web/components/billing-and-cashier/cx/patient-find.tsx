"use client";
/**
 * The one patient search of the cashier, billing and insurance pages: by name, phone number or the short record number, in the registry search the
 * other office jobs use. An answer to earlier words is dropped; `pick` names the list field after its search, so an earlier choice is never sent
 * for a newer one. The server decides who may search: a refusal is said as a refusal.
 */
import {useEffect,useRef,useState} from "react";
import {bff} from "../../../lib/clinical-bff";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {useMayRead} from "../../../lib/app-shell/viewer-access";
import {SEARCH_WORDS,patientSearchBody,searchState} from "../../../lib/billing-and-cashier/patient-find";
import type {SearchState} from "../../../lib/billing-and-cashier/patient-find";
import {Note} from "./Kit";
import type {Field} from "./Kit";
import {useW} from "./words";

export function usePatientFind(){
 const w=useW();const may=useMayRead("patientSearch");
 const [found,setFound]=useState<{state:SearchState;ids:string[];run:number}>({state:"idle",ids:[],run:0});
 const typing=useRef<{timer:ReturnType<typeof setTimeout>|null;run:number}>({timer:null,run:0});
 useEffect(()=>{const p=typing.current;return()=>{if(p.timer)clearTimeout(p.timer);p.run++;};},[]);
 const names=usePatientNames(found.ids);
 const search=(raw:string)=>{const p=typing.current;if(p.timer)clearTimeout(p.timer);const run=++p.run,body=patientSearchBody(raw);
  // A job known not to hold the right is told so at once; nothing is asked that can only be refused.
  if(!body||!may){setFound({state:body?"denied":"idle",ids:[],run});return;}
  setFound({state:"busy",ids:[],run});
  p.timer=setTimeout(()=>void bff<{items?:{patientId?:string;identityStatus?:string}[]}>("registry","POST","search",{body}).then(r=>{
   if(run===p.run)setFound({...searchState(r),run});}),300);};
 const {state,ids}=found,pick="pid"+found.run,options=ids.map(x=>({v:x,l:names(x)}));
 const fields:Field[]=[{k:"p",label:w("Patient name or number"),type:"text"},
  ...(options.length?[{k:pick,label:w("Patient"),type:"select" as const,options,def:options.length===1?options[0].v:undefined}]:[])];
 const say=state==="idle"||state==="busy"?"":state==="done"?ids.length?"":SEARCH_WORDS.none:SEARCH_WORDS[state];
 return {search,pick,options,fields,note:say?<Note tone="warn">{w(say)}</Note>:null,clear:()=>setFound(o=>({state:"idle",ids:[],run:o.run}))};
}
