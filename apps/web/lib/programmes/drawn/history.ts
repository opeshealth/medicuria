/**
 * The history of one record of a health programme, from the reading its service already gives: the steps of a register, the drawn steps and corrections
 * of a source record, the revisions of a case and the course of a cover request. Pure: which reading, and what its lines say.
 */
import type {Item} from "./connectors.ts";
import {SPEC} from "./spec.generated.ts";
import {allowed} from "../proxy-policy.ts";
import {stateLabel as wordOf} from "../../clinical/server-message.ts";
import {stateLabel,stateOf} from "./connectors.ts";

type Lang="en"|"fr";
export type Line={at:string;what:string;note?:string;by?:string};
/** Registers kept by the case service: a line of the register itself has its own history. */
const CASES=["mcase","classify","caselist","notify"];
/** Pages whose whole list is a register of the programmes service. */
const REGISTERS=["checkin","fever","community","events","investig","contacts","feedback","estimate","consume"];
/** Pages kept by billing or insurance: their history is there. */
const ELSEWHERE=["refund"];

/** The readings that give the history of a record; none when no service gives one. */
export function historyPaths(screen:string,i:Pick<Item,"id"|"src">):string[]{
 if(i.src&&ELSEWHERE.includes(i.src))return [];
 const all=i.src==="register"||REGISTERS.includes(screen)?["registers/"+screen+"/"+i.id]:[...(CASES.includes(screen)?["sur/cases/"+i.id]:[]),"drawn/"+screen+"/"+i.id];
 return all.filter(p=>allowed("GET",p));
}
/** Whether a history can be told: from a reading, or because the list already carries it (cover requests). */
export const hasHistory=(screen:string,i:Pick<Item,"id"|"src"|"raw">)=>historyPaths(screen,i).length>0||Array.isArray(i.raw.history);

type Raw=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";
const list=(v:unknown):Raw[]=>Array.isArray(v)?v as Raw[]:[];
const OTHER:Record<string,[string,string]>={correct:["Corrected","Corrigé"],order:["Hospital order linked","Demande de l'hôpital rattachée"],
 OPENED:["Case opened","Cas ouvert"],JOINED:["Signal joined to the case","Signal joint au cas"],CLASSIFY:["Classified","Classé"],CORRECT:["Corrected","Corrigé"],RETRACT:["Withdrawn","Retiré"],
 REOPEN:["Opened again","Rouvert"],NOTIFIED:["Notified","Déclaré"],under_review:["Under review","En cours d'examen"],suspected:["Suspected","Suspect"],probable:["Probable","Probable"],
 confirmed:["Confirmed","Confirmé"],discarded:["Not a case","Écarté"],retracted:["Withdrawn","Retiré"],SUBMIT:["Sent","Envoyé"],REVIEW:["Under review","En cours d'examen"],APPROVE:["Approved","Approuvé"],
 REJECT:["Refused","Refusé"],WITHDRAW:["Withdrawn","Retiré"]};
const say=(code:string,lang:Lang)=>OTHER[code]?OTHER[code][lang==="fr"?1:0]:code?wordOf(code,lang):"";
/** The lines of the answers, newest first. */
export function historyLines(screen:string,i:Pick<Item,"raw">,answers:unknown[],lang:Lang):Line[]{
 const acts=SPEC.screens[screen]?.acts??[],out:Line[]=[];
 const step=(x:Raw)=>{const id=str(x.step),a=acts.find(z=>z.id===id),to=str(x.toStatus);
  out.push({at:str(x.recordedAt),by:str(x.actorId),what:(a?lang==="fr"?a.fr:a.en:say(id,lang))+(id!=="correct"&&id!=="order"&&to?" - "+stateLabel(stateOf(to),lang).text:""),note:str(x.reason)||undefined});};
 const other=(x:Raw)=>out.push({at:str(x.recordedAt),by:str(x.actorId),what:[...new Set([x.action,x.state??x.status,x.classification].map(v=>say(str(v),lang)).filter(Boolean))].join(" - "),note:str(x.reason)||undefined});
 list(i.raw.history).forEach(other);
 for(const a of answers){const r=(a&&typeof a==="object"?a:{}) as Raw;list(r.steps).forEach(step);list(r.history).forEach(other);}
 return out.sort((a,b)=>b.at.localeCompare(a.at));
}
