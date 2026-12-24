"use client";
/**
 * "Still open for this patient": the tests, results and medicines the doctor should know about before signing a discharge. It only informs: the signing
 * button beside it never waits for it, and a list that could not be read says so instead of looking empty.
 */
import {useEffect,useState} from "react";
import {bff,uuid} from "../../lib/clinical-bff";
import {openOrderLines,parseOpenOrders,type OpenOrdersRead} from "../../lib/clinical/open-orders.mjs";

const TEXT={
 en:{title:"Still open for this patient",reading:"Reading open orders and results…",failed:"Open orders and results could not be read. This does not mean there are none.",none:"No open order or unread result.",note:"For information. You can sign the discharge."},
 fr:{title:"Encore en cours pour ce patient",reading:"Lecture des demandes et résultats en cours…",failed:"Les demandes et résultats en cours n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a pas.",none:"Aucune demande en cours ni résultat non lu.",note:"Pour information. Vous pouvez signer la sortie."},
} as const;

export function OpenOrdersNotice({patient,encounter,lang}:{patient:string;encounter:string;lang:"en"|"fr"}){
 const t=TEXT[lang],known=uuid.test(patient)&&uuid.test(encounter);
 const [open,setOpen]=useState<OpenOrdersRead|"reading"|"failed">("reading");
 useEffect(()=>{
  if(!known)return;
  let live=true;setOpen("reading");
  void bff<unknown>("beds","GET","open-orders/"+patient.toLowerCase()+"/"+encounter.toLowerCase())
   .then(r=>{if(live)setOpen((r.ok?parseOpenOrders(r.data,patient,encounter):null)??"failed");},()=>{if(live)setOpen("failed");});
  return()=>{live=false;};
 },[known,patient,encounter]);
 if(!known)return null;
 if(open==="reading"||open==="failed")return <p role="status">{open==="reading"?t.reading:t.failed}</p>;
 const v=openOrderLines(open,lang);
 if(v.none)return <p role="status">{t.none}</p>;
 return <section aria-label={t.title} role="status">
  <p><b>{t.title}</b></p>
  {v.lines.length>0&&<ul>{v.lines.map(x=><li key={x.key}>{x.text}</li>)}</ul>}
  {v.gaps.map(g=><p key={g}>{g}</p>)}
  <p><small>{t.note}</small></p>
 </section>;
}
