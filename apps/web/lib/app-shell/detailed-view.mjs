/**
 * Drawn pages that took the address of an earlier working screen. The earlier screen keeps the steps the drawn page does not carry and opens at the
 * same address with ?view=detailed. A link that needs one of those steps uses detailedPath, not screenPath.
 */
import {screenPath} from "./workforce-routes.mjs";
/** Drawn page of the records and scheduling group -> its earlier screen. */
export const DRAWN_OVER=Object.freeze({duplicates:"M01-S05",merges:"M01-S06",waitlist:"M02-S04",availability:"M02-S05"});
const drawnOver=new Set(Object.values(DRAWN_OVER));
/** The address of the earlier working screen; a screen that no drawn page covers has its own address and nothing more. */
export const detailedPath=id=>screenPath(id)+(drawnOver.has(id)?"?view=detailed":"");
