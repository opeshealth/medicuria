export type DischargeWaitCode="waiting_for_cashier"|"billing_not_answering";
export type StayPayment={state:"CLEARED"|"WAITING_FOR_CASHIER"|"BILLING_NOT_ANSWERING"|"NOT_NEEDED";billingState:string|null};
export type WithoutPayment={basis:"URGENT_TRANSFER"|"BILLING_SILENT"|"NIGHT_RELEASE";reason:string};
export function isDischargeWait(code:unknown):code is DischargeWaitCode;
export function stayPaymentWords(payment:unknown,lang:"en"|"fr"):string|null;
export function billingStateWords(state:unknown,lang:"en"|"fr"):string;
export function dischargeStatus(row:Record<string,unknown>,lang:"en"|"fr"):{done:boolean;text:string;signed:boolean}|null;
export function withoutPayment(basis:"URGENT_TRANSFER"|"BILLING_SILENT"|"NIGHT_RELEASE",reason:string):WithoutPayment|null;
