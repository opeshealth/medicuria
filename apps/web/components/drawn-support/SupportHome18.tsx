"use client";
// The support home in drawing 18. The drawing's sheet is imported first, so the overrides of AreaHome keep coming after it.
import {Dw18} from "../drawn/Dw18";
import {SupportHomeIn} from "./AreaHome";

export function SupportHome18(props:{workArea?:string|null;user?:string|null}){return <SupportHomeIn Dw={Dw18} {...props}/>;}
