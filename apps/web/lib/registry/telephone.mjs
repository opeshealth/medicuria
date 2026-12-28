/**
 * Whether what was typed looks like a telephone, for the front desk (28 December 2026: "abc12" was kept as a phone).
 * A local number is Cameroon's: nine digits that start with 6 (mobile) or 2 (fixed), with or without 237 in front. Any other country is written with
 * + or 00 and its code. Two numbers in one box ("677 12 34 56 / 699 00 00 00") stay accepted, as the register has always kept them.
 * Display check only: an empty box is not looked at here, and the services keep their own rules.
 */
const oneNumber=text=>{
 const n=text.replace(/[\s().\-/]/g,"").replace(/^00/,"+");
 return /^(?:\+?237)?[26]\d{8}$/.test(n)||/^\+(?!237)[1-9]\d{7,14}$/.test(n);
};
export function looksLikeTelephone(text){
 const typed=String(text??"").trim();
 if(!typed)return false;
 if(oneNumber(typed))return true;
 const parts=typed.split(/[/,;]|\s(?:ou|or)\s/i).map(p=>p.trim()).filter(Boolean);
 return parts.length>1&&parts.every(oneNumber);
}
export const telephoneWords=lang=>lang==="fr"
 ?"Écrivez un numéro de téléphone : 9 chiffres commençant par 6 ou 2, ou + et l’indicatif du pays. Sans numéro, laissez vide."
 :"Write a telephone number: 9 digits starting with 6 or 2, or + and the country code. Leave it empty if there is none.";
