/**
 * Batch cost and margin read (operations M19 billing proxy, contract medicuria-operations-m19-batch-cost-v1). Needs m19:read on the
 * server: purchase cost is for the head of pharmacy and finance. The web computes nothing: supplier, receipt, unit cost, tariff and
 * margin all come from the server.
 */
import {call} from "../billing-and-cashier/client";

export type BatchCost={batchNo:string;productCode:string|null;received:boolean;ambiguous:boolean;supplierRef?:string|null;receiptRef?:string|null;
 receivedAt?:string|null;unit?:string|null;unitCostMinor:number|null;currency:string|null;chargeCode:string|null;tariffPriceMinor:number|null;
 tariffCurrency:string|null;marginMinor:number|null;marginPercent:number|null};

/** The billing proxy accepts query values up to 80 characters. */
const BATCH=/^[A-Za-z0-9_.:/ -]{1,80}$/,PRODUCT=/^[A-Za-z0-9_.:-]{1,80}$/;

/** null when the batch number cannot be asked about; throws the server's refusal code (for example capability_denied). */
export async function readBatchCost(batchNo:string,productCode?:string):Promise<BatchCost|null>{
 if(!BATCH.test(batchNo))return null;
 const r=await call<BatchCost>("GET","batch-cost",{query:{batch:batchNo,product:productCode&&PRODUCT.test(productCode)?productCode:undefined}});
 if(!r.ok)throw new Error(r.code);
 return r.data;
}

/** The amount as the server gives it, in its own currency code (the currency is the hospital's tariff setting, never assumed here). */
export function showMoney(minor:number,currency:string):string{
 return Math.round(minor).toLocaleString("en-US").replace(/,/g," ")+(currency?" "+currency:"");
}
