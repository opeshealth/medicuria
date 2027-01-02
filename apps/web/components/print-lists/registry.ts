/** Every printable list, by department. Each department's file is its own, so two people never edit the same one. */
import type {PrintGroup,PrintList} from "./types";
import {PHARMACY} from "./lists/pharmacy";
import {STORES} from "./lists/stores";
import {LABORATORY} from "./lists/laboratory";
import {IMAGING} from "./lists/imaging";
import {BILLING} from "./lists/billing";
import {PEOPLE} from "./lists/people";
import {WARDS} from "./lists/wards";
import {ADMINISTRATION} from "./lists/administration";
import {ACTIVITY} from "./lists/activity";
import {STATISTICS} from "./lists/statistics";
import {DOWNTIME} from "./lists/downtime";
export const GROUPS:PrintGroup[]=[PHARMACY,STORES,LABORATORY,IMAGING,BILLING,PEOPLE,WARDS,ADMINISTRATION,STATISTICS,ACTIVITY,DOWNTIME];
export function findList(id:string):PrintList|undefined{for(const g of GROUPS){const l=g.lists.find(x=>x.id===id);if(l)return l;}return undefined;}
/** The data the hospital keeps and verifies by hand: "All institutional lists". Lists about patients, payments and single days stay out, and so do the price
 *  lists of one department, whose lines are all in the hospital price list. */
const INSTITUTIONAL=new Set(["pharmacy-medicines","pharmacy-batches","pharmacy-prices","pharmacy-controlled",
 "stock","stock-batches","stock-catalogue","stock-locations","suppliers",
 "lab-tests","lab-ranges","lab-critical","lab-prices","lab-samples","lab-panels","lab-analysers","lab-outside",
 "imaging-examinations","imaging-rooms-machines","imaging-prices","theatre-procedures","theatre-rooms","theatre-instrument-sets",
 "billing-prices","billing-unpriced","billing-ways-to-pay","billing-insurers",
 "staff-list","department-heads","job-list","duty-roster","shift-times","staff-phones","licence-list",
 "wards","beds","consultation-rooms","hospital-areas","rooms-and-places","service-points","departments","staff-accounts","equipment","vehicles"]);
export const isInstitutional=(l:PrintList):boolean=>l.institutional??INSTITUTIONAL.has(l.id);
