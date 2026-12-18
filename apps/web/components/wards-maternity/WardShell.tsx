"use client";
import {createContext,useContext,type ReactNode} from "react";
import {Dw14} from "../drawn/Dw14";
import {VariantProvider,cx,shellClass} from "../drawn-work/DrawnWork";

const Inside=createContext(false);
/** Shell of every ward and maternity screen (14-wards-maternity.html): the verbatim scoped drawing sheet, then the AGENTS section 6 overrides. A shell inside a shell adds nothing. */
export function WardShell({children,className,glass}:{children:ReactNode;className?:string;glass?:string}){
  const inside=useContext(Inside);
  if(inside)return <>{children}</>;
  return <Inside.Provider value={true}><VariantProvider value="stock"><Dw14 className={cx(shellClass,glass,className)}>{children}</Dw14></VariantProvider></Inside.Provider>;
}
