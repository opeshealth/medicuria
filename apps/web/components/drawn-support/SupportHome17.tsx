"use client";
// The support home in drawing 17. The drawing's sheet is imported first, so the overrides of AreaHome keep coming after it.
import {Dw17} from "../drawn/Dw17";
import {SupportHomeIn} from "./AreaHome";

export function SupportHome17(props:{workArea?:string|null;user?:string|null}){return <SupportHomeIn Dw={Dw17} {...props}/>;}
