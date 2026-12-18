"use client";
/** The root of a doctor page built on DrawnPage / DrawnMore: the drawing's wrapper (.dw-2 > .cx, which loads the drawing's sheet) around the page grid. */
import type {ReactNode} from "react";
import {Dw2} from "../../drawn/Dw2";
import more from "./drawn-more.module.css";
import w from "./dw2-page.module.css";

export function Dw2Page({children,...rest}:{children:ReactNode}&Record<`data-${string}`,string>){
 return <Dw2 className={w.root}><div className={more.page} {...rest}>{children}</div></Dw2>;
}