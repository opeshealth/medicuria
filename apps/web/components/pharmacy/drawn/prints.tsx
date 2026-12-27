"use client";
/**
 * The pharmacy documents of the owner's drawing (5-pharmacy.html preview()) in the one print preview (components/print): label, receipt, reports, lists and
 * forms from the rows of prints-data.ts. The language is chosen in the preview. A second print of the same paper in one session says DUPLICATA.
 */
import {useMemo,useState} from "react";
import {PrintPreview} from "../../print/PrintPreview";
import type {PrintDoc} from "../../print/print-doc";
import {pharmacyDoc} from "./prints-doc";
import {docRecord,type DocData,type DocId} from "./prints-data";
import {facilityToday,showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {useExpiryWarningDays} from "../../../lib/pharmacy/expiry-warning";
import {colleague,useStaffNames} from "../../notes/use-staff-names";

/** How often each paper was printed in this session, by docRecord. */
const copies=new Map<string,number>();

/** Preview and print of a pharmacy paper. Every print is recorded, and a second one is marked as a copy. */
export function DocPreview({docId,lang,data:given,onClose}:{docId:DocId;lang:"en"|"fr";data:DocData;onClose:()=>void}){
 useFacilityProfile();const staff=useStaffNames(),soonDays=useExpiryWarningDays();
 // Every paper: today at the hospital, moments on the hospital's clock, and staff by name (a short reference while the name cannot be read).
 const data:DocData={...given,today:facilityToday()||given.today,soonDays,clock:(v,part)=>{try{return showTime(String(v),{part,zone:true});}catch{return String(v);}},
  staff:id=>colleague(staff,String(id))?.displayName??""};
 const [,redraw]=useState(0);
 const key=docId+"|"+docRecord(docId,data)+"|"+(docId==="shelf"?String(data.batch?.locationCode??""):"");
 // The pages hand the rows over anew at each drawing: the paper is laid out again only when its words changed.
 const said=JSON.stringify(pharmacyDoc(docId,data,copies.get(key)??0)),doc=useMemo(()=>JSON.parse(said) as PrintDoc,[said]);
 return <PrintPreview doc={doc} lang={lang} onClose={onClose} onPrinted={()=>{copies.set(key,(copies.get(key)??0)+1);redraw(n=>n+1);}}/>;
}
