// Whether the hospital chose the ledger account a money step books on (Billing setup, System accounts). Without it the service refuses the step, so
// the form says so before the cashier takes the money. The service keeps the last word.
export type PostingRole="PATIENT_DEPOSITS"|"SUPPLIER_PAYABLE";
/** True only when the list was read and holds no approved account for the role: a list not read yet, or not answered, closes nothing. */
export function accountMissing(list:unknown,role:PostingRole):boolean{
 return Array.isArray(list)&&!list.some(x=>x&&typeof x==="object"&&(x as Record<string,unknown>).role===role&&(x as Record<string,unknown>).status==="ACTIVE");
}
/** What to do about it, for the person at the till and for the person who approves a supplier bill. */
export const ACCOUNT_MISSING:Record<PostingRole,string>={
 PATIENT_DEPOSITS:"Do not take this money yet: it cannot be recorded. The hospital has not chosen the account that holds patient deposits. The finance manager sets it in Billing setup, under System accounts, and another person approves it.",
 SUPPLIER_PAYABLE:"This bill cannot be approved yet. The hospital has not chosen the account for money owed to suppliers. The finance manager sets it in Billing setup, under System accounts, and another person approves it."};
