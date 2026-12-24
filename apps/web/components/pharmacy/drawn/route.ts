/**
 * Which drawn pharmacy page a screen address is for the pharmacist (R11), from the drawn sidebar (role-nav.json drawn.R11) and the
 * drawing's own links. Pure, so it is unit tested. A record address (one prescription ?order=, one medicine ?medicine=, one batch ?batch=,
 * the expiry list, out of stock, the stock count, the interaction list) opens the drawn page that holds it, with that record in focus.
 * Anything else the pharmacist's role could open that the drawing does not have is "none": not reachable for this role.
 * No old pharmacy screen is rendered for the pharmacist (owner, 13 Dec 2026: "a total swap").
 */
import type {PharmacyPage} from "./PharmacyDrawnPages";
export type PharmacyFocus={order?:string;medicine?:string;batch?:string;view?:"expiry"|"out"|"count";supplier?:string};
export type PharmacyRoute={page:PharmacyPage|"stockreq"|"substitution";focus?:PharmacyFocus}|{none:true};
/** Kept pending owner decision (patient safety): the substitution decision flow is not drawn. The drawn dispense drawer links here. */
export const SUBSTITUTION_VIEW="substitution";
type Query=Record<string,string|string[]|undefined>;
const one=(q:Query,k:string)=>{const v=q[k];return Array.isArray(v)?v[0]??"":v??"";};
const MAP:Record<string,PharmacyPage|"stockreq">={"M13-S01":"queue","M13-S02":"dispensing","M13-S05":"dispensing","M08-S01":"patients","M09-S01":"patients","M30-S02":"druginfo","M30-S01":"druginfo",
 "M22-S01":"inventory","M21-S01":"procurement","M21-S02":"procurement","M28-S04":"reports","M28-S05":"reports","M13-S03":"review","M13-S04":"counselling","M08-S04":"interactions","M08-S07":"interactions",
 "M13-S06":"stock","M13-S07":"returns","M33-S01":"users","M33-S03":"users","M29-S01":"settings","M22-S03":"stockreq"};
/** Which drawn page an address opens, and what it puts in front. */
export function pharmacyRoute(screenId:string,q:Query):PharmacyRoute{
 if(screenId==="M13-S02"&&one(q,"view")===SUBSTITUTION_VIEW)return {page:"substitution"};
 if(screenId==="M13-S01"&&one(q,"order"))return {page:"queue",focus:{order:one(q,"order")}};
 if(screenId==="M22-S01"&&/^[A-Za-z0-9._-]{1,64}$/.test(one(q,"supplier"))&&!one(q,"supplier").includes(".."))return {page:"inventory",focus:{supplier:one(q,"supplier")}};
 if(screenId==="M13-S06"){
  if(one(q,"medicine"))return {page:"druginfo",focus:{medicine:one(q,"medicine")}};
  if(one(q,"batch"))return {page:"inventory",focus:{batch:one(q,"batch")}};
  const view=one(q,"view");
  if(view==="expiry"||view==="out")return {page:"stock",focus:{view}};
  if(view==="count")return {page:"count"};
  if(view==="stock")return {page:"inventory"};
 }
 if(screenId==="M13-S03"){
  if(one(q,"view")==="interactions")return {page:"interactions"};
  if(one(q,"view")==="settings")return {page:"settings"};
  // The pharmacy's own reports, from its own records: they need no right to the hospital's analytics (M28).
  if(one(q,"view")==="reports")return {page:"reports"};
 }
 const page=MAP[screenId];
 return page?{page}:{none:true};
}
/** Every screen the drawn pharmacist sidebar or a drawn link reaches. */
export const PHARMACY_DRAWN_SCREENS=Object.keys(MAP);
