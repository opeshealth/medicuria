"use client";
import Link from "next/link";
import {Archive,FileSignature,Info} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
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
    <Link href={screenPath("M31-S04")} className="button-primary"><FileSignature className="icon-md" aria-hidden="true"/>{L("Open the Documents workstation","Ouvrir l'espace Documents")}</Link>
    <Link href={screenPath("M31-S06")} className="button-secondary"><Archive className="icon-md" aria-hidden="true"/>{L("Document archive and print","Archives et impression")}</Link>
   </p>
  </div>
 </aside>;
}
