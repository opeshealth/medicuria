/**
 * What staff type at the bench, turned into the shapes the laboratory service keeps (LabOrderService and LabResultService: a container and a
 * method are codes without spaces, a unit has no space, a number uses a decimal point). Pure, so it is unit tested. The meaning of a number is
 * never changed: a text that could be read in two ways is refused with the reason, never guessed.
 */
const code=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"");
/** "EDTA tube" -> EDTA_TUBE. Empty when nothing can be kept (no letter or digit, or too long). Something already written as a code is kept as typed. */
export function asKeptCode(typed){
 const v=String(typed??"").trim();
 if(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(v))return v;
 const c=code(v);return c.length<=64?c:"";
}
/** The usual tubes and pots, offered while typing. Suggestions only: any other container can be written. */
export const CONTAINERS=[["EDTA tube (purple cap)","Tube EDTA (bouchon violet)"],["Dry tube (red cap)","Tube sec (bouchon rouge)"],["Gel tube (yellow cap)","Tube avec gel (bouchon jaune)"],
 ["Citrate tube (blue cap)","Tube citraté (bouchon bleu)"],["Fluoride tube (grey cap)","Tube fluoré (bouchon gris)"],["Heparin tube (green cap)","Tube hépariné (bouchon vert)"],
 ["Blood culture bottle","Flacon d’hémoculture"],["Urine pot","Pot à urine"],["Sterile urine pot","Pot à urine stérile"],["Stool pot","Pot à selles"],["Sputum pot","Pot à crachats"],["Swab","Écouvillon"],["Slide","Lame"]];
/**
 * A measured number as typed: {ok:true,value} with a decimal point, or {ok:false,why}. "5,4" is 5.4. A comma followed by exactly three digits
 * ("1,234") may be one thousand two hundred and thirty-four or 1.234, so it is refused as "ambiguous"; "0,123" can only be a decimal.
 */
export function readNumber(typed){
 const v=String(typed??"").trim();
 if(/^-?\d{1,18}(\.\d{1,12})?$/.test(v))return {ok:true,value:v};
 if(/^-?[1-9]\d{0,2}(,\d{3})+$/.test(v))return {ok:false,why:"ambiguous"};
 if(/^-?\d{1,18},\d{1,12}$/.test(v))return {ok:true,value:v.replace(",",".")};
 return {ok:false,why:"number"};
}
/** A unit without spaces: "g / dL" is g/dL, "mm Hg" is mmHg, "cells per field" is cells/field. Empty when nothing is left or it is too long. */
export function keptUnit(typed){
 const u=String(typed??"").trim().replace(/\s+(?:per|par)\s+/gi,"/").replace(/\s+/g,"");
 return u.length<=64?u:"";
}
