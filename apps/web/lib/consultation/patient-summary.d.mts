// The registered patient as the doctor sees them: identity, allergies, cover, queue facts.
// Types only: the code and the reasons are in patient-summary.mjs; a change there is made here too.
export type SummaryPhase="login"|"denied"|"none"|"unavailable";
export type PatientSummary={patientId:string;
 demographics:{legalName:string|null;dateOfBirth:string|null;ageYears:number|null;ageEstimated:boolean;administrativeSex:string|null;language:string|null;identityStatus:string|null};
 attributesStatus:"available"|"not_configured"|"outside_care_scope"|"unavailable";
 occupations:string[]|null;addresses:string[]|null;
 contacts:{use:string|null;labelEn:string|null;labelFr:string|null;value:string|null}[]|null;
 identifiers:{type:string|null;labelEn:string|null;labelFr:string|null;value:string|null;issuer:string|null}[]|null;
 aliases:string[]|null};
export type AllergySummary={state:"HAS_ALLERGIES"|"NO_KNOWN_ALLERGIES"|"NOT_ASSESSED"|"UNKNOWN";items:{substance:string|null;criticality:string|null;verification:string|null}[]};
export type Coverage={id:string;payer:string|null;policyRef:string|null;memberRef:string|null;from:string|null;to:string|null;status:string|null};
export function summaryUrl(ids:{entryId?:string|null;encounterId?:string|null}):string|null;
export function allergyUrl(patientId:string|null|undefined):string|null;
export function failedPhase(status:number):SummaryPhase;
export function parseSummary(body:unknown,expectedPatientId?:string|null):PatientSummary|null;
export function parseAllergies(body:unknown):AllergySummary|null;
export function parseCoverages(rows:unknown,payers:unknown):Coverage[]|null;
export function contactLabel(c:{use:string|null;labelEn:string|null;labelFr:string|null},lang:"en"|"fr"):string;
export function queueNumberText(entry:{queueNumber?:string|number|null}|null|undefined):string|null;
export function rowIdentified(entry:{queueNumber?:string|number|null},nameLoading:boolean):boolean;
export function queueRowFacts(entry:{queueNumber?:string|number|null;ageYears?:number|null;ageEstimated?:boolean;administrativeSex?:string|null},lang:"en"|"fr"):string;
