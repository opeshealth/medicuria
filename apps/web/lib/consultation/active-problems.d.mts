export type ProblemRow={code:string;display:string;status:string;certainty:string;recordedAt:string|null};
/** One line per illness: `since` is the first visit that recorded it, `last` the newest. */
export declare function activeProblems<T extends ProblemRow>(rows:readonly T[]):(T&{since:string|null;last:string|null})[];
export type FinishWarning="noNote"|"unsignedNote"|"notesUnread"|"noDiagnosis"|"diagnosisUnread";
export declare function finishWarnings(reads:{notes:{status:number;body:unknown};diagnoses:{status:number;body:unknown}}):FinishWarning[];
