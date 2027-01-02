"use client";
/**
 * The document preview of the registers and records: a page gives its sections or its table, and the one print preview (components/print) shows and
 * prints them as every other paper of the hospital. Nothing is stored or issued here.
 */
import {useMemo,useState} from "react";
import {PrintPreview} from "../print/PrintPreview";
import {docFromSections} from "../print/print-adapters";
import type {PrintDoc} from "../print/print-doc";
import type {PaperSection,PaperTable} from "./print-html";
import {W,type Lang} from "./support-text";

/** doc: a paper the caller described itself. Otherwise the paper is built from the sections and the table, and marked as a working copy. */
export type PreviewContent={title:string;sections?:PaperSection[];table?:PaperTable;warning?:string|null;landscape?:boolean;doc?:PrintDoc;/** A register with facts above its table: it prints on the clean list paper. */list?:boolean};

/** The dialog. content null means closed. */
export function DualPreview({content,lang,onClose}:{content:PreviewContent|null;lang:Lang;onClose:()=>void}){
 // Many callers build the content anew at each drawing: the paper is laid out again only when its words changed.
 const key=content?JSON.stringify(content):"";
 const doc=useMemo(()=>{
  if(!key)return null;
  const x=JSON.parse(key) as PreviewContent;
  if(x.doc)return x.doc;
  const paper=docFromSections({...x,status:W[lang].workingCopy,more:{record:{kind:"REGISTER_PRINT",title:x.title}}});
  return x.list?{...paper,kind:"list" as const}:paper;
 },[key,lang]);
 return <PrintPreview doc={doc} lang={lang} onClose={onClose}/>;
}

/** A button that opens the preview of a document the caller builds when it is pressed. */
export function usePreview(lang:Lang){
 const [content,set]=useState<PreviewContent|null>(null);
 return {open:set,node:<DualPreview content={content} lang={lang} onClose={()=>set(null)}/>};
}
