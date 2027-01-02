"use client";
/** Reads the choices a setting takes from another service, and says why when they cannot be offered. */
import {RefreshCw} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {stateLabel} from "../../lib/clinical/server-message";
import {choicesIn,type Choice,type ChoicesFrom} from "../../lib/facility-configuration/setting-choices";
import {roleName} from "../../lib/notifications/role-names";
import type {Locale} from "./text";
import styles from "./facility-configuration.module.css";

type State="loading"|"ready"|"denied"|"failed"|"offline";
export type Choices={state:State;options:Choice[];/** The English and the French name of an entry, for a row that keeps both. */names:(value:string)=>[string,string]|null;/** The words of a stored value, also of one that is no longer offered or could not be looked up. */say:(value:string)=>string;retry:()=>void};
const TEXT={
 en:{loading:"Reading the list…",denied:"Your role may not see the list to choose from.",failed:"The list to choose from could not be read.",offline:"This device is offline: the list could not be read.",empty:"There is nothing to choose yet.",gone:"No longer in the list",noName:"Name not available",none:"None",retry:"Try again"},
 fr:{loading:"Lecture de la liste…",denied:"Votre rôle ne permet pas de voir la liste de choix.",failed:"La liste de choix n’a pas pu être lue.",offline:"Cet appareil est hors ligne : la liste n’a pas pu être lue.",empty:"Il n’y a encore rien à choisir.",gone:"N’est plus dans la liste",noName:"Nom non disponible",none:"Aucun",retry:"Réessayer"}};
/** The choices behind `from`, or null when the setting names no address. Read again when the address or the language changes. */
export function useChoices(from:ChoicesFrom|undefined,locale:Locale):Choices|null{
 const t=TEXT[locale],path=from?.path;
 const [read,setRead]=useState<{state:State;path?:string;data?:unknown}>({state:"loading"});
 const [turn,setTurn]=useState(0);
 useEffect(()=>{
  if(!path)return;
  let left=false;
  void (async()=>{
   let next:{state:State;path:string;data?:unknown};
   try{
    const res=await fetch(path,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
    next=res.ok?{state:"ready",path,data:await res.json()}:{state:res.status===401||res.status===403?"denied":"failed",path};
   }catch{next={state:navigator.onLine===false?"offline":"failed",path};}
   if(!left)setRead(next);
  })();
  return ()=>{left=true;};
 },[path,turn]);
 const retry=useCallback(()=>{setRead({state:"loading"});setTurn(n=>n+1);},[]);
 if(!from)return null;
 const word=(code:string)=>from.words==="role"?roleName(code,locale):from.words==="state"?stateLabel(code,locale):code;
 const found=read.state==="ready"&&read.path===path?choicesIn(read.data,from,locale,word):null;
 const state=read.path!==path?"loading":read.state==="ready"&&!found?"failed":read.state,options=found??[];
 const say=(value:string)=>value===""?(locale==="fr"?from.emptyFr:from.emptyEn)??t.none:options.find(o=>o.value===value)?.label??(from.words?word(value):state==="loading"?t.loading:state==="ready"?t.gone:t.noName);
 const names=(value:string):[string,string]|null=>{
  const [en,fr]=(["en","fr"] as const).map(l=>(state==="ready"?choicesIn(read.data,from,l,word):null)?.find(o=>o.value===value)?.label);
  return en&&fr?[en,fr]:null;
 };
 return {state,options,names,say,retry};
}
/** The words of a stored value for a paper, from the answer of `from.path`; undefined when that list could not be read. */
export function choiceWords(from:ChoicesFrom,answer:unknown,value:string,locale:Locale):string{
 const t=TEXT[locale],word=(code:string)=>from.words==="role"?roleName(code,locale):from.words==="state"?stateLabel(code,locale):code;
 if(value==="")return (locale==="fr"?from.emptyFr:from.emptyEn)??t.none;
 const list=answer===undefined?null:choicesIn(answer,from,locale,word);
 return list?.find(o=>o.value===value)?.label??(from.words?word(value):list?t.gone:t.noName);
}
/** What stands under the control while there is nothing to choose from: being read, refused, failed, offline or empty. */
export function ChoicesNote({choices,locale}:{choices:Choices;locale:Locale}){
 const t=TEXT[locale],{state,options,retry}=choices;
 if(state==="ready"&&options.length)return null;
 return <span className={styles.offer}><small role="status">{state==="ready"?t.empty:t[state]}</small>
  {(state==="failed"||state==="offline")&&<button type="button" className="button-secondary" onClick={retry}><RefreshCw aria-hidden="true"/>{t.retry}</button>}</span>;
}
