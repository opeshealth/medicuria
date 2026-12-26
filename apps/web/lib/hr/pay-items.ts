/** The words of a pay line the service writes itself. A code of the hospital's own pay rules stays as the hospital wrote it. */
const WORDS:Record<string,[string,string]>={
 BASIC:["Basic salary","Salaire de base"],UNPAID_LEAVE:["Unpaid leave","Congé sans solde"],ADJ_DEDUCTION:["Deduction of the month","Retenue du mois"],
 ADJ_ALLOWANCE:["Allowance","Indemnité"],ADJ_BONUS:["Bonus","Prime"],ADJ_ARREARS:["Arrears","Rappel"],ADJ_CORRECTION:["Correction","Correction"],ADJ_BENEFIT:["Benefit","Avantage"],
 PAYBACK_ADVANCE:["Salary advance paid back","Remboursement d’avance sur salaire"],PAYBACK_COURT_ORDER:["Court attachment","Saisie sur salaire"],
 PAYBACK_UNION_DUES:["Union dues","Cotisation syndicale"],PAYBACK_LOAN:["Staff loan paid back","Remboursement de prêt"]
};
export const itemName=(lang:string,code:string)=>WORDS[code]?.[lang==="fr"?1:0]??code;
/** Who got no payment instruction. The service names them "REASON:staff number"; the run gives the name. */
export const notInstructed=(missing:readonly string[],lines:readonly {familyName:string;staffNumber:string}[])=>
 missing.map(x=>{const no=x.slice(x.indexOf(":")+1),l=lines.find(y=>y.staffNumber===no);return l?`${l.familyName} (${no})`:no;}).join(", ");
