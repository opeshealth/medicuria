"use client";
import {DrawnEntry} from "./register/Entry";
import {SPEC_18} from "./spec-18";
import {CONNS_18} from "./connections-18";
import {ROUTES_18,SLUGS_18,looksOf_18} from "./routes";

const SETTINGS_WHY=["Meal, equipment, clinic and reporting settings sit in the settings of each service; no single service gives them together yet, so none is shown or changed here.","Les réglages des repas, des équipements, des cliniques et des rapports sont dans les réglages de chaque service ; aucun service ne les donne encore ensemble, donc aucun n'est affiché ni modifié ici."] as const;

/**
 * Drawing 18, support services and clinics: diets and kitchen, equipment, specialty clinics, department and statistics views.
 * `screen` is an address segment (patients-and-diets, work-orders, hospital-operations, ...) or a register id; `role` is the drawing's role key
 * (diet, kitchen, nurse, biomed, specialist, chief, director, stat) and picks which registers My work counts.
 */
export function SupportClinicsScreen({screen,recordId,role,user}:{screen:string;recordId?:string|null;role?:string|null;user?:string|null}){
 return <DrawnEntry dw={18} spec={SPEC_18} conns={CONNS_18} routes={ROUTES_18} slugs={SLUGS_18} slug={screen} recordId={recordId} role={role} user={user} settingsWhy={SETTINGS_WHY} looks={looksOf_18}/>;
}