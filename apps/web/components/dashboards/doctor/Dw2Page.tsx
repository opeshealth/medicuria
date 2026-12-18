"use client";
/** 18 Dec: the same wrapper and page classes as the drawn pages' Page (drawn/Kit.tsx), so the drawing sheet and its deviation file apply.
 *  The root of a doctor page built on DrawnPage / DrawnMore: the drawing's wrapper (.dw-2 > .cx, which loads the drawing's sheet) around the page grid. */
import type {ReactNode} from "react";
import {Dw2} from "../../drawn/Dw2";
import {InDw2} from "./DrawnPage";
import more from "./drawn-more.module.css";
import m from "./drawn/drawn.module.css";

export function Dw2Page({children,...rest}:{children:ReactNode}&Record<`data-${string}`,string>){
 return <Dw2 className={m.root}><div className={"page cx g4 "+m.pg+" "+more.page} {...rest}><InDw2.Provider value={true}>{children}</InDw2.Provider></div></Dw2>;
}