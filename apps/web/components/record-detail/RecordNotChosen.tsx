"use client";
/**
 * What a one-record address shows when it is opened without its record: a copied plain address, or a new tab typed by hand
 * (lib/patient-context/plain-address.ts keeps the record in the history entry of the tab it was opened in). It reads nothing and names nobody.
 */
import {StateMessage} from "./drawn-kit";
import {RecordPage,useDetailText} from "./RecordDetail";
import type {RecordKind} from "./detail-routes.mjs";

export function RecordNotChosen({kind,title}:{kind:RecordKind;title:{en:string;fr:string}}){
 const {lang}=useDetailText();
 return <RecordPage kind={kind} title={title[lang]} state={{kind:"ready"}} onRetry={()=>{/* nothing was read */}}>
  <div data-record-none><StateMessage kind="empty" lang={lang} message={lang==="fr"?"Aucun dossier n’est ouvert ici. Ouvrez-le depuis la liste.":"No record is open here. Open it from the list."}/></div>
 </RecordPage>;
}
