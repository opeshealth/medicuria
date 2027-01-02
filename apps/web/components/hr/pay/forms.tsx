"use client";
/**
 * The forms of 11-payroll.html that no service receives yet. Each is drawn in full, field for field, in English and French; Save stays off with the
 * reason written in the dialog, and nothing is sent anywhere. A form that a service does receive lives next to its screen.
 */
import {monthFromToday,overtimeBandWords,payWays} from "./data";
import {usePaySettings,useStaffOptions} from "./hooks";
import {PayForm,usePay,type FieldSpec,type Values} from "./kit";
import {localiseCurrency} from "../../../lib/facility-currency";
import {useFacilityProfile} from "../../../lib/facility-profile";

export type NcKind="gradeNew"|"gradeChange"|"stepChange"|"typeNew"|"allowanceGive"|"overtime"|"loan"|"rates"|"accountNew"|"partAdd"|"partCorrect"|"settlementNew"
 |"finalSettle"|"bankAdd"|"answer"|"ask"|"attach"|"check"|"putInUse"|"advanceAsk"|"settlementPaid";

/** `onSend`: when a service receives this form, the caller passes the call; Save is then on and nothing else about the form changes. */
/** Where the standard figure of a field of the rates form comes from. The accountant confirms it; another person approves the rates. */
const RATE_SOURCE:Record<string,[string,string]>={
 ...Object.fromEntries(["cnpsEmp","cnpsEr","family","accident","cnpsCap"].map(k=>[k,["Cameroon CNPS law","loi CNPS du Cameroun"]])),
 proExp:["General Tax Code, DGI","Code général des impôts, DGI"],allowance:["General Tax Code, DGI","Code général des impôts, DGI"],cac:["General Tax Code, 10 % of the income tax","Code général des impôts, 10 % de l’IRPP"],
 taxFrom:["Ministry of Finance, 62,000 threshold","ministère des Finances, seuil de 62 000"]};
/** The rates form says of each figure it was opened with that it is a standard value, until somebody writes another one. */
export const standardHint=(name:string,start:string|undefined,now:string|undefined,l:(en:string,fr:string)=>string):string|undefined=>{
 const src=RATE_SOURCE[name];
 return src&&start&&now===start?l(`Standard value, to be confirmed by the accountant. Source: ${src[0]}.`,`Valeur standard, à confirmer par le comptable. Source : ${src[1]}.`):undefined;};

export function NcForm({kind,onClose,code,staffId,onSend,gradeOptions,first,initial}:{kind:NcKind;onClose:()=>void;code?:string;staffId?:string;onSend?:(v:Values)=>Promise<string|null>;
 /** approved salary grades (value = grade id), with the highest step of each, for "Change grade or step" (V737) */
 gradeOptions?:[string,string,number?][];
 /** fields the service needs before the drawn ones, and the values the form opens with */
 first?:FieldSpec[];initial?:Values}){
 const {t,l}=usePay();
 const staff=useStaffOptions();
 // Hours of the overtime bands and the ways of paying are hospital settings. Somebody's own account form is not read for them: that person may not read settings.
 const settings=usePaySettings(kind==="rates"||kind==="overtime"||kind==="accountNew"&&!staffId);
 const bands=overtimeBandWords(settings),ways=payWays(settings);
 // 11-payroll draws money fields with the currency, e.g. "Monthly salary (XAF)": the facility currency setting, never a fixed XAF.
 const hospital=useFacilityProfile();const cur=(text:string)=>localiseCurrency(text+" ({currency})",hospital.values.defaultCurrency);
 const who:FieldSpec={name:"staff",label:l("Employee","Employé"),type:"select",required:true,value:staffId,
  options:staff.items.map(s=>({value:s.id,label:`${s.familyName} ${s.givenName} · ${s.staffNumber}`}))};
 const why:FieldSpec={name:"why",label:l("Why","Motif"),type:"area",required:true};
 const months:FieldSpec={name:"month",label:l("Month","Mois"),type:"select",required:true,options:[]};
 const n=(name:string,label:string,more?:Partial<FieldSpec>):FieldSpec=>({name,label,type:"number",required:true,...more});
 const txt=(name:string,label:string,more?:Partial<FieldSpec>):FieldSpec=>({name,label,required:true,...more});
 const sel=(name:string,label:string,options:[string,string][],more?:Partial<FieldSpec>):FieldSpec=>({name,label,type:"select",required:true,options:options.map(([value,label])=>({value,label})),...more});
 const send=l("Send for approval","Envoyer pour approbation"),save=l("Save","Enregistrer");
 const off=t("nc.formOff");
 const spec:Record<NcKind,{title:string;submit:string;fields:FieldSpec[];intro?:string;reason?:string}>={
  gradeNew:{title:l("Propose a grade","Proposer un grade"),submit:send,fields:[txt("code","Code"),txt("en",l("English name","Nom anglais")),txt("fr",l("French name","Nom français")),
   n("base",l("Base salary","Base")),n("step",l("Amount per step","Par échelon"),{money:true})],reason:t("nc.grades")},
  gradeChange:{title:`${l("Change grade ","Modifier le grade ")}${code??""}`,submit:send,fields:[n("base",l("Base salary","Base")),n("step",l("Amount per step","Par échelon"),{money:true})],reason:t("nc.grades")},
  stepChange:{title:l("Change grade or step","Changer grade ou échelon"),submit:send,fields:[sel("grade","Grade",(gradeOptions??[]).map(g=>[g[0],g[1]])),
   // Each grade keeps the highest step it was approved with (setting pay_grade_max_step).
   n("step",l("Step","Échelon"),{from:v=>{const top=gradeOptions?.find(g=>g[0]===v.grade)?.[2];return top===undefined?{}:{max:top,label:l(`Step (0 to ${top})`,`Échelon (0 à ${top})`)};}})],reason:t("nc.grades")},
  typeNew:{title:l("New allowance type","Nouveau type"),submit:save,fields:[txt("code","Code"),txt("en",l("English name","Nom anglais")),txt("fr",l("French name","Nom français")),
   n("amount",l("Usual amount","Montant usuel")),{name:"taxable",label:l("Taxable","Imposable"),type:"check"},{name:"cnps",label:l("Counts for CNPS","Compte pour la CNPS"),type:"check",value:"1"}],reason:t("nc.allowances")},
  allowanceGive:{title:l("Give an allowance","Attribuer une prime"),submit:send,fields:[who,sel("code",l("Allowance","Prime"),[]),n("amount",l("Monthly amount","Montant mensuel"))],reason:t("nc.allowances")},
  overtime:{title:l("Overtime","Heures supplémentaires"),submit:send,fields:[who,{name:"date",label:l("Date","Date"),type:"date",required:true},n("hours",l("Hours","Heures"),{min:0.5,max:24}),
   sel("rate",l("Rate","Taux"),[["ot1",l(...bands.first)],["ot2",l(...bands.next)],["ot3",l("Weekday, beyond","Semaine, au-delà")],
    ["otNight",l("Night","Nuit")],["otSun",l("Sunday or holiday","Dimanche ou férié")]]),why],reason:t("nc.overtime")},
  loan:{title:l("Advance or deduction","Avance ou saisie"),submit:send,fields:[who,sel("kind",l("Kind","Type"),[["advance",l("Salary advance","Avance sur salaire")],["court",l("Court attachment","Saisie sur salaire")],
    ["union",l("Union dues","Cotisation syndicale")],["loan",l("Loan","Prêt")]]),n("amount",l("Total amount","Montant total")),n("monthly",l("Taken each month","Retenu par mois")),
   {name:"ref",label:l("Court order or reference","Référence du tribunal ou autre")}],reason:t("nc.advances")},
  advanceAsk:{title:l("Advance or deduction","Avance ou saisie"),submit:send,fields:[sel("kind",l("Kind","Type"),[["advance",l("Salary advance","Avance sur salaire")]]),n("amount",l("Total amount","Montant total")),
   n("monthly",l("Taken each month","Retenu par mois")),sel("first",l("First month","Premier mois"),Array.from({length:6},(_,i)=>monthFromToday(i)).map(m=>[m,m] as [string,string])),why]},
  rates:{title:l("Propose new rates","Proposer des taux"),submit:send,intro:t("forms.ratesIntro")+(initial?.cnpsEmp?" "+l("The CNPS and income tax figures come from the payroll settings. Change them here if needed.","Les chiffres CNPS et IRPP viennent des réglages de la paie. Modifiez-les ici si nécessaire."):""),reason:t("nc.rates"),fields:[
   n("cnpsEmp",`CNPS ${l("employee %","salarié %")}`),n("cnpsEr",`CNPS ${l("employer %","employeur %")}`),n("family",l("Family %","Famille %")),n("accident",l("Accident %","Accidents %")),
   n("cfcEmp",`CFC ${l("employee %","salarié %")}`),n("cfcEr",`CFC ${l("employer %","employeur %")}`),n("fne","FNE %"),n("cac",l("CAC, % of the income tax","CAC, % de l’IRPP")),n("cnpsCap",l("CNPS ceiling","Plafond CNPS")),
   n("ot1",`${l(...bands.first)} %`),n("ot2",`${l(...bands.next)} %`),n("ot3",`${l("Weekday, beyond","Semaine, au-delà")} %`),
   n("otNight",`${l("Night","Nuit")} %`),n("otSun",`${l("Sunday or holiday","Dimanche ou férié")} %`),
   n("proExp",l("Professional expenses before income tax %","Frais professionnels avant IRPP %")),n("allowance",l("Yearly allowance before income tax","Abattement annuel avant IRPP")),
   n("taxFrom",l("No income tax or housing fund below this gross pay","Ni IRPP ni CFC en dessous de ce salaire brut"),{required:false}),
   {name:"irpp",label:`IRPP · ${l("one band per line: limit of the monthly taxable pay ; percentage (last line has no limit)","une tranche par ligne : plafond du revenu imposable mensuel ; pourcentage (dernière ligne sans plafond)")}`,type:"area" as const,required:true},
   ...["RAV","TDL"].map(b=>({name:b.toLowerCase(),label:`${b} · ${l("one band per line: limit of the monthly gross pay ; amount (last line has no limit)","une tranche par ligne : plafond du salaire brut mensuel ; montant (dernière ligne sans plafond)")}`,type:"area" as const,required:true}))]},
  accountNew:{title:l("Payment account change","Changement de compte"),submit:send,fields:[who,sel("method",l("Method","Mode"),([["BANK",l("Bank","Banque")],["MOMO",l("Mobile money","Mobile money")],["CASH",l("Cash","Espèces")]] as [string,string][]).filter(([way])=>ways.some(x=>x===way)),
    {hint:ways.length?undefined:l("Every way of paying is switched off in the payroll settings.","Tous les modes de paiement sont désactivés dans les réglages de la paie.")}),
   txt("account",l("Account or number","Compte ou numéro"))],reason:t("nc.accountNew")},
  partAdd:{title:l("Add","Ajouter"),submit:save,fields:[txt("staff",l("Staff member","Employé")),n("salary",cur(l("Monthly salary","Salaire mensuel"))),n("days",l("Working days in the month","Jours ouvrables du mois")),
   n("worked",l("Days worked","Jours travaillés")),sel("why",l("Why","Motif"),[["starter",l("New starter","Nouvel employé")],["leaver",l("Leaver","Départ")]])],reason:t("nc.partMonth")},
  partCorrect:{title:l("Correct details","Corriger"),submit:save,fields:[txt("staff",l("Staff member","Employé")),n("salary",cur(l("Monthly salary","Salaire mensuel"))),n("days",l("Working days in the month","Jours ouvrables du mois")),
   n("worked",l("Days worked","Jours travaillés")),sel("why",l("Why","Motif"),[["starter",l("New starter","Nouvel employé")],["leaver",l("Leaver","Départ")]]),
   {name:"correction",label:l("Reason for the correction","Motif de la correction"),type:"area",required:true}],reason:t("nc.partMonth")},
  settlementNew:{title:l("New settlement","Nouveau solde"),submit:save,fields:[txt("staff",l("Staff member","Employé")),n("salary",cur(l("Monthly salary","Salaire mensuel"))),
   n("days",l("Days worked, not yet paid","Jours travaillés non payés")),n("leave",l("Leave days owed","Jours de congé dus")),n("notice",cur(l("Notice pay","Préavis"))),
   n("service",cur(l("End of service pay","Indemnité de fin de service"))),n("advances",cur(l("Advances still owed","Avances restant dues")))],reason:t("nc.settlement")},
  finalSettle:{title:l("Final settlement","Solde de tout compte"),submit:l("Calculate","Calculer"),fields:[{name:"last",label:l("Last working day","Dernier jour travaillé"),type:"date",required:true},
   sel("reason",l("Reason","Motif"),[["resignation",l("Resignation","Démission")],["end",l("End of contract","Fin de contrat")],["dismissal",l("Dismissal","Licenciement")],["retirement",l("Retirement","Retraite")]]),
   n("leave",l("Leave days not taken","Jours de congé non pris"),{max:90}),n("severance",l("Severance (from HR)","Indemnité (RH)"))],reason:t("nc.settlement")},
  bankAdd:{title:l("Add a bank","Ajouter une banque"),submit:save,fields:[txt("bank",l("Bank","Banque")),{name:"cols",label:l("Columns in order","Colonnes dans l’ordre"),type:"area",required:true},
   sel("sep",l("Separator","Séparateur"),[["semicolon",l("Semicolon","Point-virgule")],["comma",l("Comma","Virgule")],["fixed",l("Fixed width","Largeur fixe")]]),
   sel("tested",l("Tested with the bank","Testé avec la banque"),[["no",l("No","Non")],["yes",l("Yes","Oui")]])],reason:t("nc.bank")},
  answer:{title:l("Answer","Répondre"),submit:l("Send","Envoyer"),fields:[{name:"answer",label:l("Answer","Réponse"),type:"area",required:true}],reason:t("nc.questions")},
  ask:{title:l("Ask about my pay","Question sur ma paie"),submit:l("Send","Envoyer"),fields:[months,{name:"text",label:l("Your question","Votre question"),type:"area",required:true}],reason:t("nc.questions")},
  attach:{title:l("Attach a file","Joindre un fichier"),submit:l("Attach","Joindre"),fields:[{name:"file",label:l("File","Fichier"),type:"file",required:true}],reason:t("nc.attach")},
  settlementPaid:{title:l("Record the payment","Enregistrer le paiement"),submit:save,fields:[],reason:t("nc.settlement")},
  check:{title:l("Check","Contrôler"),submit:l("Check","Contrôler"),fields:[{name:"ok",label:l("I have checked this","J’ai vérifié"),type:"check"}],reason:off},
  putInUse:{title:l("Put into use","Mettre en service"),submit:l("Put into use","Mettre en service"),fields:[{name:"ok",label:l("I have checked this","J’ai vérifié"),type:"check"}],reason:t("nc.bank")},
 };
 const s=spec[kind];
 return <PayForm title={s.title} intro={s.intro} fields={[...(first??[]),...(kind==="rates"?s.fields.map(f=>({...f,from:(v:Values)=>{const hint=standardHint(f.name,initial?.[f.name],v[f.name],l);return hint?{hint}:{};}})):s.fields)]} initial={initial} submit={s.submit} onClose={onClose} offReason={onSend?null:s.reason??off} onSubmit={onSend??(async()=>t("nc.formOff"))}/>;
}
