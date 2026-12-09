export declare function formularyEntryOf(reference:unknown):{id:string;version:number}|null;
export declare function addDecimals(values:unknown[]):string;
export declare function usableBatch(batch:Record<string,unknown>|null|undefined,today?:string):boolean;
export declare function stockForProduct(rows:unknown,productCode:unknown,today?:string):{batches:Record<string,unknown>[];totals:{unit:string;available:string}[]};
export type PrescriptionStep="review"|"dispense"|"change";
export declare function prescriptionSteps(status:unknown,paths:Partial<Record<PrescriptionStep,string>>,allowed?:readonly string[]):PrescriptionStep[];
export declare function showDay(value:unknown,dateFormat?:string):string;
