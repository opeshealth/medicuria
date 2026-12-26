"use client";
/** The malaria doses on the vaccine record of the chosen child, shown inside the vaccination form. A record that was not read is said as such, never as "no dose". */
import {useEffect,useState} from "react";
import {RotateCw} from "lucide-react";
import {maternity,type ChildVaccines} from "../../../lib/maternity/client";
import {malariaDoses,onCard} from "../../../lib/programmes/drawn/child-vaccines.ts";
import type {Lang} from "../../../lib/programmes/drawn/logic.ts";
import {W} from "../../../lib/programmes/drawn/words";
import css from "./drawn.module.css";

const dmy=(v:string|null)=>v?v.slice(0,10).split("-").reverse().join("/"):"";
export function ChildVaccineCard({patient,dose,day,onRead,lang}:{patient:string;dose:string;day:string;onRead:(card:ChildVaccines|null)=>void;lang:Lang}){
 const w=W[lang],fr=lang==="fr",[turn,setTurn]=useState(0),[state,setState]=useState<{phase:"reading"|"ready"|"unread";card:ChildVaccines|null}>({phase:"reading",card:null});
 useEffect(()=>{
  let live=true;setState({phase:"reading",card:null});onRead(null);
  void maternity<ChildVaccines>("GET","children/"+patient+"/vaccines").then(r=>{
   if(!live)return;
   const card=r.ok&&Array.isArray(r.data?.items)?{items:r.data.items,atBirth:r.data.atBirth??[],calendar:r.data.calendar??[]}:null;
   setState({phase:card?"ready":"unread",card});onRead(card);
  });
  return()=>{live=false;};
 },[patient,turn]);// eslint-disable-line react-hooks/exhaustive-deps -- onRead only hands the answer to the form
 if(state.phase==="reading")return <p className="fnote" role="status">{w.loading}</p>;
 if(!state.card)return <p className={css.nc} role="alert">{fr?"Le carnet de vaccination de l'enfant n'a pas pu être lu. Cela ne veut pas dire qu'aucune dose n'a été donnée : vérifiez son carnet."
  :"The child's vaccine record could not be read. This does not mean that no dose was given: check the child's card."} <button type="button" className="button-secondary b" onClick={()=>setTurn(n=>n+1)}><RotateCw aria-hidden="true"/><span>{w.retry}</span></button></p>;
 const given=malariaDoses(state.card),same=onCard(state.card,dose);
 return <div role="status">
  <p className="fnote"><b>{fr?"Carnet de vaccination de l'enfant":"The child's vaccine record"}</b>{given.length?"":fr?" : aucune dose contre le paludisme notée.":": no malaria dose recorded."}</p>
  {given.map(v=><p key={v.recordId} className="fnote">{(fr?"Dose ":"Dose ")+v.doseNumber+" · "+dmy(v.givenOn)+(v.lot?" · "+(fr?"lot ":"lot ")+v.lot:"")+(v.nextDueOn?" · "+(fr?"prochaine le ":"next on ")+dmy(v.nextDueOn):"")}</p>)}
  {same&&<p className={css.nc}><b>{fr?"La dose "+same.doseNumber+" est déjà notée le "+dmy(same.givenOn)+(same.givenOn.slice(0,10)===day?". Seule la ligne du programme sera ajoutée.":". Elle ne peut pas être notée deux fois."):"Dose "+same.doseNumber+" is already recorded on "+dmy(same.givenOn)+(same.givenOn.slice(0,10)===day?". Only the programme line will be added.":". It cannot be recorded twice.")}</b></p>}
 </div>;
}
