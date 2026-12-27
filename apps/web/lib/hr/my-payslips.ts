/** Adapter for GET /api/v1/hr/me/payslips: the signed-in employee's own approved payslip lines, shaped for the drawn payslip preview. */
import type {Line,Run} from "../../components/hr/pay/data";

export type MyPayslip={id:string;runId:string;runStatus:string;periodStart:string;periodEnd:string;currency:string;gross:string;totalDeductions:string;net:string;breakdown:Line["breakdown"]};
export type MyStaff={staffNumber:string;/** The staff ID people sign in with. */signInId?:string|null;givenName?:string|null;familyName:string};
export type MyPayslips={linked:boolean;staff?:MyStaff|null;items:MyPayslip[];/** The hospital's choice for the paper: EN, FR or BOTH. */slipLanguage?:string|null};

/** Rebuilds the run and line the shared payslip document expects, with the employee's own name and staff number. */
export function payslipParts(p:MyPayslip,me?:MyStaff|null,slipLanguage?:string|null):{run:Run;line:Line}{
 const run:Run={id:p.runId,runNo:0,periodId:"",employerCode:"",countryCode:"",periodStart:p.periodStart,periodEnd:p.periodEnd,status:p.runStatus,version:0,staffCount:1,totalNet:p.net,currency:p.currency,slipLanguage};
 const line:Line={id:p.id,staffId:"",staffNumber:me?.staffNumber??"",...(me?.signInId!==undefined?{signInId:me.signInId}:{}),familyName:me?.familyName??"",givenName:me?.givenName??undefined,currency:p.currency,gross:p.gross,totalDeductions:p.totalDeductions,net:p.net,breakdown:Array.isArray(p.breakdown)?p.breakdown:[]};
 return {run,line};
}
