/** The words of a pay line the service writes itself, and of the codes the form for the rates writes (ratesDoc.ts). Another code of the hospital's own pay rules stays as the hospital wrote it. */
const WORDS:Record<string,[string,string]>={
 BASIC:["Basic salary","Salaire de base"],UNPAID_LEAVE:["Unpaid leave","Congé sans solde"],ADJ_DEDUCTION:["Deduction of the month","Retenue du mois"],
 ADJ_ALLOWANCE:["Allowance","Indemnité"],ADJ_BONUS:["Bonus","Prime"],ADJ_ARREARS:["Arrears","Rappel"],ADJ_CORRECTION:["Correction","Correction"],ADJ_BENEFIT:["Benefit","Avantage"],
 PAYBACK_ADVANCE:["Salary advance paid back","Remboursement d’avance sur salaire"],PAYBACK_COURT_ORDER:["Court attachment","Saisie sur salaire"],
 CNPS:["CNPS pension, employee","CNPS pension, salarié"],CNPS_EMP:["CNPS pension, employer","CNPS pension, employeur"],CNPS_PF:["CNPS family allowances","CNPS prestations familiales"],CNPS_AT:["CNPS work accident","CNPS accidents du travail"],
 CFC:["Housing fund (CFC), employee","Crédit foncier (CFC), salarié"],CFC_EMP:["Housing fund (CFC), employer","Crédit foncier (CFC), employeur"],FNE:["Employment fund (FNE)","Fonds national de l’emploi (FNE)"],CAC:["Council surcharge (CAC)","Centimes additionnels communaux (CAC)"],
 IRPP:["Income tax (IRPP)","Impôt sur le revenu (IRPP)"],RAV:["Broadcasting fee (RAV)","Redevance audiovisuelle (RAV)"],TDL:["Local development tax (TDL)","Taxe de développement local (TDL)"],OT1:["Overtime","Heures supplémentaires"],
 PAYBACK_UNION_DUES:["Union dues","Cotisation syndicale"],PAYBACK_LOAN:["Staff loan paid back","Remboursement de prêt"]
};
export const itemName=(lang:string,code:string)=>WORDS[code]?.[lang==="fr"?1:0]??code;
/** Who got no payment instruction. The service names them "REASON:staff number"; the run gives the name. */
export const notInstructed=(missing:readonly string[],lines:readonly {familyName:string;staffNumber:string}[])=>
 missing.map(x=>{const no=x.slice(x.indexOf(":")+1),l=lines.find(y=>y.staffNumber===no);return l?`${l.familyName} (${no})`:no;}).join(", ");
