"use client";
/** The root of a nurse screen: the drawing's wrapper (.dw-3 > .cx, which loads the drawing's sheet) around the page.
 *  home: the drawing's "My work" page (.cx-homepage), with the hospital seal behind it and the cards as flat glass when the facility has uploaded one. */
import type {CSSProperties,ReactNode} from "react";
import {Dw3} from "../drawn/Dw3";
import {useHomeSeal} from "../../lib/nursing/home-seal";
import o from "./nurse-dw3.module.css";

export function Dw3Page({children,className,home,...rest}:{children:ReactNode;className?:string;home?:boolean}&Record<`data-${string}`,string|boolean|undefined>&{lang?:string;style?:CSSProperties}){
 const seal=useHomeSeal();
 const glass=!!home&&seal.on;
 return <Dw3 className={o.root}><div className={"page cx "+o.pg+(home?" cx-home cx-homepage":"")+(glass?" mc-glass "+o.glass:"")+(className?" "+className:"")} style={glass?seal.style:undefined} {...rest}>{children}</div></Dw3>;
}
