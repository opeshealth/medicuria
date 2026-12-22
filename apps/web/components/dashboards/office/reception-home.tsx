"use client";
// Kept apart from reception-kit: nurse, theatre and director pages use the kit's print preview and must not load the reception sheet for it.
// Import this file before reception-kit, so reception-overrides.css keeps coming after the drawing's sheet.
import type {CSSProperties,ReactNode} from "react";
import {Dw4} from "../../drawn/Dw4";

/** The reception screen: the drawing's own sheet (Dw4 loads 4-reception.css and emits .dw-4 > .cx) around one `.cx-home` page. */
export function Home({children,className,...rest}:{children:ReactNode;className?:string;style?:CSSProperties;[k:`data-${string}`]:string|undefined}){
 return <Dw4><div className={"cx-home"+(className?" "+className:"")} {...rest}>{children}</div></Dw4>;
}
