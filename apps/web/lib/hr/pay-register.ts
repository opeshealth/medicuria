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
/** Decisions the service gives only to the person who approves pay. Checking or sending back an entered settlement is also payroll's. */
export const needsApprover=(register:string,action:string,status?:string):boolean=>
 register==="advances"&&["Approve","Refuse","Stop deduction"].includes(action)||register==="part-month"&&["Check","Send back"].includes(action)
 ||register==="settlement"&&(action==="Approve"||action==="Send back"&&status==="CHECKED");
