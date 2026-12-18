"use client";
/** The root of a nurse screen: the drawing's wrapper (.dw-3 > .cx, which loads the drawing's sheet) around the page. */
import type {ReactNode} from "react";
import {Dw3} from "../drawn/Dw3";
import o from "./nurse-dw3.module.css";

export function Dw3Page({children,className,...rest}:{children:ReactNode;className?:string}&Record<`data-${string}`,string|boolean|undefined>&{lang?:string}){
 return <Dw3 className={o.root}><div className={"page cx "+o.pg+(className?" "+className:"")} {...rest}>{children}</div></Dw3>;
}