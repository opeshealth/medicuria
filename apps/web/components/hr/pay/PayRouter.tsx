"use client";
/** One payroll workspace, one address per screen (/workforce/hr/payroll/<screen>[/<id>]). The first segment names the screen of the drawing; the shell menu links to it. */
import {AccountRecord,AccountsList,ChangeRecord,ChangesList} from "./Changes";
import {Deductions} from "./Deductions";
import {PayHome} from "./Home";
import {Declarations,NotificationSettings,Notifications,PayHelp,PaySettings,Payslips,Reports} from "./Misc";
import {PayApprovals} from "./PayApprovals";
import {PaymentDetail,PaymentsList} from "./Payments";
import {GradeRecord,LayoutRecord} from "./PayRegistersLive";
import {NC_REGISTERS,NcRecord,NcRegisterList} from "./Registers";
import {RunDetail,RunLine,RunsList} from "./Runs";
import {StaffList,StaffRecord} from "./Staff";
import {PayFrame,NotConnected,usePay} from "./kit";

function Missing(){const {t}=usePay();return <NotConnected reason={t("c.notFound")}/>;}

function Screen({path}:{path:string[]}){
 const [head,a,b,c]=path;
 switch(head){
  case undefined:return <PayHome/>;
  case "runs":return a?(b==="line"&&c?<RunLine runId={a} lineId={c}/>:<RunDetail id={a}/>):<RunsList/>;
  case "approvals":return <PayApprovals/>;
  case "staff":return a?<StaffRecord id={a}/>:<StaffList/>;
  case "changes":return a?<ChangeRecord id={a}/>:<ChangesList/>;
  case "accounts":return a?<AccountRecord id={a}/>:<AccountsList/>;
  case "deductions":return <Deductions/>;
  case "payments":return a?<PaymentDetail runId={a}/>:<PaymentsList/>;
  case "payslips":return <Payslips/>;
  case "declarations":return <Declarations/>;
  case "reports":return <Reports/>;
  case "settings":return <PaySettings/>;
  case "notifications":return a==="settings"?<NotificationSettings/>:<Notifications/>;
  case "help":return <PayHelp/>;
  default:{
   const reg=NC_REGISTERS.find(r=>r===head);
   if(reg==="bank-layouts"&&a&&a!=="layout")return <LayoutRecord id={a}/>;
   if(reg==="structures"&&a&&a!=="layout")return <GradeRecord id={a}/>;
   if(reg)return a?<NcRecord reg={reg} id={a}/>:<NcRegisterList reg={reg}/>;
   return <Missing/>;
  }
 }
}
export function PayRouter({path}:{path:string[]}){
 return <PayFrame screen={`payroll/${path.join("/")}`}><Screen path={path}/></PayFrame>;
}
