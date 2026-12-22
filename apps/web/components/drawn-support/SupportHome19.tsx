"use client";
// The support home in drawing 19. The drawing's sheet is imported first, so the overrides of AreaHome keep coming after it.
import {Dw19} from "../drawn/Dw19";
import {SupportHomeIn} from "./AreaHome";

export function SupportHome19(props:{workArea?:string|null;user?:string|null}){return <SupportHomeIn Dw={Dw19} {...props}/>;}
