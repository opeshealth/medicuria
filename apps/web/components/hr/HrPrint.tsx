"use client";
/**
 * Printed HR lists: the staff register, a roster, the swap list. They open in the one print preview (components/print). Every cell is the server's
 * record; nothing is made up.
 */
import {facilityToday,showDate} from "../../lib/facility-profile";
import {Printer} from "lucide-react";
import {useState} from "react";
import {printDocument} from "../print/PrintPreview";
import {docFromList} from "../print/print-adapters";
import type {Failure} from "../../lib/hr/client";
import {ActionError,useHr} from "./ui";

export type PrintRows=string[][]|Failure;

export function PrintListButton({title,columns,load,label,number}:{title:string;columns:string[];load:()=>Promise<PrintRows>|PrintRows;label?:string;number?:string}){
 const {t,lang}=useHr();
 const [busy,setBusy]=useState(false);const [failure,setFailure]=useState<Failure|null>(null);
 async function go(){
  if(busy)return;setBusy(true);setFailure(null);
  const got=await load();
  setBusy(false);
  if(!Array.isArray(got)){setFailure(got);return;}
  printDocument(docFromList({title,columns,rows:got,empty:t("state.empty"),record:{kind:"CONSULTATION_DOCUMENT",title},more:{number,date:showDate(facilityToday()+"T12:00:00Z",lang)}}),lang);
 }
 return <>
  <button type="button" className="button-secondary" disabled={busy} aria-haspopup="dialog" onClick={()=>void go()}><Printer aria-hidden="true"/>{label??t("pr.printList")}</button>
  <ActionError failure={failure}/>
 </>;
}
