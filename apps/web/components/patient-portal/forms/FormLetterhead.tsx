"use client";
/** Letterhead of a public blank form: the universal hospital letterhead (components/print, drawing 0-letterhead.html) with every value
 * from the hospital profile settings. A signed-in visitor gets the M29 display profile; a visitor who is not signed in gets the public
 * hospital identity (/api/public/hospital-identity: name, city, address, telephone, e-mail, seal of this deployment's hospital).
 * When neither gives a name, the form shows a ruled line for the hospital name. Nothing is typed here and nothing is invented. */
import {useEffect,useState} from "react";
import {LetterheadStyles,PrintLetterhead,usePrintLetterhead} from "../../print/Letterhead";
import {letterheadModel} from "../../print/letterhead-model";
import type {PublicIdentity} from "../../../lib/patient-portal/public-identity";
import styles from "./form-frame.module.css";

const LABEL={en:"Hospital",fr:"Hôpital"} as const;
/** Hospital name and address on a form. Without a staff session they come from the public identity of the hospital. */
export function FormLetterhead({locale}:{locale:"en"|"fr"}){
 const signedIn=usePrintLetterhead(locale);
 const [pub,setPub]=useState<PublicIdentity|null>(null);
 useEffect(()=>{let live=true;
  void fetch("/api/public/hospital-identity",{credentials:"omit",headers:{Accept:"application/json"}})
   .then(async r=>{if(r.ok&&live)setPub(await r.json() as PublicIdentity);}).catch(()=>{});
  return ()=>{live=false;};},[]);
 const model=signedIn.name?signedIn:pub?.configured&&pub.hospitalName?letterheadModel({values:{...pub}},{},locale):null;
 if(!model)return <p className={styles.blankHead}><span className={styles.label}>{LABEL[locale]}</span><span aria-hidden="true" className={styles.rule}/></p>;
 return <div className="mc-lh"><LetterheadStyles/><PrintLetterhead model={model} lang={locale}/></div>;
}
