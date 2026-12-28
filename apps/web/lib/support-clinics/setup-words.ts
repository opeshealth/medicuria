/** A list the service will not give until the hospital has set something up: what is missing and who puts it right, instead of "could not be read". */
const WORDS:Record<string,{en:string;fr:string}>={
 setting_not_approved:{en:"This list opens once the hospital has approved two meal settings: how old an allergy check may be, and the meal time limit. The hospital director or an administrator enters them in the settings of diets and kitchen, and a second person approves.",
  fr:"Cette liste s’ouvrira quand l’hôpital aura approuvé deux réglages des repas : l’âge maximal du contrôle des allergies et l’heure limite du repas. Le directeur de l’hôpital ou un administrateur les saisit dans les paramètres des régimes et de la cuisine, et une seconde personne les approuve."},
};
export const setupWords=(code:string):{en:string;fr:string}|undefined=>Object.hasOwn(WORDS,code)?WORDS[code]:undefined;
