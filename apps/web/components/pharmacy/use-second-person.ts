"use client";
import {useEffect,useState} from "react";
import {bff} from "../../lib/clinical-bff";
import {secondPersonRules,TWO_PEOPLE,type SecondPersonRules} from "../../lib/pharmacy/second-person";

/** One read shared by the parts of a page, asked again after half a minute, so a change in the control panel is seen without signing in again. */
let last:{at:number;read:Promise<SecondPersonRules>}|null=null;
function readRules():Promise<SecondPersonRules>{
 if(!last||Date.now()-last.at>30_000)last={at:Date.now(),read:bff<unknown>("pharmacy","GET","second-person").then(r=>{if(!r.ok)last=null;return r.ok?secondPersonRules(r.data):TWO_PEOPLE;}).catch(()=>{last=null;return TWO_PEOPLE;})};
 return last.read;
}
/** Whether each part of the pharmacy needs a second person at this hospital. Until it is read: yes. */
export function useSecondPerson():SecondPersonRules{
 const [rules,setRules]=useState<SecondPersonRules>(TWO_PEOPLE);
 useEffect(()=>{let on=true;void readRules().then(r=>{if(on)setRules(r);});return()=>{on=false;};},[]);
 return rules;
}
