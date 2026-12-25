// A quantity with its unit as staff read it: "6 units" and « 6 unités », where the service sends 6.0000 and UNIT.
import {amountWords} from "../consultation/prescription-paper.mjs";
/** @param {unknown} quantity @param {unknown} unit the unit code of the record @param {"en"|"fr"} lang */
export function quantityWords(quantity,unit,lang){
 const n=Number(quantity),given=quantity!==null&&quantity!==undefined&&String(quantity).trim()!=="";
 return amountWords({value:given?(Number.isFinite(n)?String(+n.toFixed(4)):String(quantity)):"",unitCode:unit===null||unit===undefined?"":String(unit)},lang);
}
