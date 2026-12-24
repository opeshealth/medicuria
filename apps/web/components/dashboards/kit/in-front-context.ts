"use client";
/** Context between InFrontDialog and the forms and controls inside it, kept in its own file so that either side can use it without importing the other. */
import {createContext,useContext} from "react";

/** A yes/no question asked inside the open dialog (an inline bar, never a second modal: v2.2 "no stacked modal"). */
export type InFrontQuestion={title?:string;message:string;patientName?:string;confirmLabel?:string;cancelLabel?:string;tone?:"primary"|"danger"};
/** What an open InFrontDialog offers the content inside it. confirm is present only inside a dialog. */
export type InFrontCtx={close:()=>void;markSaved:()=>void;confirm?:(q:InFrontQuestion)=>Promise<boolean>};
export const InFrontContext=createContext<InFrontCtx>({close:()=>{},markSaved:()=>{}});
/** Inside an InFrontDialog: ask a question in the dialog itself. Outside one: null, so the caller keeps its usual confirmation. */
export function useInFrontConfirm(){return useContext(InFrontContext).confirm??null;}
