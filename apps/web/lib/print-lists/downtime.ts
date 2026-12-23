/**
 * Paper sheets for the hours when the computers cannot be used: blank numbered lines per desk, printed beforehand and kept there. Nothing is read
 * from any service. The reference of each print is the number of the sheet; the real time is written on the line, and the last column is
 * filled when the line has been copied into the system.
 */
import type {Bi,Col,Lang,Sheet} from "../../components/print-lists/types";

type Column=[label:Bi,width?:string];
export type Downtime={id:string;ref:string;title:Bi;say:Bi;lines:number;cols:Column[];notes:Bi[]};
const REAL:Column=[["Real date and time","Date et heure réelles"],"9%"],WHO:Column=[["Patient name and record number","Nom du patient et n° de dossier"],"17%"],BED:Column=[["Bed","Lit"],"5%"],
 ENTERED:Column=[["Entered in the system: when, by","Saisi dans le système : quand, par"],"11%"],BY:Column=[["Written by","Écrit par"],"8%"];
const SIGNS:Column[]=[[["Blood pressure","Tension"]],[["Pulse","Pouls"]],[["Breathing","Fréq. resp."]],[["°C","°C"]],[["SpO2, air or oxygen","SpO2, air ou oxygène"]],[["Alert, voice, pain, none","Éveillé, voix, douleur, aucune"]]];
export const DOWNTIME_SHEETS:readonly Downtime[]=[
 {id:"downtime-registration",ref:"PAPREG",title:["Paper sheet: reception","Feuille papier : accueil"],say:["Patients who arrive while the computers are down","Patients arrivés pendant une panne informatique"],lines:14,
  cols:[REAL,[["Full name","Nom complet"],"20%"],[["Sex, M or F","Sexe, M ou F"]],[["Date of birth or age","Date de naissance ou âge"]],[["Telephone","Téléphone"]],[["Reason for coming","Motif de la visite"],"20%"],[["Emergency, yes or no","Urgence, oui ou non"]],BY,ENTERED],
  notes:[["Search for the patient before registering, so that nobody gets a second record.","Cherchez le patient avant de l’enregistrer, pour ne pas créer un deuxième dossier."]]},
 {id:"downtime-triage",ref:"PAPTRI",title:["Paper sheet: triage","Feuille papier : tri"],say:["Complaint, vital signs and priority","Plainte, constantes et priorité"],lines:12,
  cols:[REAL,WHO,[["Main complaint","Plainte principale"],"14%"],[["Allergies","Allergies"]],...SIGNS,[["Priority","Priorité"]],BY,ENTERED],
  notes:[["In the system, press “Copied from a paper sheet” and give the real time and the number of this sheet.","Dans le système, appuyez sur « Recopié d’une feuille papier » et donnez l’heure réelle et le numéro de cette feuille."]]},
 {id:"downtime-vital-signs",ref:"PAPVIT",title:["Paper sheet: vital signs","Feuille papier : constantes"],say:["Rounds on the ward","Tours de surveillance dans le service"],lines:14,
  cols:[REAL,WHO,BED,...SIGNS,[["Doctor told: who, when","Médecin prévenu : qui, quand"]],BY,ENTERED],
  notes:[["In the system, give the real time and the number of this sheet.","Dans le système, donnez l’heure réelle et le numéro de cette feuille."]]},
 {id:"downtime-orders",ref:"PAPORD",title:["Paper sheet: orders","Feuille papier : demandes et prescriptions"],say:["Laboratory, imaging and medicines asked for on paper","Analyses, imagerie et médicaments demandés sur papier"],lines:12,
  cols:[REAL,WHO,[["Allergies","Allergies"]],[["Test, examination or medicine (dose, route, how often, how long)","Analyse, examen ou médicament (dose, voie, fréquence, durée)"],"26%"],[["Urgent, yes or no","Urgent, oui ou non"]],[["Doctor, name and signature","Médecin, nom et signature"]],[["Paid, receipt number","Payé, n° de reçu"]],ENTERED],
  notes:[["The system cannot check allergies, interactions or doses on paper: check them by hand.","Sur papier, le système ne vérifie ni les allergies, ni les interactions, ni les doses : vérifiez-les à la main."]]},
 {id:"downtime-results",ref:"PAPRES",title:["Paper sheet: results","Feuille papier : résultats"],say:["Results given while the computers are down","Résultats donnés pendant une panne informatique"],lines:14,
  cols:[REAL,WHO,[["Sample or examination number","N° d’échantillon ou d’examen"]],[["Test or examination","Analyse ou examen"],"13%"],[["Result with unit","Résultat avec unité"],"15%"],[["Critical: told to whom, when","Critique : annoncé à qui, quand"]],[["Checked by","Vérifié par"]],BY,ENTERED],
  notes:[["A critical result is told to the doctor at once, by voice.","Un résultat critique est annoncé tout de suite au médecin, de vive voix."]]},
 {id:"downtime-notes",ref:"PAPNOT",title:["Paper sheet: notes","Feuille papier : notes"],say:["Consultation and ward notes","Notes de consultation et du service"],lines:7,
  cols:[REAL,WHO,[["Note","Note"],"50%"],[["Name and signature","Nom et signature"]],ENTERED],
  notes:[["When the note is copied, press “Copied from a paper sheet” and give the real time and the number of this sheet.","En recopiant la note, appuyez sur « Recopié d’une feuille papier » et donnez l’heure réelle et le numéro de cette feuille."]]},
 {id:"downtime-doses",ref:"PAPDOS",title:["Paper sheet: medicines given","Feuille papier : médicaments donnés"],say:["Doses given or not given","Doses données ou non données"],lines:14,
  cols:[REAL,WHO,BED,[["Medicine","Médicament"],"15%"],[["Dose and route","Dose et voie"]],[["Given, or why not","Donné, ou pourquoi non"],"13%"],[["Given by","Donné par"]],[["Witness (controlled medicine)","Témoin (médicament contrôlé)"]],ENTERED],
  notes:[["In the system, record the dose as given during a downtime, with the number of this sheet as its reference.","Dans le système, enregistrez la dose comme donnée pendant une panne, avec le numéro de cette feuille comme référence."]]},
 {id:"downtime-cashier",ref:"PAPCSH",title:["Paper sheet: cashier","Feuille papier : caisse"],say:["Payments received while the computers are down","Paiements reçus pendant une panne informatique"],lines:14,
  cols:[REAL,WHO,[["What is paid","Ce qui est payé"],"20%"],[["Amount","Montant"]],[["Cash, mobile money, card","Espèces, mobile money, carte"]],[["Paper receipt number","N° du reçu papier"]],[["Cashier","Caissier"]],ENTERED],
  notes:[["Count the paper payments with the cash of the same shift.","Comptez les paiements sur papier avec la caisse du même poste."]]},
];
/** A no-break space: a line to write on, not "nothing recorded". */
const TO_WRITE="\u00a0";
export function downtimeSheet(d:Downtime,lang:Lang):Sheet{
 const i=lang==="fr"?1:0,cols:Col[]=d.cols.map(([label,width])=>({label,width})),line="____________________";
 return {cols,blank:true,sections:[{rows:Array.from({length:d.lines},()=>cols.map(()=>TO_WRITE))}],
  facts:[[["Desk or ward","Bureau ou service"][i],line],[["Computers down from","Panne depuis"][i],line],[["Until","Jusqu’à"][i],line]],
  notes:[...d.notes.map(n=>n[i]),["The reference at the top is the number of this sheet. Print a new one for each sheet: a photocopy would carry the same number.","La référence en haut est le numéro de cette feuille. Imprimez une nouvelle feuille à chaque fois : une photocopie porterait le même numéro."][i],
   ["Keep the sheet after its lines are entered in the system.","Conservez la feuille après la saisie de ses lignes dans le système."][i]]};
}
