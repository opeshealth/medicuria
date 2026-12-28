/** The medicines of a printed prescription, for every page that prints one: signed orders in force, how to take each, how much, who signed and when. */
import {showDate} from "../../lib/facility-profile";
import type {PaperLine} from "../../lib/consultation/prescription-paper.mjs";
import type {Cell,Section} from "../print/print-doc";

/** The allergies beside the patient, always bold; a substance already marked (!) is not marked twice. */
export const paperAllergy=(text:string,known:boolean):Cell=>known?{text,strong:true,alert:!text.includes("(!)")}:text;
export function paperMedicines(title:string,lines:PaperLine[],fr:boolean,who:(id:string)=>string):Section{
 return {type:"table",title,empty:fr?"Aucune prescription signée en vigueur.":"No signed prescription in force.",
  columns:[{label:fr?"Médicament":"Medicine",width:30},{label:fr?"Comment le prendre":"How to take it",width:32},{label:fr?"Quantité à délivrer":"Quantity to dispense",align:"left",width:16},{label:fr?"Prescrit par":"Prescribed by",width:22}],
  rows:lines.map(m=>[{text:m.medication||"—",strong:true},m.how,m.quantity,{text:who(m.prescriberId),note:m.signedAt?(fr?"le ":"on ")+showDate(m.signedAt,fr?"fr":"en"):null}])};
}
