// Which orders are printed on a prescription and what each line says.
// Types only: the code and the reasons are in prescription-paper.mjs; a change there is made here too.
export type PaperLine={orderId:string;encounterId:string;medication:string;how:string;quantity:string;prescriberId:string;signedAt:string|null};
export type PrescriptionPaper={visit:PaperLine[];others:PaperLine[];waiting:number;stopped:number};
type Lang="en"|"fr";
export function frequencyWords(code:unknown,lang:Lang):string;
export function amountWords(q:unknown,lang:Lang):string;
export function signedOrders(rows:unknown):Record<string,unknown>[];
export function paperLine(detail:unknown,lang:Lang):PaperLine|null;
export function readPaper(get:(route:string)=>Promise<{ok:boolean;data?:unknown}>,patientId:string,encounterId:string,lang:Lang):Promise<PrescriptionPaper|"failed">;
