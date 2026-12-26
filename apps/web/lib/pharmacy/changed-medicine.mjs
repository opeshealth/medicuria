/**
 * A changed medicine has its own dose and its own quantity. They are always typed by the pharmacist: taking the old ones over is how "1 tablet of 500 mg" became
 * "1 tablet of 1000 mg". Nothing is proposed or worked out here.
 */
import {amountWords} from "../consultation/prescription-paper.mjs";

/** The units a dose is written in, by their code in the hospital's list. */
export const DOSE_UNITS=["TABLET","CAPSULE","MG","G","MCG","ML","UNIT","DROP","SACHET","SUPPOSITORY","AMPOULE","VIAL"];
const AMOUNT=/^[0-9]{1,14}([.][0-9]{1,4})?$/,text=v=>v===null||v===undefined?"":String(v).trim();
const good=v=>AMOUNT.test(text(v))&&Number(v)>0;
/** What is still missing in the form, in words; empty when the dose, its unit and the quantity are all there. */
export function changeMissing({dose,unit,quantity},lang){
 if(good(dose)&&text(unit)&&good(quantity))return "";
 return lang==="fr"?"Écrivez la dose du nouveau médicament, son unité et la quantité totale à remettre.":"Write the dose of the new medicine, its unit and the whole quantity to give.";
}
/** The request for a change, as the pharmacy service takes it. */
export const changeBody=(code,reason,{dose,unit,quantity})=>({substituteProductCode:code,reason:text(reason),doseValue:text(dose),doseUnitCode:text(unit),quantity:text(quantity)});
/** "1 tablet" of the new medicine from a row of the service; empty when the change was asked before doses were written with it. */
export function newDoseWords(row,lang){
 const value=text(row?.newDoseValue??row?.approvedDoseValue),unitCode=text(row?.newDoseUnitCode??row?.approvedDoseUnitCode);
 return value&&unitCode?amountWords({value:String(Number(value)),unitCode},lang):"";
}
/**
 * The prescription as the label prints it. A changed medicine gets its own dose; one supplied before doses were written with the change gets none, because
 * the prescribed dose belongs to the other medicine: the label then says that the dose is not stated.
 */
export function asGiven(rx,dispense){
 if(!rx||!text(dispense?.substitutionId))return rx;
 const value=text(dispense.newDoseValue),unitCode=text(dispense.newDoseUnitCode);
 return {...rx,dose:value&&unitCode?{value:String(Number(value)),unitCode}:null};
}
