"use client";
/** The clinical rules that have a complete form already (triage levels, limits of the measurements, patient document codes): the same form, opened from the control
 * panel. Each reads and saves by itself, and a different person puts a proposal in force. */
import {PolicyReview} from "../../../observations/ObservationGovernance";
import {AttributeCodeGovernance} from "../../../registry/PatientAttributes";
import {AcuityPolicyGovernance} from "../../../triage/AcuityPolicyGovernance";
import type {FormProps} from "./patient-parts";

export const TriageLevels=({locale}:FormProps)=><AcuityPolicyGovernance lang={locale}/>;
/** Takes its language from the page, like the other measurement forms. */
export const MeasurementLimits=(_:FormProps)=><PolicyReview/>;
export const PatientDocumentCodes=({locale}:FormProps)=><AttributeCodeGovernance lang={locale}/>;
