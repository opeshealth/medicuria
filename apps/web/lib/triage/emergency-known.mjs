/**
 * Emergency arrival of a patient already on file (drawn "Known patient"): POST /api/clinical/triage/emergency-intake with patientId and
 * caseId -> EmergencyIntakeService.intakeKnown (patient-scoped triage:intake evidence, TriageIntakeService.registerEmergencyKnown). The case
 * carries the emergency marker intakeKind=EMERGENCY_KNOWN and the arrival channel; the accompanying person is stored with it (V740).
 * Patients are found through the registry search the doctor screens use (/api/registry/proxy/search).
 */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Registry search answer -> [{id,label}]: name with record number or birth year. A hit with neither name nor either of those is left
 *  out: a raw id is never shown to staff. */
export function knownHits(body){
 const raw=Array.isArray(body)?body:body&&typeof body==="object"?(body.items??body.patients??[]):[];
 const out=[];const seen=new Set();
 for(const x of Array.isArray(raw)?raw:[]){
  if(!x||typeof x!=="object")continue;
  const id=String(x.patientId??x.id??"").toLowerCase();
  if(!UUID.test(id)||seen.has(id))continue;seen.add(id);
  const name=typeof x.legalName==="string"&&x.legalName.trim()?x.legalName.trim():typeof x.name==="string"&&x.name.trim()?x.name.trim():"";
  const mrn=typeof x.patientNumber==="string"&&x.patientNumber.trim()?x.patientNumber.trim():typeof x.mrn==="string"&&x.mrn.trim()?x.mrn.trim():typeof x.recordNumber==="string"&&x.recordNumber.trim()?x.recordNumber.trim():"";
  const dob=typeof x.dateOfBirth==="string"?x.dateOfBirth:typeof x.birthDate==="string"?x.birthDate:"";
  const year=/^\d{4}/.test(dob)?dob.slice(0,4):"";
  const second=mrn||year;
  if(!name&&!second)continue;
  out.push({id,label:[name,second].filter(Boolean).join(" · ")});
 }
 return out;
}
/** Body for the emergency intake of a known patient; ids are kept by the caller so a retry is the same command. */
export function knownEmergencyBody(patientId,ids,arrival,companionName){
 if(!UUID.test(patientId)||!UUID.test(ids.caseId)||!UUID.test(ids.commandId))throw new Error("ids");
 const out={commandId:ids.commandId,arrivalMode:arrival,patientId,caseId:ids.caseId};
 if(companionName&&companionName.trim())out.companionName=companionName.trim();
 return out;
}
