/** The printed radiology report is the hospital catalogue form P05 (Radiology report), bound to the imaging request by its reference (audit W5-08). */
export const IMAGING_REPORT_PRINT_CODE="P05";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function imagingPrintPath(requestId:string):string{
 return uuid.test(requestId)?"/workforce/printables/radiology/radiology-report?ref="+requestId.toLowerCase():"";
}
