"use client";
// The support home in drawing 16. The drawing's sheet is imported first, so the overrides of AreaHome keep coming after it.
import {Dw16} from "../drawn/Dw16";
import {SupportHomeIn} from "./AreaHome";

export function SupportHome16(props:{workArea?:string|null;user?:string|null}){return <SupportHomeIn Dw={Dw16} {...props}/>;}
