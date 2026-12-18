"use client";
import type {ReactNode} from "react";
import {Dw19} from "../../drawn/Dw19";
import css from "./drawn.module.css";

/** Every drawn page of the programmes sits in the drawing's scoped sheet; the small module sheet after it holds the AGENTS.md section 6 deviations. */
export function Frame({children,area}:{children:ReactNode;area?:string}){
 return <Dw19 className={css.root}><div data-programmes-drawn={area??""}>{children}</div></Dw19>;
}
