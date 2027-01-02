"use client";
/**
 * What the reader may do in the stores under the jobs the hospital picked in the control panel (settings M22 stock_decision_approvers and
 * stock_month_approvers, M21 stock_requisition_jobs). The stores service answers (GET M22/stores/office/who-may) from the reader's verified
 * rights; nothing is decided here, and every step is checked again by the service. A page shows a button only to who may use it.
 */
import {useEffect,useState} from "react";
import {call} from "../../lib/facility-configuration/api";
import {useCapabilities,type Capabilities} from "../ui/ActionButton";

/** Asked like a right, answered by the hospital's pick of jobs: decide in the stores, close and sign the month, raise a purchase requisition. */
import {CLOSES_MONTH,DECIDES,RAISES} from "./stock-form-wiring";
export {CLOSES_MONTH,DECIDES,RAISES};
const FIELD:Record<string,"stockDecisions"|"monthClose"|"requisitions">={[DECIDES]:"stockDecisions",[CLOSES_MONTH]:"monthClose",[RAISES]:"requisitions"};
export type WhoMay={stockDecisions?:boolean;monthClose?:boolean;requisitions?:boolean;decisionJobs?:string[];monthJobs?:string[];requisitionJobs?:string[]};
/** The right that stood for each question before the hospital could pick: it answers only when the service could not be asked. */
const BEFORE:Record<string,string>={[DECIDES]:"m22:adjust",[CLOSES_MONTH]:"m22:adjust",[RAISES]:"m21:create"};
/** One question for the parts of a page that ask together; the answer is not kept, so a changed pick or another person is read anew. */
let asking:Promise<WhoMay|null>|null=null;
export const readWhoMay=():Promise<WhoMay|null>=>asking??=call<WhoMay>("M22/stores/office/who-may").then(v=>v&&typeof v==="object"?v:null,()=>null).finally(()=>{asking=null;});
/** The answer for one of the three, from what the service said: true, false, or null when it did not say. */
export const whoMayAnswer=(who:WhoMay|null|undefined,right:string):boolean|null=>{const said=who&&right in FIELD?who[FIELD[right]]:undefined;return typeof said==="boolean"?said:null;};
/**
 * Like useCapabilities for the operations service, with the three questions above answered by the hospital's pick. When the service could
 * not be asked, the right that stood for the question before answers in its place; the service decides in every case.
 */
export function useStockRights(rights:readonly (string|null|undefined)[]):Capabilities{
 const picks=rights.some(r=>!!r&&r in FIELD);
 const plain=useCapabilities("operations",rights.map(r=>r&&r in FIELD?BEFORE[r]:r));
 const [who,setWho]=useState<WhoMay|null|undefined>(undefined);
 useEffect(()=>{if(!picks)return;let live=true;void readWhoMay().then(v=>{if(live)setWho(v);});return()=>{live=false;};},[picks]);
 const waiting=picks&&who===undefined;
 return {phase:waiting?"loading":picks&&plain.phase==="unknown"?(who?"known":"unknown"):plain.phase,can:p=>!p?null:p in FIELD?whoMayAnswer(who,p)??plain.can(BEFORE[p]):plain.can(p)};
}
