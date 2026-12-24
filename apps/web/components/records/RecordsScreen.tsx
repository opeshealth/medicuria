"use client";
import {DrawnEntry} from "../support-clinics/register/Entry";
import {SPEC_21} from "./spec-21";
import {CONNS_21} from "./connections-21";
import {ROUTES_21,SLUGS_21} from "./routes";
import {TOGGLES_21} from "./connections-21";

const SETTINGS_WHY=["The other rows of this panel are rules that are always on.","Les autres lignes de ce panneau sont des règles toujours actives."] as const;

/**
 * Drawing 21, records and corrections: duplicate patients and merges, documents, allergy, observation and administration corrections,
 * availability and waiting list, stock transfers and returns. `role` is the drawing's role key (records, doctor, nurse, clerk, store, admin).
 */
export function RecordsScreen({screen,recordId,role,user}:{screen:string;recordId?:string|null;role?:string|null;user?:string|null}){
 return <DrawnEntry dw={21} spec={SPEC_21} conns={CONNS_21} routes={ROUTES_21} slugs={SLUGS_21} slug={screen} recordId={recordId} role={role} user={user} settingsWhy={SETTINGS_WHY} toggles={TOGGLES_21}/>;
}