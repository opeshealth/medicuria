export type FindingState="RETURNED"|"REPLACED"|"REPLACED_CRITICAL"|"REPLACED_NOT_CRITICAL";
export type FindingLike={findingState?:string|null;laterCriticalFinding?:boolean|null;reportStatus?:string|null};
export function findingState(alert:FindingLike|null|undefined):FindingState|null;
export const FINDING_WORDS:Readonly<Record<"en"|"fr",Readonly<Record<FindingState,string>>>>;
export function findingWords(alert:FindingLike|null|undefined,lang:"en"|"fr"):string|null;
