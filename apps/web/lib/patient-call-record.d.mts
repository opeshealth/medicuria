// Types only: the code and the reasons are in patient-call-record.mjs.
export type CallAnswer="REACHED"|"NO_ANSWER"|"MESSAGE_LEFT"|"WRONG_NUMBER";
export declare const CALL_ANSWERS:readonly CallAnswer[];
export declare function callRecord(call:{patientId:string;outcome:CallAnswer;message:string;regarding:string;phone:string}):{patientId:string;outcome:CallAnswer;message?:string;regarding?:string;numberDialled?:string};
