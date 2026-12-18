"use client";
import type {ReactNode} from "react";
import {Dw13} from "../drawn/Dw13";
import {VariantProvider,cx,shellClass} from "../drawn-work/DrawnWork";

/** Shell of every theatre screen (13-theatre.html): the verbatim scoped drawing sheet, then the AGENTS section 6 overrides. */
export function TheatreShell({children,className,glass}:{children:ReactNode;className?:string;glass?:string}){
  return <VariantProvider value="stock"><Dw13 className={cx(shellClass,glass,className)}>{children}</Dw13></VariantProvider>;
}