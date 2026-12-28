"use client";
/**
 * The one patient search of the cashier, billing and insurance pages: by name, phone number or the short record number, in the registry search the
 * other office jobs use. An answer to earlier words is dropped; `pick` names the list field after its search, so an earlier choice is never sent
 * for a newer one. The server decides who may search: a refusal is said as a refusal.
 * The patients found show under the box while it is typed (after a short pause, from two letters): Down or Up moves, Enter chooses. The list
 * field under it stays as the second way, and shows the patient chosen.
 */
import {useEffect,useMemo,useRef,useState} from "react";
import {LIVE_SEARCH_WAIT_MS,liveSearch} from "../../../lib/registry/live-search.ts";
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
 const runs=useRef(0);
 // Search while typing: one search at a time, the one before it cancelled, a late answer never shown under newer words.
 const live=useMemo(()=>liveSearch((q:{body:Record<string,string>;run:number})=>bff<{items?:{patientId?:string;identityStatus?:string}[]}>("registry","POST","search",{body:q.body}),{
  searching:()=>{},
  answer:(r,q)=>setFound({...searchState(r),run:q.run}),
  failed:q=>setFound({state:"failed",ids:[],run:q.run})
 }),[]);
 useEffect(()=>()=>live.cancel(),[live]);
 const names=usePatientNames(found.ids);
 const search=(raw:string)=>{const run=++runs.current,body=patientSearchBody(raw);
  // A job known not to hold the right is told so at once; nothing is asked that can only be refused.
  if(!body||!may){live.type(null);setFound({state:body?"denied":"idle",ids:[],run});return;}
  setFound({state:"busy",ids:[],run});
  live.type({body,run},LIVE_SEARCH_WAIT_MS);};
 const {state,ids}=found,pick="pid"+found.run,options=ids.map(x=>({v:x,l:names(x)}));
 const fields:Field[]=[{k:"p",label:w("Patient name or number"),type:"text",pick:{k:pick,options,busy:state==="busy"}},
  ...(options.length?[{k:pick,label:w("Patient"),type:"select" as const,options,def:options.length===1?options[0].v:undefined}]:[])];
 const say=state==="idle"||state==="busy"?"":state==="done"?ids.length?"":SEARCH_WORDS.none:SEARCH_WORDS[state];
 return {search,pick,options,fields,note:say?<Note tone="warn">{w(say)}</Note>:null,clear:()=>{live.cancel();setFound(o=>({state:"idle",ids:[],run:o.run}));}};
}
