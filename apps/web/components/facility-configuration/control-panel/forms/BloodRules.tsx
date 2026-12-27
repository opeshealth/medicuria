"use client";
/** Storage places, screening rules and compatibility rules of the blood bank: the editor of the blood bank's own pages, opened in the dialog. */
import {BloodPolicySettings} from "../../../blood-bank/BloodPolicySettings";
import type {FormProps} from "./governed";

type Kind="STORAGE"|"SCREENING"|"COMPATIBILITY";
/** Kept outside the component: the editor reads again whenever this list is a new one. */
const KINDS:Record<string,Kind[]>={"m15.storage":["STORAGE"],"m15.screening":["SCREENING"],"m15.compat":["COMPATIBILITY"]};
export function BloodRules({s,locale}:FormProps){return KINDS[s.key]?<BloodPolicySettings lang={locale} kinds={KINDS[s.key]}/>:null;}
