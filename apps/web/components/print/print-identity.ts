/**
 * The two print identity values of the letterhead footer, read from services that already exist (operations proxy):
 * - copy number: POST M31/documents/{id}/print-releases records one print of an M31 document (m31:print, checked by the service) and
 *   returns its copyNumber; the footer prints it.
 * - check code: GET {module}/items/{id}/evidence-requests (module request or issue permission); the evidence of the newest ISSUED
 *   request names the record. Nothing is invented: when neither read gives a value, the footer keeps "Not connected".
 */
import {call} from "../../lib/facility-configuration/api";
import {uuidV4} from "../../lib/uuid";

type Row=Record<string,unknown>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MODULE=/^M(?:21|22|23|25|29|31|37)$/;

/** Records one print release and returns its copy number, or null when the service refuses or gives none. */
export async function releasePrint(documentId:string,o:{documentVersion:number;expectedVersion:number;printPurpose:string;printKind?:"ORIGINAL"|"COPY"}):Promise<number|null>{
 if(!UUID.test(documentId))return null;
 try{
  const r=await call<Row>("M31/documents/"+documentId.toLowerCase()+"/print-releases",{method:"POST",body:{documentVersion:o.documentVersion,expectedVersion:o.expectedVersion,
   printPurpose:o.printPurpose,printKind:o.printKind??"ORIGINAL",commandId:uuidV4()}});
  const n=Number(r?.copyNumber);return Number.isInteger(n)&&n>0?n:null;
 }catch{return null;}
}

/** The check code of a record: the evidence id of its newest issued evidence request, shortened for print. null when none is issued. */
export function checkCodeFrom(rows:unknown):string|null{
 if(!Array.isArray(rows))return null;
 const issued=(rows as Row[]).filter(r=>r&&String(r.state??"")==="ISSUED"&&(r.evidence_id||r.evidenceId));
 if(!issued.length)return null;
 const id=String(issued[0].evidence_id??issued[0].evidenceId);
 return id.replace(/-/g,"").slice(0,12).toUpperCase();
}
export async function readCheckCode(module:string,itemId:string):Promise<string|null>{
 if(!MODULE.test(module)||!UUID.test(itemId))return null;
 try{return checkCodeFrom(await call<Row[]>(module+"/items/"+itemId.toLowerCase()+"/evidence-requests"));}catch{return null;}
}
