"use client";
import {PatientPicker} from "../shared-pickers/pickers";

/** The patient a privacy or audit form is about, picked by name from the shared patient picker. */
export function SubjectPicker({id,value,onChange,lang,error,label}:{id:string;value:string;onChange:(subject:string)=>void;lang:"en"|"fr";error?:string|null;label?:string}){
 const errorId=id+"-error";
 return <div className="field field-wide">
  <PatientPicker id={id} value={value} onChange={onChange} lang={lang} label={label??"Patient"} includeMerged aria-describedby={error?errorId:undefined}/>
  {error&&<span id={errorId} className="field-error" role="alert">{error}</span>}
 </div>;
}
