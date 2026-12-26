/**
 * The ward a nurse's page starts on, the same rule on every page (Inpatients, New task, Write handover): the ward chosen last on this device while it
 * is still listed, else the first ward with patients, else the first ward. A proposal only: the server decides which wards may be read.
 */
const WARD_KEY="medicuria.nurse.ward";
export function startWard(wards:readonly {wardId:string;occupied?:unknown}[]):string{
 let kept="";try{kept=(window.localStorage.getItem(WARD_KEY)??"").toLowerCase();}catch{/* no storage: nothing was kept */}
 const same=(w:{wardId:string})=>w.wardId.toLowerCase()===kept;
 return (wards.find(same)??wards.find(w=>Number(w.occupied)>0)??wards[0])?.wardId.toLowerCase()??"";
}
