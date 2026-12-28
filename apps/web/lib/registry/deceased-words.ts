/** The mark on a line of a list when the service says the patient of this line has died (patientDeceased, V1810). The person cancels or releases; the list cancels nothing. */
export const PATIENT_DECEASED={en:"Patient deceased",fr:"Patient décédé"} as const;
/** True when the service's own record says so: theatre and transport on the record, the blood bank also on the reservation of a bag. */
export function saysDeceased(raw:unknown):boolean{
 if(!raw||typeof raw!=="object")return false;
 const r=raw as Record<string,unknown>,kept=r.reservation as Record<string,unknown>|null|undefined;
 return r.patientDeceased===true||r.patient_deceased===true||kept?.patientDeceased===true;
}
/** The same words after a name, for a printed or exported list. */
export const nameAndDeath=(name:string,raw:unknown,lang:"en"|"fr")=>saysDeceased(raw)?name+" · "+PATIENT_DECEASED[lang]:name;
