"use client";
/** Which jobs answer each urgent alert, and which are told when nobody answers: the form of the notifications page. */
import {useState} from "react";
import {AlertCover} from "../../../notifications/AlertCover";
import {api} from "../../../notifications/NotificationWorkbench";
import {Unread,useRead,type FormProps} from "./governed";

/** The form saves against the number of the version it started from, so that number is read first. */
export function AlertJobs({locale,onSaved}:FormProps){
 const {answer,load}=useRead<{revision:number}>("/api/operations/proxy/connectors/M37/settings/alert-cover");
 const [saved,setSaved]=useState<number|null>(null);
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 return <AlertCover api={api} lang={locale} revision={saved??answer.data.revision} onRevision={n=>{setSaved(n);onSaved();}}/>;
}
