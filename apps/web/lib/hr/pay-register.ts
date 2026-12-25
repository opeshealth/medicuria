// Which button of a payroll register record fits its state, and who may press it. The payroll service refuses the others
// (PayRegisterService), so they are not offered: an approved advance shows no "Approve", a paid settlement no "Record the payment".
const FITS:Record<string,Record<string,readonly string[]>>={
 advances:{Approve:["REQUESTED"],Refuse:["REQUESTED"],"Stop deduction":["APPROVED"]},
 "part-month":{Check:["ENTERED"],"Send back":["ENTERED"],"Correct details":["ENTERED","SENT_BACK"]},
 settlement:{Check:["ENTERED"],"Send back":["ENTERED","CHECKED"],Approve:["CHECKED"],"Record the payment":["APPROVED"],"Correct details":["ENTERED","SENT_BACK"]},
 questions:{Answer:["OPEN"]},
};
/** `action` is the English word of the drawn button. Print, Attach and registers without a service state always fit. */
export const actFits=(register:string,action:string,status:string|undefined,paid=false):boolean=>{
 const from=FITS[register]?.[action];
 return !from||!status||from.includes(status)&&!(paid&&action==="Record the payment");
};
/** The line of a final settlement for an advance or a loan whose money was never handed over: it is named and not taken back. */
export const NOT_PAID_OUT="Advance or loan approved, not paid out: not taken back";
export const hasAmount=(v:unknown):boolean=>v!=null&&Number(v)>0;
/** The drawn lines of a record; the line above only when there is such money. */
export const shownFields=<T extends readonly string[]>(fields:readonly T[],values:Record<string,string>|undefined):T[]=>
 fields.filter(f=>f[0]!==NOT_PAID_OUT||!!values?.[NOT_PAID_OUT]);
/** Decisions the service gives only to the person who approves pay. Checking or sending back an entered settlement is also payroll's. */
export const needsApprover=(register:string,action:string,status?:string):boolean=>
 register==="advances"&&["Approve","Refuse","Stop deduction"].includes(action)||register==="part-month"&&["Check","Send back"].includes(action)
 ||register==="settlement"&&(action==="Approve"||action==="Send back"&&status==="CHECKED");
