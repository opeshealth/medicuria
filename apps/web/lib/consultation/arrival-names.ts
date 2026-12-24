/** The part of an arrival a name is put on. declaredName is what the person said at the desk; it is empty when a registered patient was chosen. */
export type NamedArrival={patientId:string|null;declaredName:string|null};
/** The registered patients whose name the arrivals read does not carry, each once. */
export const unnamedPatients=(arrivals:readonly NamedArrival[]):string[]=>
 [...new Set(arrivals.filter(a=>a.patientId&&!a.declaredName?.trim()).map(a=>a.patientId!.toLowerCase()))].sort();
/**
 * The arrivals with the registry's name on every registered patient that came without one, so each list, sheet and search of the desk shows
 * the same person. A name that could not be read, or that this job may not read, stays empty: nothing is invented.
 */
export function withPatientNames<A extends NamedArrival>(arrivals:readonly A[],names:Readonly<Record<string,string>>):A[]{
 return arrivals.map(a=>{const name=a.patientId&&!a.declaredName?.trim()?names[a.patientId.toLowerCase()]:undefined;return name?{...a,declaredName:name}:a;});
}
