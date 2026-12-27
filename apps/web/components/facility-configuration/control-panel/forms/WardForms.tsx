"use client";
/** Wards: number, floor, wing and hours between rounds of the ward chosen (m04.ward*). The rules for late tasks are the nursing task rules (m10.taskPolicies). */
import {useState} from "react";
import {WardSetupPanel} from "../../../beds/WardSetupPanel";
import {WardPicker} from "../../../shared-pickers/pickers";
import {words} from "../parts";
import {formStyles as styles,type FormProps} from "./patient-parts";

const nothing=async()=>{};
export function WardSetup({locale}:FormProps){
 const tr=words(locale),[ward,setWard]=useState("");
 return <div className="form-stack">
  <WardPicker id="cp-ward" lang={locale} label={tr("Ward","Service")} value={ward} onChange={setWard}/>
  {ward?<WardSetupPanel key={ward} lang={locale} ward={ward} onChanged={nothing}/>:<p className={styles.note}>{tr("Choose the ward to set up.","Choisissez le service à paramétrer.")}</p>}
 </div>;
}
