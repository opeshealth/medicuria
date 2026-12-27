"use client";
/** The day a staff card was issued, on the reader's own clock (the hospital's clock for a signed-in member of staff), written as on the card itself. */
import {useEffect,useState} from "react";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
export function IssuedDay({at}:{at:string}){
 const profile=useFacilityProfile(),[text,setText]=useState("");
 // Written in the browser only: this public page does not know the hospital's time zone on the server.
 useEffect(()=>setText(showTime(at,{part:"date"})),[at,profile]);
 return <time dateTime={at}>{text||"…"}</time>;
}
