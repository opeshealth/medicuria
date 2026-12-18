"use client";
import type {ReactNode} from "react";
import {Dw7} from "../drawn/Dw7";
import {VariantProvider,cx,shellClass} from "../drawn-work/DrawnWork";

/** Shell of every stock office, buying and department stock screen (7-stock-office.html): the verbatim scoped drawing sheet, then the AGENTS section 6 overrides. */
export function StockShell({children,className,glass}:{children:ReactNode;className?:string;glass?:string}){
  return <VariantProvider value="stock"><Dw7 className={cx(shellClass,glass,className)}>{children}</Dw7></VariantProvider>;
}