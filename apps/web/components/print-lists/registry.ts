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
