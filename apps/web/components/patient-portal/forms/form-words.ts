/** Words of the frame of a public blank form, on the screen and on paper. */
export type FormLocale="en"|"fr";
export const FRAME_TEXT:Record<FormLocale,{back:string;print:string;blank:string;version:string;page:string}>={
 en:{back:"All hospital forms",print:"Print",blank:"Blank form, no personal information",version:"version",page:"Form"},
 fr:{back:"Tous les formulaires de l'hôpital",print:"Imprimer",blank:"Formulaire vierge, sans information personnelle",version:"version",page:"Formulaire"}
};
export const SIGN={en:{signature:"Signature",date:"Date",name:"Full name"},fr:{signature:"Signature",date:"Date",name:"Nom et prénoms"}};
