"use client";
import {createContext,useContext,type ReactNode} from "react";
import {Dw13} from "../drawn/Dw13";
import {VariantProvider,cx,shellClass} from "../drawn-work/DrawnWork";

const Inside=createContext(false);
/**
 * Shell of every theatre screen (13-theatre.html): the verbatim scoped drawing sheet, then the AGENTS section 6 overrides.
 * A screen that embeds another theatre screen (the schedule inside the workbench) is already inside the sheet: the inner shell adds nothing.
 */
export function TheatreShell({children,className,glass}:{children:ReactNode;className?:string;glass?:string}){
  const inside=useContext(Inside);
  if(inside)return <>{children}</>;
  return <Inside.Provider value={true}><VariantProvider value="stock"><Dw13 className={cx(shellClass,glass,className)}>{children}</Dw13></VariantProvider></Inside.Provider>;
}
