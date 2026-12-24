"use client";
/**
 * A catalogue screen that now draws its drawing's register. The working screen it replaces stays one step away (?classic=1), so every action
 * it offered, including those the drawn form cannot carry yet, remains reachable.
 */
import {useSearchParams} from "next/navigation";
import type {ReactNode} from "react";
import {RegisterScreen} from "./RegisterApp";

export function DrawnOrClassic({id,children}:{id:string;children:ReactNode}){
 const classic=useSearchParams().get("classic")==="1";
 return classic?<>{children}</>:<div data-screen-id={screenOf(id)} style={{display:"contents"}}><RegisterScreen id={id}/></div>;
}

/** The drawing's register that a staff catalogue screen stands for. */
export const CATALOGUE_REGISTER:Record<string,string>={
 "M15-S01":"units","M15-S02":"intake","M15-S03":"compat","M15-S04":"issue","M15-S05":"verify","M15-S06":"monitor",
 "M27-S01":"register","M27-S02":"mintake","M27-S03":"storage","M27-S04":"release","M27-S05":"handover",
 "M16-S01":"rworklist","M16-S02":"rprep","M16-S03":"raccept","M16-S04":"rhandover","M16-S05":"rfollow",
 "M25-S01":"board","M25-S02":"trequest","M25-S03":"assign","M25-S04":"trips","M25-S05":"exceptions",
};
/** The catalogue screen a register is shown for, so the drawn page carries the same data-screen-id mark as every other screen. */
const screenOf=(id:string)=>Object.keys(CATALOGUE_REGISTER).find(screen=>CATALOGUE_REGISTER[screen]===id);
