"use client";
/** "Print list" of a laboratory page whose rows have no printable list of their own: exactly the rows on the page, with the laboratory's own button look. */
import {PrintRowsButton} from "../drawn-support/PrintRowsButton";
import type {Cell} from "../print/print-doc";
import {useLab} from "./lab-kit";
import {pages as css} from "./lab-classes";

export function LabPrintTable({title,filters,warning,head,rows}:{title:string;/** What the page is narrowed to, said on the paper. */filters?:string[];/** The list is not whole. */warning?:string|false;head:string[];rows:Cell[][]}){
 const {lang}=useLab();
 return <PrintRowsButton lang={lang==="fr"?"fr":"en"} className={css.chip} disabled={!rows.length} make={()=>({title,filters,warnings:[warning],cols:head,rows})}/>;
}
