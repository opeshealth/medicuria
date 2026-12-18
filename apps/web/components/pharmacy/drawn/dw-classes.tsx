import type {ReactNode} from "react";
import {Dw5} from "../../drawn/Dw5";
import over from "./pharmacy-drawn-overrides.module.css";

export const drawnOverrides=over;

/** The pharmacy drawing's own class names (5-pharmacy.theme.css, scoped by Dw5), by the name the screens use. Names the drawing has no rule for
 *  (the tables' platform class, the side panel, the previews) come from the overrides module, which is imported after the drawing's sheet. */
const DRAWN:Record<string,string>={b:"b",p:"p",g:"g",blue:"blue",bar:"bar",pill:"pill",Urgent:"Urgent",Normal:"Normal",Counselling:"Counselling",Pending:"Pending",Verifying:"Verifying",Given:"Given",dot:"dot",
 w:"w",r:"r",k:"k",n:"n",m:"m",new:"new",q:"ph-q",sec:"ph-sec",line:"ph-line",f:"ph-f",check:"ph-check",two:"ph-two",steps:"ph-steps",on:"on",phBar:"ph-bar",cols:"ph-cols",
 paper:"ph-paper",A4:"A4",A5:"A5",r80:"r80",label:"label",lh:"ph-lh",seal:"ph-seal",dup:"ph-dup",sign:"ph-sign",page:"page",
 dsPage:"ds-page",dsHead:"ds-head",dsActions:"ds-actions",dsB:"ds-b",dsTabs:"ds-tabs",dsTab:"ds-tab",dsIn:"ds-in",dsSearch:"ds-search",dsCard:"ds-card",dsEmpty:"ds-empty",dsI:"ds-i"};
export const css:Record<string,string>=new Proxy({} as Record<string,string>,{get:(_,k)=>typeof k==="string"?[...new Set([DRAWN[k],(over as Record<string,string>)[k]].filter(Boolean))].join(" "):""});

/** A pharmacy page that is not inside PharmacyFrame (the record pages) gets the drawing's scope the same way. */
export function DrawnHost({children}:{children:ReactNode}){return <Dw5 className={over.host}>{children}</Dw5>;}
