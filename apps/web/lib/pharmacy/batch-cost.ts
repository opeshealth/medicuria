/**
 * Batch cost and margin read (operations M19 billing proxy, contract medicuria-operations-m19-batch-cost-v1). Needs m19:read on the
 * server: purchase cost is for the head of pharmacy and finance. The web computes nothing: supplier, receipt, unit cost, tariff and
 * margin all come from the server.
 */
import {call} from "../billing-and-cashier/client";
import {currencyDisplayName,formatMinor} from "../billing-and-cashier/format";

export type BatchCost={batchNo:string;productCode:string|null;received:boolean;ambiguous:boolean;supplierRef?:string|null;receiptRef?:string|null;
 receivedAt?:string|null;unit?:string|null;quantityAccepted?:number|null;unitCostMinor:number|null;currency:string|null;chargeCode:string|null;tariffPriceMinor:number|null;
 tariffCurrency:string|null;marginMinor:number|null;marginPercent:number|null};

/** The billing proxy accepts query values up to 80 characters. */
const BATCH=/^[A-Za-z0-9_.:/ -]{1,80}$/,PRODUCT=/^[A-Za-z0-9_.:-]{1,80}$/;

/** null when the batch number cannot be asked about; throws the server's refusal code (for example capability_denied). */
export async function readBatchCost(batchNo:string,productCode?:string):Promise<BatchCost|null>{
 if(!BATCH.test(batchNo))return null;
 const r=await call<BatchCost>("GET","batch-cost",{query:{batch:batchNo,product:productCode&&PRODUCT.test(productCode)?productCode:undefined}});
 if(!r.ok)throw new Error(r.code);
 await readNames();
 return r.data;
}

/**
 * The hospital's names for its currencies (M19 setting currency_display_names), read once. Whoever reads a batch cost may read the billing settings;
 * until they are read, or when they cannot be, the ISO code is shown.
 */
let names:unknown=null,asked=false;
async function readNames(){
 if(asked)return;asked=true;
 const r=await call<unknown>("GET","settings");
 if(r.ok)names=r.data;else asked=false;
}
/** The amount as the cashier shows it: "13 000 FCFA". The currency is the hospital's tariff setting, never assumed here; decimals are the currency's own. */
export function showMoney(minor:number,currency:string):string{
 const lang=typeof document!=="undefined"&&document.documentElement.lang.startsWith("fr")?"fr":"en",code=currency.trim();let digits=0;
 try{digits=new Intl.NumberFormat("en",{style:"currency",currency:code}).resolvedOptions().maximumFractionDigits??0;}catch{digits=0;}
 return formatMinor(Math.round(minor),digits,code?currencyDisplayName(names,code,lang):"",lang);
}
