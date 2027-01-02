/**
 * The safety questions asked when the patient arrives for a scan (item 118): the answers the service keeps, who is held, and which of the two reviews
 * the radiologist's decision answers. The service decides everything again; the phone app sends the same body.
 */
/** Held: nobody scans before the radiologist cleared the answers. */
export const heldAtArrival=(outcome:string|null|undefined)=>outcome==="REVIEW"||outcome==="DECLINED";

export type SafetyAnswers={pregnancy:string;implant:string;kidney:string;contrast:string;drugs:string;latex:string;goAhead:string;note:string};
export const NO_ANSWERS:SafetyAnswers={pregnancy:"",implant:"",kidney:"",contrast:"",drugs:"",latex:"",goAhead:"",note:""};
/** A possible pregnancy is cleared with a reason, as the doctor gives one when asking: not for an ultrasound, and not when the doctor wrote it with the request. */
export type ScanFacts={modalityCode?:string;doctorReason?:string|null;/** The hospital asks for a note when an implant or metal is cleared for an MRI (on as shipped). */implantNote?:boolean};
/** The request body, or null while a question is open or an allergy, a possible pregnancy or an implant for an MRI is cleared without saying why it is safe. */
export function arrivalAnswers(a:SafetyAnswers,version:number,scan:ScanFacts={}){
 if(!a.pregnancy||!a.implant||!a.kidney||!a.contrast||!a.drugs||!a.latex||!a.goAhead)return null;
 const allergy=[a.contrast,a.drugs,a.latex].includes("Yes"),note=a.note.trim().slice(0,500),clear=a.goAhead==="YES";
 const pregnant=a.pregnancy==="Yes"&&scan.modalityCode!=="US"&&!scan.doctorReason;
 const implant=a.implant==="Yes"&&scan.modalityCode==="MR"&&scan.implantNote!==false;
 if(clear&&(allergy||pregnant||implant)&&!note)return null;
 return {expectedVersion:version,answers:{PREGNANCY:a.pregnancy,IMPLANT_OR_METAL:a.implant,KIDNEY_FUNCTION_CHECKED:a.kidney},
  allergyContrast:a.contrast==="Yes",allergyDrugs:a.drugs==="Yes",allergyLatex:a.latex==="Yes",outcome:clear?"CLEARED":"REVIEW",...(note?{allergyNote:note}:{})};
}

export type ArrivalScreening={kind?:string;outcome:string;answers?:Record<string,unknown>|null;allergyContrast?:boolean|null;allergyDrugs?:boolean|null;allergyLatex?:boolean|null;
 allergyNote?:string|null;recordedBy?:string|null;recordedAt?:string|null};
type Reviewed={screeningState:string;arrivalScreenings?:ArrivalScreening[]};
/** The arrival answers wait for the radiologist. The questions of the order itself are decided first. */
export const arrivalReviewWaits=(r:Reviewed)=>r.screeningState!=="PENDING_REVIEW"&&r.arrivalScreenings?.at(-1)?.outcome==="REVIEW";
/** Where the decision goes and what it says: the two reviews are kept apart by the service, each with its own words. */
export function reviewDecision(r:Reviewed&{requestId:string;version:number},yes:boolean,reasonCode:string){
 return arrivalReviewWaits(r)?{route:"requests/"+r.requestId+"/arrival-screening-review",body:{decision:yes?"CLEARED":"DECLINED",reasonCode,expectedVersion:r.version}}
  :{route:"requests/"+r.requestId+"/screening-review",body:{decision:yes?"APPROVED":"DECLINED",reasonCode}};
}
