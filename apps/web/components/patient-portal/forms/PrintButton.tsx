"use client";
import {useEffect} from "react";
import {Printer} from "lucide-react";
import styles from "./form-frame.module.css";
/** Opens the browser print dialog (print or save as PDF). Opened with ?print=1 (the "Print" action of the forms list), it prints once on load. */
export function PrintButton({label}:{label:string}){
 useEffect(()=>{if(new URLSearchParams(window.location.search).get("print")==="1"){const id=window.setTimeout(()=>window.print(),300);return ()=>window.clearTimeout(id);}},[]);
 return <button type="button" className={styles.print} onClick={()=>window.print()}><Printer aria-hidden="true" strokeWidth={2}/>{label}</button>;
}
