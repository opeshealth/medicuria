"use client";
/**
 * The latest lines of the audit log on the director's Quality and safety page. Each line says when, who (name, staff ID and job) and what.
 * The names are read with the rights of the reader (lib/audit/actor-names); the staff directory of the page stays the second source.
 */
import type {ReactNode} from "react";
import {Empty,NcTable,Pill,Row,Table} from "../../dashboards/dw/dw";
import {actorLine} from "../../../lib/audit/actor-line";
import {whatOf} from "../../../lib/audit/activity";
import {showTime} from "../../../lib/facility-profile";
import {Busy} from "../../statistics/ui";
import {useActorNames} from "../../audit/use-actor-names";

type Line={id:string;occurred_at?:string;source_actor?:string;action?:string;outcome?:string};
export function AuditLatest({audit,lang,personName,print}:{audit:readonly Line[]|"denied"|"unavailable"|null|undefined;lang:"en"|"fr";
 /** The name the page's own staff directory gives, with its own words when it has none. */personName:(id:unknown)=>string;
 /** The "Print list" button of the page. */print:(title:string,head:string[],rows:ReactNode[][])=>ReactNode}){
 const tr=(en:string,fr:string)=>lang==="fr"?fr:en;
 const lines=Array.isArray(audit)?audit as readonly Line[]:null;
 const names=useActorNames(lines?lines.map(e=>e.source_actor):[]);
 const cols=[tr("When","Quand"),tr("Who","Qui"),tr("What","Action")];
 if(audit===null||audit===undefined)return <Busy/>;
 if(!lines)return <NcTable cols={cols}
  why={audit==="denied"?tr("Your job cannot read the audit log.","Votre poste ne permet pas de lire le journal d’audit.")
   :tr("The audit log could not be read.","Le journal d’audit n’a pas pu être lu.")}/>;
 if(lines.length===0)return <Empty>{tr("Nothing recorded.","Rien d’enregistré.")}</Empty>;
 const who=(e:Line)=>{
  const line=actorLine(e.source_actor,e.action,names,lang);
  if(!line.known&&names)return personName(e.source_actor);
  return line.detail?<><b>{line.name}</b><small>{line.detail}</small></>:line.name;
 };
 const failed=(e:Line)=>e.outcome==="SUCCESS"?"":e.outcome==="DENIED"?tr("Refused","Refusé"):tr("Failed","Échoué");
 return <><Row>{print(tr("Audit log, latest","Journal d’audit"),cols,lines.map(e=>[showTime(String(e.occurred_at??"")),who(e),[whatOf(String(e.action??""),lang),failed(e)].filter(Boolean).join(" · ")]))}</Row>
 <Table cols={cols}
  rows={lines.map(e=>({key:e.id,
   cells:[showTime(String(e.occurred_at??"")),
    <span key="w">{who(e)}</span>,
    <span key="a">{whatOf(String(e.action??""),lang)}
     {e.outcome!=="SUCCESS"&&<> <Pill tone="warn">{failed(e)}</Pill></>}</span>]}))}/></>;
}
