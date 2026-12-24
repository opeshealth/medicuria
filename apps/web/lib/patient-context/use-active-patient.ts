/**
 * React hook that holds the patient and visit a screen works on, taken over from the page the person came from.
 * Wait for `seeded` before drawing the patient bar: otherwise the wrong or an empty patient shows for a moment.
 */
"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {takeActivePatient,type ActivePatient,type ActivePatientSeed} from "./active-patient.ts";

export type PatientVisitChoice={patient:string;encounter:string};
export type UseActivePatient=ActivePatient&{
 /** False until the hand-over has been read; render the patient bar only after it, so a handed-over patient never flashes the picker. */
 seeded:boolean;
 /** The user chose another patient or visit ("Change patient"); the result is no longer a hand-over. */
 setVisit:(next:PatientVisitChoice)=>void;
 clear:()=>void;
};

const EMPTY:ActivePatient={patient:"",encounter:"",handed:false};

/**
 * The patient the screen works on. Reads the hand-over once on mount (see active-patient.ts), then follows the user's own choices.
 * `seed` runs once, before the generic hand-over is read: pass the screen's own module hand-over there (for example the M08 order patient).
 */
export function useActivePatient(options:{seed?:()=>ActivePatientSeed}={}):UseActivePatient{
 const seed=useRef(options.seed);
 const [state,setState]=useState<ActivePatient>(EMPTY);
 const [seeded,setSeeded]=useState(false);
 useEffect(()=>{
  const taken=takeActivePatient(seed.current?.());
  if(taken)setState(taken);
  setSeeded(true);
 },[]);
 const setVisit=useCallback((next:PatientVisitChoice)=>setState(previous=>{
  const patient=typeof next.patient==="string"?next.patient.toLowerCase():"",encounter=typeof next.encounter==="string"?next.encounter.toLowerCase():"";
  if(previous.patient===patient&&previous.encounter===encounter)return previous;
  // The same patient with another visit keeps the hand-over's triage reference; another patient drops everything that came with the first.
  return previous.patient===patient&&patient?{...previous,encounter,note:undefined}:{patient,encounter,handed:false};
 }),[]);
 const clear=useCallback(()=>setState(EMPTY),[]);
 return {...state,seeded,setVisit,clear};
}
