"use client";
/** When the paper was printed, on the reader's own clock (the hospital's clock for a signed-in member of staff), as the paper itself says it. */
import {useEffect,useState} from "react";
import {showTime,useFacilityProfile} from "../../../../../../lib/facility-profile";
export function PrintedTime({at}:{at:string}){
 const profile=useFacilityProfile(),[text,setText]=useState("");
 // Written in the browser only: the server does not know the reader's time zone.
 useEffect(()=>setText(showTime(at)),[at,profile]);
 return <time dateTime={at}>{text||"…"}</time>;
}
