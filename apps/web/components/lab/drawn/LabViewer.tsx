"use client";
/**
 * Who looks at the laboratory's drawn pages. The laboratory (R15) sees the drawing alone. Everybody else who may open the laboratory work area
 * (doctors, midwives, the ward, the administrator of the laboratory settings) gets the same pages plus the ways on from an order: the order's
 * record page, the hospital forms and the next clinical step for the same patient. These are links only: the laboratory service and each
 * receiving page still decide who may do what.
 */
import {createContext,useContext,useEffect,useState,type ReactNode} from "react";
import type {LabViewer} from "../lab-drawn-route";
import {readLabSettings} from "../lab-drawn-bits";

const LAB_ONLY:LabViewer={office:false,next:[]};
const ViewerContext=createContext<LabViewer>(LAB_ONLY);
export function useLabViewer():LabViewer{return useContext(ViewerContext);}
let rightsRead:Promise<string[]|null>|null=null;
/** The signed-in person's clinical rights (GET my-capabilities), asked once by the parts of a page that open together; null when unread. */
function readRights():Promise<string[]|null>{
 if(!rightsRead){const asked=fetch("/api/clinical/my-capabilities",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
   .then(r=>r.ok?r.json() as Promise<{capabilities?:unknown}>:null).then(v=>Array.isArray(v?.capabilities)?v.capabilities as string[]:null).catch(()=>null);
  rightsRead=asked;void asked.then(()=>setTimeout(()=>{rightsRead=null;},1000));}
 return rightsRead;
}
/** What a job the hospital picked opens (lab.validatorJobs): the validating steps, and no other laboratory step. */
const VALIDATING=["lab:verify","lab:release"];
/**
 * The person's laboratory rights: may("lab:verify") is false only when the service said so; while unread the service decides.
 * validating: asked by the screens that validate, release or attach an outside result; there the holder of a picked job is offered these steps too.
 */
export function useLabRights(validating=false):(right:string)=>boolean{
 const [rights,setRights]=useState<string[]|null>(null),[picked,setPicked]=useState(false);
 useEffect(()=>{let live=true;void readRights().then(r=>{if(live)setRights(r);});return()=>{live=false;};},[]);
 useEffect(()=>{if(!validating)return;let live=true;void readLabSettings().then(r=>{if(live)setPicked(r?.readerIsPickedValidator===true);});return()=>{live=false;};},[validating]);
 return right=>!rights||rights.includes(right)||picked&&VALIDATING.includes(right);
}
/**
 * May this person create or cancel a laboratory request (lab:order)? null while it is read. Unread afterwards: the laboratory, which normally
 * does not hold it, is not offered the buttons; everybody else keeps them and the service decides.
 */
export function useMayOrderLab():boolean|null{
 const right=useLabRequestRight();return right===null?null:right==="order";
}
/**
 * What this person may register: "order" is any request (lab:order); "paper" only the paper request of a doctor who does not work here
 * (lab:outside_request, the laboratory desk); false is nothing; null while it is read.
 */
export function useLabRequestRight():"order"|"paper"|false|null{
 const {office}=useLabViewer();const [right,setRight]=useState<"order"|"paper"|false|null>(null);
 useEffect(()=>{let live=true;void readRights().then(r=>{if(live)setRight(r?r.includes("lab:order")?"order":r.includes("lab:outside_request")?"paper":false:office?"order":false);});return()=>{live=false;};},[office]);
 return right;
}
export function LabViewerScope({viewer,children}:{viewer:LabViewer;children:ReactNode}){return <ViewerContext.Provider value={viewer}>{children}</ViewerContext.Provider>;}
