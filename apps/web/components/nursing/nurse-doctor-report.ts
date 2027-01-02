/**
 * The one shared way a nurse's screen reaches the doctor (3-nurse.html: "Tell the doctor now", "Tell the doctor and hold", "Cannot do").
 * POST /api/nursing/proxy/doctor-reports keeps the report (V1165); the server hands it to the doctor on duty through the notifications
 * service. Keeping the report is not the same as reaching the doctor, so the screen then asks whether it was delivered and says which.
 */
import {nursingCall} from "../../lib/nursing/client";
import {mayBeSaved} from "../../lib/answer-lost";
import {ASK_AFTER_MS} from "../../lib/nursing/alert-reached.mjs";

export type DoctorReport={kind:"WARD_CONCERN"|"VITAL_SIGN"|"ORDER_NOT_DONE";patientId:string;encounterId?:string|null;orderId?:string;reasonCode?:string;subject?:string;note?:string};
/** delivered: the message is with the doctor on duty. kept: the report is saved but has not arrived yet. unsure: sent, and no answer came back. */
export type DoctorReportOutcome="delivered"|"kept"|"refused"|"failed"|"unsure";

export const DOCTOR_REPORT_TEXT={
 en:{waiting:"Sending… If it is urgent, call the doctor now.",delivered:"Sent to the doctor. This is not yet an answer from a person: if nobody receives it, you get a message. If it is urgent, call as well.",kept:"The report is saved but has not reached the doctor yet. Call the doctor directly.",
  refused:"Your role cannot send this report. Call the doctor directly.",failed:"Not sent. Call the doctor directly, then try again.",unsure:"It is not confirmed that this was sent. Call the doctor directly, then press again: it is not sent twice.",doseTold:"Recorded. The doctor is being told."},
 fr:{waiting:"Envoi… En cas d’urgence, appelez le médecin maintenant.",delivered:"Envoyé au médecin. Ce n’est pas encore la réponse d’une personne : si personne ne le reçoit, vous recevez un message. En cas d’urgence, appelez aussi.",kept:"Le signalement est enregistré mais n’est pas encore parvenu au médecin. Appelez directement le médecin.",
  refused:"Votre rôle ne permet pas d’envoyer ce signalement. Appelez directement le médecin.",failed:"Non envoyé. Appelez directement le médecin, puis réessayez.",unsure:"Rien ne confirme l’envoi. Appelez directement le médecin, puis appuyez de nouveau : rien ne sera envoyé deux fois.",doseTold:"Enregistré. Le médecin est en cours d’information."},
} as const;

const wait=(ms:number)=>new Promise<void>(done=>setTimeout(done,ms));

/** commandId: one per intent, kept by the caller until the answer is known, so a retry after a lost reply never makes a second report. */
export async function tellTheDoctor(commandId:string,r:DoctorReport):Promise<DoctorReportOutcome>{
 const note=r.note?.trim().slice(0,1000),subject=r.subject?.trim().slice(0,200);
 const sent=await nursingCall("POST","doctor-reports",{commandId,patientId:r.patientId.toLowerCase(),kind:r.kind,...(r.encounterId?{encounterId:r.encounterId.toLowerCase()}:{}),
  ...(r.orderId?{orderId:r.orderId.toLowerCase()}:{}),...(r.reasonCode?{reasonCode:r.reasonCode}:{}),...(subject?{subject}:{}),...(note?{note}:{})});
 if(!sent.ok)return sent.status===401||sent.status===403?"refused":mayBeSaved({status:sent.status,code:sent.error})?"unsure":"failed";
 const id=typeof sent.data.reportId==="string"?sent.data.reportId:"";
 if(!id)return "kept";
 for(const ms of ASK_AFTER_MS){
  await wait(ms);
  const seen=await nursingCall("GET","doctor-reports/"+id);
  if(seen.ok&&typeof seen.data.deliveredAt==="string")return "delivered";
 }
 return "kept";
}

/** Whether the hospital has doses with this outcome told to the doctor (setting m10.doctorReport.doseNotGiven). Unread = not claimed. */
export async function doseIsReported(outcome:string):Promise<boolean>{
 const s=await nursingCall("GET","doctor-report-settings");
 return s.ok&&(s.data.doseNotGiven==="ALL"||(s.data.doseNotGiven==="HELD_ONLY"&&outcome==="HELD"));
}

/** The three display settings of the nurse's screens (V1202: m10.nurseScreens.homeExtras, .dayChooser, .rowExtras), read with the nurse
 * report settings. false = as drawn (3-nurse.html). Unread = as drawn too: they only show extra buttons, never a safety check. */
export type NurseScreenExtras={homeExtras:boolean;dayChooser:boolean;rowExtras:boolean};
export const NURSE_SCREEN_EXTRAS_DRAWN:NurseScreenExtras={homeExtras:false,dayChooser:false,rowExtras:false};
export async function readNurseScreenExtras():Promise<NurseScreenExtras>{
 const s=await nursingCall("GET","doctor-report-settings");
 if(!s.ok)return NURSE_SCREEN_EXTRAS_DRAWN;
 return {homeExtras:s.data.homeExtras===true,dayChooser:s.data.dayChooser===true,rowExtras:s.data.rowExtras===true};
}
