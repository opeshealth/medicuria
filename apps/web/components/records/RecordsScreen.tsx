"use client";
import {DrawnEntry} from "../support-clinics/register/Entry";
import {SPEC_21} from "./spec-21";
import {CONNS_21} from "./connections-21";
import {ROUTES_21,SLUGS_21} from "./routes";

const SETTINGS_WHY=["Whether device readings must be verified is a setting of the observation service; it is not read or changed from here yet.","L'obligation de vérifier les mesures d'appareils est un réglage du service des constantes ; il n'est pas encore lu ni modifié d'ici."] as const;

/**
 * Drawing 21, records and corrections: duplicate patients and merges, documents, allergy, observation and administration corrections,
 * availability and waiting list, stock transfers and returns. `role` is the drawing's role key (records, doctor, nurse, clerk, store, admin).
 */
export function RecordsScreen({screen,recordId,role}:{screen:string;recordId?:string|null;role?:string|null}){
 return <DrawnEntry dw={21} spec={SPEC_21} conns={CONNS_21} routes={ROUTES_21} slugs={SLUGS_21} slug={screen} recordId={recordId} role={role} settingsWhy={SETTINGS_WHY}/>;
}