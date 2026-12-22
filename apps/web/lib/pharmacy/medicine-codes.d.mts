type Batch=Record<string,unknown>;
export function batchCodes(batch:Batch):string[];
export function isBatchOf(batch:Batch,code:unknown):boolean;
export function mayBeBatchOf(batch:Batch,code:unknown):boolean;
export function medicineKey(batch:Batch):string;
