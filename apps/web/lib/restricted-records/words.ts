/** Restricted records: the reasons a person can give, the reasons for a mark, and the words of the question and the list. Codes are what the service stores. */
export type Lang="en"|"fr";
type Words={en:string;fr:string};
export const OPEN_REASONS:readonly {code:string;words:Words}[]=[
 {code:"TREATING_PATIENT",words:{en:"I am treating this patient",fr:"Je soigne ce patient"}},
 {code:"EMERGENCY_CARE",words:{en:"Emergency",fr:"Urgence"}},
 {code:"TEST_OR_MEDICINE",words:{en:"A test or a medicine for this patient",fr:"Un examen ou un médicament pour ce patient"}},
 {code:"OFFICE_WORK",words:{en:"Reception, billing or records work",fr:"Travail d’accueil, de facturation ou d’archives"}},
];
/** Said in the person's own words. */
export const OTHER="OTHER_REASON";
export const MARK_REASONS:readonly {code:string;words:Words}[]=[
 {code:"STAFF_MEMBER",words:{en:"Member of staff or their family",fr:"Membre du personnel ou de sa famille"}},
 {code:"PATIENT_REQUEST",words:{en:"The patient asked for it",fr:"À la demande du patient"}},
 {code:"KNOWN_PERSON",words:{en:"Well-known person",fr:"Personne connue"}},
 {code:"PROTECTION",words:{en:"Protection of the patient",fr:"Protection du patient"}},
 {code:"NO_LONGER_NEEDED",words:{en:"No longer needed",fr:"N’est plus nécessaire"}},
];
const ALL=new Map([...OPEN_REASONS,...MARK_REASONS,{code:OTHER,words:{en:"Another reason",fr:"Autre motif"}}].map(r=>[r.code,r.words]));
export const reasonWords=(code:string|null,lang:Lang):string=>code===null?(lang==="fr"?"Aucun motif demandé":"No reason was asked"):ALL.get(code)?.[lang]??code.toLowerCase().replaceAll("_"," ");
export const TEXT={
 en:{title:"Why are you opening this record?",body:"The privacy officer marked this record. Choose your reason: it is written down with your name, and the record opens.",patient:"Patient",
  other:"Another reason",otherLabel:"Your reason",send:"Open the record",notNow:"Not now",saving:"Saving…",failed:"The reason could not be saved. Try again.",short:"Write a few words.",
  saved:"Your reason is saved.",again:"A part of this page stopped waiting. Read the page again to see the record.",readAgain:"Read the page again",close:"Close"},
 fr:{title:"Pourquoi ouvrez-vous ce dossier ?",body:"Le responsable de la confidentialité a marqué ce dossier. Choisissez votre motif : il est enregistré avec votre nom, puis le dossier s’ouvre.",patient:"Patient",
  other:"Autre motif",otherLabel:"Votre motif",send:"Ouvrir le dossier",notNow:"Pas maintenant",saving:"Enregistrement…",failed:"Le motif n’a pas pu être enregistré. Réessayez.",short:"Écrivez quelques mots.",
  saved:"Votre motif est enregistré.",again:"Une partie de cette page a cessé d’attendre. Relisez la page pour voir le dossier.",readAgain:"Relire la page",close:"Fermer"},
} as const;
