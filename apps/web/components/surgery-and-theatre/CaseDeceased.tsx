"use client";
import {Pill} from "../drawn-work/DrawnWork";
import {PATIENT_DECEASED,saysDeceased} from "../../lib/registry/deceased-words";
/** Beside the patient's name on every theatre list: the registry says the patient has died, so the case is cancelled by a person. */
export function CaseDeceased({of,lang}:{of:unknown;lang:"en"|"fr"}){return saysDeceased(of)?<> <Pill tone="critical">{PATIENT_DECEASED[lang]}</Pill></>:null;}
