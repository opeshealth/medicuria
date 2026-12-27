/**
 * The reader of an amount of money that a person types outside the billing pages; the billing pages use the same toMinor with their own currency list. "25 000" (any kind of space) is twenty-five thousand. "25.000" or
 * "25,000" in a currency without decimals is refused with words: it is never kept as 25, and never guessed. No rounding, no floating point.
 */
import {joinThousands,toMinor,type AmountResult} from "./billing-and-cashier/amount.ts";

/** Said when an amount is refused. */
export const AMOUNT_WORDS={en:"Check the amount: write 25000 or 25 000, without a point or a comma for thousands.",
 fr:"Vérifiez le montant : écrivez 25000 ou 25 000, sans point ni virgule pour les milliers."} as const;

/** Names the number that cannot be read and says how to write it. whole: the box takes no decimals. The value is never guessed. */
export const numberUnread=(lang:string,label:string,whole=false):string=>lang==="fr"
 ?`${label} : ce nombre n’a pas pu être lu. Écrivez ${whole?"un nombre entier, sans point ni virgule":"des chiffres, sans point ni virgule pour les milliers"} : 5000 ou 5 000.`
 :`${label}: this number cannot be read. Write ${whole?"a whole number, without a point or a comma":"figures, without a point or a comma for thousands"}: 5000 or 5 000.`;

/** Decimal places of a currency (ISO 4217); null when the code is not one. */
export function amountDigits(currency:string|null|undefined):number|null{
 const c=(currency??"").trim().toUpperCase();
 if(!/^[A-Z]{3}$/.test(c))return null;
 try{return new Intl.NumberFormat("en",{style:"currency",currency:c}).resolvedOptions().maximumFractionDigits??null;}catch{return null;}
}
/** The amount in the smallest unit, or why it is refused. */
export const typedMinor=(text:string,currency:string|null|undefined):AmountResult=>toMinor(text,amountDigits(currency));
/** The amount as a plain decimal text in the main unit ("25000", "12.5"), as the pay service takes it; null when it is refused. While the currency is not
 * known, two decimals at most: three figures after a point are thousands. */
export function typedMajor(text:string,currency:string|null|undefined):string|null{
 const s=joinThousands(text);
 return toMinor(s,amountDigits(currency)??2).ok?s.replace(",","."):null;
}
