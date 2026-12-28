"use client";
/**
 * What a notice is about, in words. A service sends the record of a notice as a reference for the machine ("m11:critical/<id>", "activity-log:late").
 * Nobody can read that, so it is never shown. A critical laboratory result is told by the patient's hospital number and the test: the message itself
 * carries neither (privacy), so the reader's own rights decide, as on the critical results page. Who may not read it is told where to look.
 */
import {useEffect,useState} from "react";
import {cachedGetJson} from "../request-cache.mjs";
import {readNamesTogether} from "../registry/names-together";
import {patientNumber} from "../registry/patient-number.mjs";
import {plainCode} from "../dashboards/plain-code";
import {testLabel,testNameMap} from "../consultation/lab-test-names.mjs";

type Lang="en"|"fr";
type Fact={patientId:string;test:string};
const MACHINE=/^[a-z][a-z0-9_-]*:\S+$/,CRITICAL=/^m11:critical\/([0-9a-f-]{36})$/i;
const WORDS:[string,string,string][]=[
 ["m11:critical/","Open the critical results to see the patient and the test.","Ouvrez les résultats critiques pour voir le patient et l’analyse."],
 ["m11:order/","Open the laboratory order to read it.","Ouvrez la demande de laboratoire pour la lire."],
 ["m11:analyzer/","See the analysers page of the laboratory.","Voir la page des automates du laboratoire."],
 ["m16:","Open the referrals to see which one waits.","Ouvrez les orientations pour voir laquelle attend."],
 ["activity-log:","Some records are waiting to reach the activity log. Tell the technical service.","Des enregistrements attendent d’arriver au journal d’activité. Prévenez le service technique."],
];
const criticalId=(ref:string|null|undefined)=>CRITICAL.exec(ref??"")?.[1].toLowerCase()??null;

/** Words for a reference: a reference people use (a number on a paper) stays, one for the machine becomes a sentence, or nothing when it is not known. */
export function noticeRecord(ref:string|null|undefined,lang:Lang):string{
 if(!ref||!MACHINE.test(ref))return ref??"";
 const known=WORDS.find(([start])=>ref.startsWith(start));
 return known?known[lang==="fr"?2:1]:"";
}
/** The open critical results this person may read: whose, and which test. */
export function criticalFacts(body:unknown):Record<string,Fact>{
 const rows=(body as {notifications?:unknown}|null)?.notifications,facts:Record<string,Fact>={};
 for(const r of Array.isArray(rows)?rows as Record<string,unknown>[]:[]){
  const test=[r?.testName,r?.analyteName,r?.testCode].find(v=>typeof v==="string"&&v);
  if(typeof r?.notificationId==="string"&&typeof r.patientId==="string"&&test)facts[r.notificationId.toLowerCase()]={patientId:r.patientId.toLowerCase(),test:String(test)};
 }
 return facts;
}
/** "Patient SPH-0000123 · Potassium"; the test alone while the number is not known. The laboratory sends the test as a code: the hospital's own test list
 * gives its name, and a test that is not listed there keeps its code. */
export const criticalWords=(fact:Fact,number:string,lang:Lang,names:Record<string,string>={})=>[number&&"Patient "+number,plainCode(testLabel(fact.test,names),lang)].filter(Boolean).join(" · ");

/** The words of each reference on the page. The laboratory is asked only while `on`, and only when a critical result is among them. */
export function useNoticeRecords(refs:readonly (string|null|undefined)[],lang:Lang,on=true):(ref:string|null|undefined)=>string{
 const wanted=on?[...new Set(refs.map(criticalId).filter(Boolean))].sort().join(","):"";
 const [facts,setFacts]=useState<Record<string,Fact>>({}),[names,setNames]=useState<Record<string,string>>({}),[,numbered]=useState(0);
 useEffect(()=>{
  if(!wanted)return;
  const stop=new AbortController();
  void (async()=>{
   try{
    const r=await cachedGetJson("/api/lab/proxy/critical/open",{ttlMs:0,sameMoment:true,signal:stop.signal});
    if(stop.signal.aborted||r.status!==200)return;
    const all=criticalFacts(r.body),mine=Object.fromEntries(wanted.split(",").filter(id=>all[id]).map(id=>[id,all[id]]));
    setFacts(mine);
    // Read beside the patients' numbers and never waited for: without the list the code stays.
    if(Object.keys(mine).length)void cachedGetJson("/api/lab/proxy/config/TEST",{signal:stop.signal}).then(l=>{
     if(!stop.signal.aborted&&l.status===200)setNames(testNameMap((l.body as {versions?:unknown}|null)?.versions));}).catch(()=>{/* the code stays */});
    const ids=Object.values(mine).map(f=>f.patientId);
    if(ids.length)await readNamesTogether(ids,()=>{if(!stop.signal.aborted)numbered(n=>n+1);},{signal:stop.signal,ttlMs:30_000});
   }catch{/* not read: the sentence says where to look */}
  })();
  return()=>stop.abort();
 },[wanted]);
 return ref=>{const fact=facts[criticalId(ref)??""];return fact?criticalWords(fact,patientNumber(fact.patientId),lang,names):noticeRecord(ref,lang);};
}
