"use client";
/** "Print list" of a register and "Print" of one of its records: the rows or the names and values on the screen, marked as a working copy. */
import {W,type Lang} from "../drawn-support/support-text";
import {docFromSections} from "./print-adapters";
import {printDocument} from "./PrintPreview";
import type {PrintDoc} from "./print-doc";

export type RegisterPaper={title:string;sections?:{heading:string;rows:[string,string|null|undefined][]}[];table?:{columns:string[];rows:(string|null|undefined)[][]};
 /** The filters the reader had chosen. */filters?:string[];record?:PrintDoc["record"]};
export function printRegister({filters,record={kind:"REGISTER_PRINT"},...x}:RegisterPaper,lang:Lang):void{
 printDocument(docFromSections({...x,status:W[lang].workingCopy,more:{filters,record}}),lang);
}
