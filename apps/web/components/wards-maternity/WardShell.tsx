"use client";
import type {ReactNode} from "react";
import {Dw14} from "../drawn/Dw14";
import {VariantProvider,cx,shellClass} from "../drawn-work/DrawnWork";

/** Shell of every ward and maternity screen (14-wards-maternity.html): the verbatim scoped drawing sheet, then the AGENTS section 6 overrides. */
export function WardShell({children,className,glass}:{children:ReactNode;className?:string;glass?:string}){
  return <VariantProvider value="stock"><Dw14 className={cx(shellClass,glass,className)}>{children}</Dw14></VariantProvider>;
}