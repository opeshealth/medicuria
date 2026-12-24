// Which stock batches belong to a medicine.
// Types only: the code and the reasons are in medicine-codes.mjs; a change there is made here too.
type Batch=Record<string,unknown>;
export function batchCodes(batch:Batch):string[];
export function isBatchOf(batch:Batch,code:unknown):boolean;
export function mayBeBatchOf(batch:Batch,code:unknown):boolean;
export function medicineKey(batch:Batch):string;
