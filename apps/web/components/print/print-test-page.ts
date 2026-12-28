/** The test page of the control panel: one report with a little of everything, so that each printing choice can be seen. It holds no patient and says so. */
import {docFromReport} from "./print-adapters.ts";
import type {Cell,PrintDoc,Say} from "./print-doc.ts";
import type {ColourName,Meaning} from "./print-colours.ts";

const s=(en:string,fr:string)=>({en,fr});
type Two={en:string;fr:string};
/** The colour code in words: the name of each meaning, when it is used, and a real word that stands on papers. Control panel and test page show the same. */
export const COLOUR_WORDS:{colour:ColourName;tone?:Meaning;name:Two;use:Two;sample:Two}[]=[
 {colour:"colourCritical",tone:"critical",name:s("Critical","Critique"),use:s("A life may be at risk: act now. Always a red.","Une vie peut être en danger : agir tout de suite. Toujours un rouge."),sample:s("Critical result","Résultat critique")},
 {colour:"colourUrgent",tone:"urgent",name:s("Urgent","Urgent"),use:s("Before anything routine: urgent requests, overdue bills.","Avant tout ce qui est courant : demandes urgentes, factures en retard."),sample:s("Overdue","En retard")},
 {colour:"colourAttention",tone:"attention",name:s("Waiting or attention","En attente ou à surveiller"),use:s("Waited for, late, outside the usual values, warnings.","Attendu, tardif, hors des valeurs usuelles, avertissements."),sample:s("Waited for","Attendu")},
 {colour:"colourDone",tone:"done",name:s("Done or in order","Fait ou en ordre"),use:s("Finished, paid, normal, approved.","Terminé, payé, normal, approuvé."),sample:s("Paid","Payé")},
 {colour:"colourInfo",tone:"info",name:s("Information","Information"),use:s("Routine or under way.","Courant ou en cours."),sample:s("In progress","En cours")},
 {colour:"colourOff",tone:"off",name:s("Not live","Sans effet"),use:s("Draft, cancelled, closed.","Brouillon, annulé, fermé."),sample:s("Cancelled","Annulé")},
 {colour:"colourNegative",name:s("Amount below zero","Montant négatif"),use:s("A negative amount or balance, with its minus sign. Always a red.","Un montant ou solde négatif, avec son signe moins. Toujours un rouge."),sample:s("−12 500","−12 500")},
 {colour:"colourMain",name:s("Main colour","Couleur principale"),use:s("Letterhead, titles and headings of tables.","En-tête, titres et en-têtes des tableaux."),sample:s("Title of a paper","Titre d’un papier")},
];
/** The value of a sample as an area would give it. */
const sampleCell=(x:typeof COLOUR_WORDS[number]):Cell=>x.tone?{text:x.sample,tone:x.tone}:x.colour==="colourNegative"?{text:x.sample,negative:true}:{text:s("As the titles of this page","Comme les titres de cette page"),strong:true};
/** A small paper beside the colours of the control panel. It holds no patient. */
export function colourSample():PrintDoc{
 return {kind:"document",bilingual:true,business:true,title:s("Sample paper","Papier d’exemple"),number:"000",meta:[[s("State","État"),{text:s("Cancelled","Annulé"),tone:"off"}]],
  warnings:[{text:s("Critical warning: act now","Avertissement critique : agir tout de suite"),tone:"critical"},s("Not final: a result is waited for","Pas définitif : un résultat est attendu")],
  sections:[{type:"table",columns:[s("Meaning","Signification"),s("On paper","Sur le papier")],rows:COLOUR_WORDS.map((x):Cell[]=>[x.name,sampleCell(x)])},{type:"totals",rows:[{label:s("Balance","Solde"),value:-12500,strong:true}]}],record:"none"};
}
export function testPage():PrintDoc{
 const rows=[[s("Consultation","Consultation"),12,5000],[s("Laboratory","Laboratoire"),7,3500],[s("Imaging","Imagerie"),3,15000],[s("Pharmacy","Pharmacie"),18,2250]] as [Say,number,number][];
 return docFromReport({title:s("Printer test page","Page de test d’impression"),period:s("no real data","aucune donnée réelle"),filters:[s("example figures only","chiffres d’exemple seulement")],record:{kind:"PRINT_TEST",ref:null},
  figures:[{label:s("Lines","Lignes"),value:rows.length},{label:s("Items","Éléments"),value:rows.reduce((n,r)=>n+r[1],0)},{label:s("Example total","Total d’exemple"),value:rows.reduce((n,r)=>n+r[1]*r[2],0)}],
  tables:[{title:s("What the colours mean","Ce que signifient les couleurs"),columns:[s("Meaning","Signification"),s("On paper","Sur le papier"),s("When","Quand")],rows:COLOUR_WORDS.map((x):Cell[]=>[x.name,sampleCell(x),x.use])},
   {title:s("Table","Tableau"),columns:[s("Service","Service"),s("Number","Nombre"),s("Unit price","Prix unitaire"),s("Amount","Montant")],rows:rows.map(([a,n,p])=>[a,n,p,n*p]),totals:[[s("Total","Total"),rows.reduce((n,r)=>n+r[1],0),null,rows.reduce((n,r)=>n+r[1]*r[2],0)]]}],
  charts:[{title:s("Chart","Graphique"),points:rows.map(([label,value])=>({label,value}))}],
  notes:[s("Letters with accents: é è ê ç à ù œ É.","Lettres accentuées : é è ê ç à ù œ É."),s("The logo, the lines, the margins, the colours and the page number are those chosen in the control panel.","Le logo, les lignes, les marges, les couleurs et le numéro de page sont ceux choisis dans le panneau de configuration.")],
  signs:"standard",more:{bilingual:true,business:true}});
}
