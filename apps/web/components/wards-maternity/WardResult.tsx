"use client";
/** The result of a laboratory or imaging order, opened from the ward's list of orders: the same preview as in the patient record, with its paper. Reading acknowledges nothing. */
import {createPortal} from "react-dom";
import {Dw2} from "../drawn/Dw2";
import {cx} from "../dashboards/doctor/drawn/Kit";
import {ResultPreview} from "../dashboards/doctor/drawn/ResultReport";
import {usePatientIdentities} from "../shared-pickers/pickers";

export type WardResultOf={kind:"lab"|"imaging";id:string;name:string;patientId:string};
/** Drawn beside the ward page, not inside it: the preview has the sheet of the patient record, not that of the wards. */
export function WardResult({result,l,onClose}:{result:WardResultOf;l:"en"|"fr";onClose:()=>void}){
 const who=usePatientIdentities([result.patientId]);
 return createPortal(<div lang={l}><Dw2 className={cx.root}><ResultPreview key={result.id} lang={l} kind={result.kind} id={result.id} name={result.name} who={who[result.patientId]} patientId={result.patientId} onClose={onClose}/></Dw2></div>,document.body);
}
export default WardResult;
