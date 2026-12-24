"use client";
/** The drawn record page: way back, head with its state and actions, Details, Attachments and History (added to, never edited). */
import type {ReactNode} from "react";
import {Btn,Card,Crumb,Empty,Head,Kv} from "./portal-kit";
import type {Ctx} from "./portal-core";

export type Detail=[string,string];
/** Common page of one record in the portal: way back, title, state, details and history. */
export function RecordFrame({c,backLabel,onBack,id,title,icon,status,actions,details,extra,history}:{c:Ctx;backLabel:string;onBack:()=>void;id:string;title:string;icon:string;status?:ReactNode;actions?:ReactNode;
 details:Detail[];extra?:ReactNode;history:ReactNode}){
 const x=c.x;
 return <>
  <Crumb label={backLabel} id={id} onBack={onBack}/>
  <Head icon={icon} title={title} sub={id} actions={<>{status}{actions}
   <Btn label={x.print} icon="printer" onClick={()=>c.print({title,sections:[{heading:x.details,rows:details.map(([k,v])=>[k,v||null] as [string,string|null])}]})}/></>}/>
  <Card title={x.details}><Kv rows={details}/></Card>
  {extra}
  <Card title={x.attachments} extra={<Btn label={x.attach} icon="paperclip" disabled why={x.attachNo}/>}><Empty>{x.noFile}</Empty></Card>
  <Card title={x.history}>{history}</Card>
 </>;
}
