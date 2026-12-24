/**
 * The measurements a hospital rule can be written for, with the units the forms record them in: triage, vital signs and the ward round.
 * A rule for a code or a unit no form records would never apply, so the settings page offers this list. No limit or normal value is here.
 */
import {OBSERVATION_CODES} from "../care-chart/care-chart.mjs";
import {VITAL_FIELDS} from "../triage-vitals.mjs";
const UNITS=new Map([...VITAL_FIELDS.map(f=>[f.code,[f.unit]]),["SPO2_ROOM_AIR",["%"]],["SPO2_ON_OXYGEN",["%"]]]);
/** Volumes of the ward round's fluid balance. */
const FLUIDS=[["FLUID_INTAKE_ORAL","Fluids by mouth","Apports oraux"],["FLUID_INTAKE_IV","Fluids by drip","Apports par perfusion"],["URINE_OUTPUT","Urine output","Diurèse"],["FLUID_OUTPUT_OTHER","Other fluid output","Autres pertes"]];
export const MEASUREMENT_CHOICES=Object.freeze([
 ...OBSERVATION_CODES.filter(c=>UNITS.has(c.code)).map(c=>c.code==="SPO2"?{...c,en:"SpO2, with or without oxygen",fr:"SpO2, avec ou sans oxygène",units:UNITS.get(c.code)}:{...c,units:UNITS.get(c.code)}),
 ...FLUIDS.map(([code,en,fr])=>({code,en,fr,units:["mL"]}))]);
/** @param {string} code @returns {readonly string[]} */
export function unitsOf(code){return MEASUREMENT_CHOICES.find(c=>c.code===code)?.units??[];}
