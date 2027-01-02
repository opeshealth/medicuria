"use client";
/** "Print list" for a list as it stands on the page: the same rows, by the one print engine, as a plain list. The rows are made when it is pressed. */
import {Printer} from "lucide-react";
import {printDocument} from "../print/PrintPreview";
import {docFromList} from "../print/print-adapters";
import type {Cell} from "../print/print-doc";

export type PrintRows={title:string;cols:string[];rows:Cell[][];/** What the reader had chosen (a tab, a day, words searched). */filters?:(string|null|undefined|false)[];
 /** In words on the paper: the list is not whole. */warnings?:(string|null|undefined|false)[]};
const said=(x?:PrintRows["filters"])=>{const out=(x??[]).filter((v):v is string=>!!v);return out.length?out:undefined;};
export function PrintRowsButton({lang,make,disabled,className="button-secondary",label}:{lang:"en"|"fr";make:()=>PrintRows;/** Nothing read, or nothing in the list. */disabled?:boolean;className?:string;label?:string}){
 const fr=lang==="fr";
 const print=()=>{const x=make();printDocument(docFromList({title:x.title,columns:x.cols,rows:x.rows,filters:said(x.filters),record:{kind:"REGISTER_PRINT",title:x.title},more:{warnings:said(x.warnings)}}),lang);};
 return <button type="button" className={className} disabled={disabled} title={disabled?(fr?"Rien à imprimer dans cette liste pour l’instant.":"Nothing to print in this list yet."):undefined} aria-haspopup="dialog" onClick={print} data-print-rows=""><Printer aria-hidden="true"/><span>{label??(fr?"Imprimer la liste":"Print list")}</span></button>;
}
/** The words searched in a list, for the line under the title of its paper. */
export const searchedFor=(q:string,lang:"en"|"fr")=>q.trim()?(lang==="fr"?"Recherche : ":"Search: ")+q.trim():null;
