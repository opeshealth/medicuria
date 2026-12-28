"use client";
/** Wrapper that gives every imaging screen the look of 8-imaging.html. The drawing's sheet must load before the overrides. */
import type {ReactNode} from "react";
import {Dw8} from "../drawn/Dw8";
import {VariantProvider,cx,shellClass} from "../drawn-work/DrawnWork";
import {AllergyLeftNotice} from "./AllergyLeftNotice";
import css from "./imaging-drawn.module.css";

/** Shell of every imaging screen (8-imaging.html): the verbatim scoped drawing sheet, then the AGENTS section 6 overrides. */
export function ImagingShell({children,className,glass}:{children:ReactNode;className?:string;glass?:string}){
  return <VariantProvider value="imaging"><Dw8 className={cx(shellClass,css.im,glass,className)}><AllergyLeftNotice/>{children}</Dw8></VariantProvider>;
}