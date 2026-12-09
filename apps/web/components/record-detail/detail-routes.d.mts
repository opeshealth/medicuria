export type RecordKind="labOrder"|"imagingRequest"|"prescription"|"referral"|"invoice"|"payment"|"mortuaryCase"|"workOrder"|"stockItem"|"medicine";
export declare const RECORD_PAGES:Readonly<Record<RecordKind,{base:string;module:string;list:string;modules?:readonly string[]}>>;
export declare function validRecordId(value:unknown):value is string;
export declare function recordPath(kind:RecordKind,id:unknown):string|null;
