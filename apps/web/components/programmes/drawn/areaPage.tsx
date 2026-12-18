import {notFound} from "next/navigation";
import type {ReactNode} from "react";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";
import {detailedFor,resolvePage,roleOfProfile,type Area} from "../../../lib/programmes/drawn/routes.ts";
import {RegisterPage} from "./Register";

/**
 * One address of a programme area: a drawn register (19-health-programmes), an earlier page that the drawing replaced (it answers with the drawn page; ?view=detailed
 * opens the earlier workspace), or an earlier page with no drawn equal (unchanged). The role only chooses what is offered; the services decide every read and write.
 */
export async function ProgrammeAreaPage({area,slug,record,detailed,old}:{area:Area;slug:string;record?:string|null;detailed?:boolean;old:(slug:string)=>ReactNode|null}){
 const res=resolvePage(area,slug);
 if(res.kind==="none")notFound();
 if(res.kind==="old"||(res.kind==="replaced"&&detailed&&!record)){
  const node=old(slug);
  if(!node)notFound();
  return node;
 }
 const state=await loadShellState();
 const {role,known}=roleOfProfile(state.roleProfile);
 return <RegisterPage id={res.screen.id} role={role} known={known} recordKey={record??null} detailedHref={detailedFor(area,res.screen.id)}/>;
}

/** The person's drawn role: the shell role profile (R51 to R55) decides what is offered; the services decide what is allowed. */
export async function programmeViewer(){
 const state=await loadShellState();
 return {...roleOfProfile(state.roleProfile),user:state.user??null};
}
