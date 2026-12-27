"use client";
import {useEffect} from "react";
import {Printer} from "lucide-react";
import {printDocument} from "../../print/PrintPreview";
import type {M18DocId} from "../../../lib/patient-portal/documents";
import {formPaper} from "./form-paper";
import styles from "./form-frame.module.css";
/** Opens the print preview of the blank form. Opened with ?print=1 (the "Print" action of the forms list), the preview opens once on load. */
export function PrintButton({label,form}:{label:string;form:{docId:M18DocId;locale:"en"|"fr";title:string;version:string}}){
 const {docId,locale,title,version}=form,print=()=>printDocument(formPaper({docId,locale,title,version}),locale);
 useEffect(()=>{if(new URLSearchParams(window.location.search).get("print")==="1"){const id=window.setTimeout(print,300);return ()=>window.clearTimeout(id);}},[]);   // eslint-disable-line react-hooks/exhaustive-deps
 return <button type="button" className={styles.print} aria-haspopup="dialog" onClick={print}><Printer aria-hidden="true" strokeWidth={2}/>{label}</button>;
}
