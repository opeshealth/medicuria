// A quantity with its unit as staff read it: "6 units" and « 6 unités », where the service sends 6.0000 and UNIT.
import {amountWords} from "../consultation/prescription-paper.mjs";
/** @param {unknown} quantity @param {unknown} unit the unit code of the record @param {"en"|"fr"} lang */
export function quantityWords(quantity,unit,lang){
 const n=Number(quantity),given=quantity!==null&&quantity!==undefined&&String(quantity).trim()!=="";
 return amountWords({value:given?(Number.isFinite(n)?String(+n.toFixed(4)):String(quantity)):"",unitCode:unit===null||unit===undefined?"":String(unit)},lang);
}
/** Whether a batch is recorded in the unit of the prescription. A unit that is not written hides nothing: the service decides. */
export const sameUnit=(a,b)=>{const x=String(a??"").trim().toUpperCase(),y=String(b??"").trim().toUpperCase();return !x||!y||x===y;};
/** Why boxes on the shelf cannot be given: they were recorded in another unit than prescriptions use, with what to do about it. */
export function otherUnitWords(batchNo,batchUnit,unit,lang){
 const word=u=>quantityWords(2,u,lang).replace(/^2 ?/,"");
 return lang==="fr"?`Le lot ${batchNo} est enregistré en ${word(batchUnit)}, l’ordonnance en ${word(unit)}. Il ne peut pas être remis. Sortez-le du stock, puis réceptionnez-le de nouveau en ${word(unit)}.`
  :`Batch ${batchNo} is recorded in ${word(batchUnit)}, the prescription in ${word(unit)}. It cannot be given. Take it out of stock, then receive it again in ${word(unit)}.`;
}
