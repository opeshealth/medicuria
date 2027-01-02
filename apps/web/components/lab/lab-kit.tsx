"use client";
/**
 * Shared parts of the laboratory screens: the connection to the laboratory service, the lists that load on open and refresh themselves,
 * and the hand-over of an order from one step to the next. Nothing clinical is written here: tests, ranges, limits and
 * reasons are read from the hospital's laboratory settings.
 */
import Link from "next/link";
import {createContext,useCallback,useContext,useEffect,useMemo,useState} from "react";
import type {ComponentType,MouseEvent as ReactMouseEvent,ReactNode} from "react";
import type {ConfirmRequest} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {showTime} from "../../lib/facility-profile";
import {dayMoment} from "../../lib/lab/row-words";
import {uuid} from "../../lib/clinical-bff";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useStaffNames as usePractitionerNames,type StaffList} from "../notes/use-staff-names";
import {clearLabTask,handoffLabTask,type LabContext as TaskContext,type LabTask} from "./lab-workflow";
import {plainCode,type Lang,type LabText} from "./lab-text";
import css from "./lab-workspace.module.css";

export type Row=Record<string,unknown>;
export type LabIcon=ComponentType<{"aria-hidden"?:boolean|"true"}>;
export const s=(v:unknown)=>v==null?"":String(v);
export const rows=(v:unknown):Row[]=>Array.isArray(v)?v as Row[]:[];
export const words=(v:unknown):string[]=>Array.isArray(v)?v.filter((x):x is string=>typeof x==="string"):[];
export const when=(v:unknown)=>v?showTime(String(v)):"—";
/** A calendar day (an expiry, a planned service, a promised result) in the hospital's own date format, without a time. */
export const whenDay=(v:unknown)=>dayMoment(v)?showTime(dayMoment(v),{part:"date"}):"—";

export type Lab={
 lang:Lang;t:LabText;busy:boolean;
 /** Reads from the laboratory service. Null means the read failed; the list then offers "Try again". An optional read never closes the page. */
 get:<X,>(route:string,optional?:boolean)=>Promise<X|null>;
 /** `line`: one line of a form that sends several (a panel of results). The open panel is then NOT drawn anew after the save, so what was typed in the other
  *  lines stays; a refusal is not said beside the page but kept for lineProblem(), to stand under that line. The form calls reload() when it is done. */
 post:(route:string,body?:Record<string,unknown>,how?:{line?:boolean})=>Promise<boolean>;
 /** Why the last post with `line` was refused, in words; empty when it was not refused in words (use notSavedText() then). */
 lineProblem:()=>string;
 /** Reads the lists and the open panel again, as after any saved command. */
 reload:()=>void;
 /** What a form says after post answered false: "Not saved", or, when the answer was lost, that it is not known yet. */
 notSavedText:()=>string;
 confirm:(request:ConfirmRequest)=>Promise<boolean>;
 openSettings:()=>void;
};
export const LabContext=createContext<Lab|null>(null);
export function useLab():Lab{
 const lab=useContext(LabContext);
 if(!lab)throw new Error("Laboratory screens must be rendered inside LabDrawnScreen");
 return lab;
}

const PRIORITY_RANK:Record<string,number>={STAT:0,ASAP:1,URGENT:2,ROUTINE:3};
const rank=(row:Row)=>PRIORITY_RANK[s(row.priority)]??4;
/** Most urgent first, then the one that has waited longest. */
export const urgentFirst=(timeKey:string)=>(a:Row,b:Row)=>rank(a)-rank(b)||s(a[timeKey]).localeCompare(s(b[timeKey]));

/** The names of the last read: the next page or panel is drawn with them while the list is read again. */
let lastTestNames:Record<string,string>={};
/** Test names from the hospital's active test list; a test that is not listed is shown by its own code, read as words. */
export function useTestNames(){
 const {get}=useLab();
 const [names,setNames]=useState<Record<string,string>>(()=>lastTestNames);
 useEffect(()=>{
  let live=true;
  void get<{versions:Row[]}>("config/TEST",true).then(r=>{
   if(!r)return;
   lastTestNames=Object.fromEntries(rows(r.versions).filter(v=>v.status==="ACTIVE").map(v=>[s(v.testCode),s(v.display)||plainCode(s(v.testCode))]));
   if(live)setNames(lastTestNames);
  });
  return()=>{live=false;};
 },[get]);
 return useCallback((codes:unknown)=>(Array.isArray(codes)?codes:[codes]).map(s).filter(Boolean).map(code=>names[code]??plainCode(code)).join(", ")||"—",[names]);
}

/**
 * The registered practitioners, and behind them the names of the staff directory. A requesting doctor who is not in the practitioner register was shown
 * as "Staff member, ref. ..." on the very form that says whom to telephone about a critical result.
 */
export function useStaffNames():StaffList{
 const registered=usePractitionerNames(),{entries}=useStaffDirectory();
 return useMemo(()=>({...registered,others:entries.flatMap(e=>e.userRef&&e.displayName.trim()?[{practitionerId:e.userRef,displayName:e.displayName.trim()}]:[])}),[registered,entries]);
}

/** The states an order still needs work in. */
const OPEN_ORDERS=["REQUESTED","ACCEPTED","COLLECTED","RECEIVED","RECOLLECT_REQUIRED","PROCESSED"];
/** A list read on open and refreshed while the page is visible. A failed refresh keeps the rows already on screen.
 * The service sends at most 500 rows with the real total. When all orders are cut there, the orders still open are read by state, so an old one that waits
 * never disappears; hidden is how many rows are not shown. */
export function useLabList(route:string,member:string){
 const {get,busy}=useLab();
 const [list,setList]=useState<Row[]|null>(null),[failed,setFailed]=useState(false),[hidden,setHidden]=useState(0);
 const load=useCallback(async()=>{
  const r=await get<Record<string,unknown>>(route);
  if(!r||!Array.isArray(r[member]))return setFailed(true);
  let all=r[member] as Row[];const total=Number(r.total??all.length);
  if(route==="orders"&&total>all.length){
   const open=await Promise.all(OPEN_ORDERS.map(x=>get<Record<string,unknown>>("orders/status/"+x)));
   if(open.some(x=>!x))return setFailed(true);
   all=[...new Map([...all,...open.flatMap(x=>rows(x!.orders))].map(o=>[s(o.orderId),o])).values()];
  }
  setList(all);setHidden(Math.max(0,total-all.length));setFailed(false);
 },[get,route,member]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,!busy);
 return {rows:list,failed,load,hidden};
}
export type LabList=ReturnType<typeof useLabList>;

/** Opens another laboratory step and carries the order (and specimen) with it in memory: nothing is put in the address or in browser storage. */
export function TaskLink({screen,context,icon:Icon,children}:{screen:LabTask;context?:TaskContext;icon:LabIcon;children:ReactNode}){
 const carry=(event:ReactMouseEvent)=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  if(context)handoffLabTask(screen,context);else clearLabTask();
 };
 return <Link className={css.secondary} href={screenPath(screen)} onClick={carry}><Icon aria-hidden="true"/>{children}</Link>;
}

/** The patient's name for a confirmation, a label or a search. */
export function usePatientLabel(patientId:unknown){
 const {lang}=useLab();
 const id=s(patientId).toLowerCase();
 const who=usePatientIdentities(uuid.test(id)?[id]:[]);
 return patientLabel(who[id],lang);
}
