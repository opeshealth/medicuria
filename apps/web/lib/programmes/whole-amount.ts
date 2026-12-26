/**
 * An amount typed on the programme pages, in the smallest unit of the currency. Digits only, or thousands separated by spaces as they are written here
 * ("1 500 000"). A point or a comma is never read: "1.500" is one and a half for one reader and fifteen hundred for another, so it is refused in words.
 */
export type WholeAmount={ok:true;minor:number}|{ok:false;reason:"empty"|"format"|"too_large"};
/** The largest amount the programme service keeps (12 digits). */
const MOST=999_999_999_999;
const GROUPED=/^\d{1,3}(?:[ \u00a0\u2009\u202f]\d{3})+$/;
export function wholeAmount(typed:string|null|undefined):WholeAmount{
 const s=(typed??"").trim();
 if(!s)return {ok:false,reason:"empty"};
 if(!/^\d+$/.test(s)&&!GROUPED.test(s))return {ok:false,reason:"format"};
 const minor=Number(s.replace(/\D/g,""));
 return minor>MOST?{ok:false,reason:"too_large"}:{ok:true,minor};
}
const RULE=["Whole number, for example 15000 or 15 000. No point and no comma.","Nombre entier, par exemple 15000 ou 15 000. Ni point ni virgule."];
const WORDS:Record<"format"|"too_large",string[]>={
 format:["This amount cannot be read. Write it as 15000 or 15 000, without a point, a comma or a letter.","Ce montant est illisible. Écrivez 15000 ou 15 000, sans point, virgule ni lettre."],
 too_large:["This amount is too large.","Ce montant est trop élevé."]};
/** What stands under the box: the rule, or what is wrong with the amount typed. */
export function amountHint(typed:string|undefined,lang:"en"|"fr"):string{
 const a=wholeAmount(typed);return (a.ok||a.reason==="empty"?RULE:WORDS[a.reason])[lang==="fr"?1:0];
}
export type RemittanceRow={claimRef:string;claimedMinor:number;paidMinor:number};
/** The lines of a remittance, "claim | claimed | paid". One line that cannot be read is named by its number, and nothing is sent. */
export function remittanceRows(typed:string[],lang:"en"|"fr"):{rows:RemittanceRow[];problem:string|null}{
 const rows:RemittanceRow[]=[];
 for(const [i,line] of typed.entries()){
  const parts=line.split("|").map(x=>x.trim()),claimed=wholeAmount(parts[1]),paid=wholeAmount(parts[2]);
  if(parts.length!==3||!parts[0]||!claimed.ok||!paid.ok)
   return {rows:[],problem:lang==="fr"?`La ligne ${i+1} est illisible : écrivez demande | réclamé | payé, avec des montants comme 15000 ou 15 000, sans point ni virgule.`
    :`Line ${i+1} cannot be read: write claim | claimed | paid, with amounts such as 15000 or 15 000, without a point or a comma.`};
  rows.push({claimRef:parts[0],claimedMinor:claimed.minor,paidMinor:paid.minor});
 }
 return {rows,problem:null};
}
