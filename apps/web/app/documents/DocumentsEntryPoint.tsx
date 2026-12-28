"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {Archive,FilePlus2,FileSignature,Info} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {pressFor,pressHref} from "../../components/drawn-support/one-press";
import {useCapabilities} from "../../components/ui/ActionButton";
import {inUse,recordItems,templateName} from "../../lib/forms-and-documents/published-templates";
import styles from "./documents-entry-point.module.css";

/**
 * W8-11: the documents workstation is the single place where hospital documents are produced, signed, archived and printed.
 * Template libraries only show blank samples and point here; they never issue a document themselves.
 */
export function DocumentsEntryPoint({lang}:{lang:"en"|"fr"}){
 const L=(en:string,fr:string)=>lang==="fr"?fr:en;
 return <aside className={styles.entry} aria-labelledby="documents-entry-title">
  <Info className="icon-md" aria-hidden="true"/>
  <div>
   <h2 id="documents-entry-title">{L("Issue documents in the Documents workstation","Délivrer les documents dans l'espace Documents")}</h2>
   <p>{L("This page only shows blank templates. To produce, sign, amend, archive or print a real document, use the Documents workstation.","Cette page ne présente que des modèles vierges. Pour produire, signer, modifier, archiver ou imprimer un document réel, utilisez l'espace Documents.")}</p>
   <p className={styles.links}>
    <Link href={pressHref(WRITE)} className="button-primary"><FilePlus2 className="icon-md" aria-hidden="true"/>{L("New document","Nouveau document")}</Link>
    <Link href={screenPath("M31-S04")} className="button-secondary"><FileSignature className="icon-md" aria-hidden="true"/>{L("Open the Documents workstation","Ouvrir l'espace Documents")}</Link>
    <Link href={screenPath("M31-S06")} className="button-secondary"><Archive className="icon-md" aria-hidden="true"/>{L("Document archive and print","Archives et impression")}</Link>
   </p>
   <Kinds lang={lang}/>
  </div>
 </aside>;
}
/** Where a document is written: the patient, the kind of document and the language are chosen there. */
const WRITE="/workforce/records/document-workbench";
/** The kinds of document this hospital uses, each opening the form with that kind chosen. Read only for a job that may write documents. */
function Kinds({lang}:{lang:"en"|"fr"}){
 const {can}=useCapabilities("operations",["m31:create"]),may=can("m31:create")===true;
 const [kinds,setKinds]=useState<string[]|null|undefined>(undefined);
 useEffect(()=>{
  if(!may)return;
  let live=true;
  void recordItems(async path=>{const r=await fetch("/api/operations/proxy/"+path,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});return r.ok?r.json():null;})
   .then(x=>{if(live)setKinds(x&&inUse(x,"TEMPLATE").map(t=>String(t.fields.title??"")).filter(Boolean));},()=>{if(live)setKinds(null);});
  return()=>{live=false;};
 },[may]);
 if(!may||kinds===undefined)return null;
 if(kinds===null)return <p role="status">{lang==="fr"?"Les documents que cet hôpital délivre n’ont pas pu être lus.":"The documents this hospital issues could not be read."}</p>;
 if(!kinds.length)return <p role="status">{lang==="fr"?"Aucun modèle n’est encore publié. L’administrateur les publie dans Modèles de documents.":"No template is published yet. The administrator publishes them in Document templates."}</p>;
 return <><p>{lang==="fr"?"Choisissez le document à établir :":"Choose the document to issue:"}</p>
  <p className={styles.links}>{kinds.map(k=><Link key={k} href={pressFor(WRITE,k)} className="button-secondary"><FilePlus2 className="icon-md" aria-hidden="true"/>{templateName(k,lang)}</Link>)}</p></>;
}
