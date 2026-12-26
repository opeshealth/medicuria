/**
 * What the patient's record already says is not typed a second time in a document written for that patient: the full name, the date of birth and the
 * record number of the template's "patient" section. Only empty fields are filled and nothing is saved: the person reads the words and saves them.
 */
import type {Definition} from "./template-designer";
export type PatientFacts={patientId?:string;legalName?:string|null;dateOfBirth?:string|null;patientNumber?:string|null};
const FROM_RECORD:Record<string,(p:PatientFacts)=>string|null|undefined>={patientName:p=>p.legalName,birthDate:p=>p.dateOfBirth,recordNumber:p=>p.patientNumber};
const TYPES:Record<string,string>={patientName:"text",birthDate:"date",recordNumber:"text"};

/** The patient fields of this template that are still empty. A hospital's own field of another kind under the same key is left alone. */
export function emptyPatientFields(definition:Definition,values:Record<string,string>):string[]{
 return definition.sections.filter(s=>s.key==="patient").flatMap(s=>s.fields)
  .filter(f=>Object.hasOwn(FROM_RECORD,f.key)&&f.type===TYPES[f.key]&&!values[f.key]).map(f=>f.key);
}
/** The words for those fields; what the record does not hold stays empty. */
export function patientWords(definition:Definition,values:Record<string,string>,patient:PatientFacts):Record<string,string>{
 return Object.fromEntries(emptyPatientFields(definition,values).flatMap(k=>{const v=FROM_RECORD[k](patient)?.trim();return v?[[k,v] as const]:[];}));
}
export const PATIENT_WORDS={
 en:"The name, date of birth and record number come from the patient’s record. Check them, then save.",
 fr:"Le nom, la date de naissance et le numéro de dossier viennent du dossier du patient. Vérifiez-les, puis enregistrez."
};
