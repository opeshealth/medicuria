"use client";
import {useState} from "react";
import {FacilityDateTimeInput,facilityNowInput} from "../dashboards/kit";
import {nextListStart} from "../../lib/surgery-and-theatre/list-start";
import {useM14Setting} from "./cssd-data";

/** Start of an operation. When `offered`, it begins on the next list start of the hospital (setting theatre_list_start_minutes); anyone may change it. */
export function ListStartInput({name,label,lang,offered,required=true}:{name:string;label:string;lang:"en"|"fr";offered:boolean;required?:boolean}){
 const minutes=useM14Setting<number>("theatre_list_start_minutes");
 const [own,setOwn]=useState<string|null>(null);
 return <FacilityDateTimeInput name={name} label={label} lang={lang} required={required} value={own??(offered&&minutes!==null?nextListStart(facilityNowInput(),minutes):"")} onChange={setOwn}/>;
}
