package org.medicuria.triage;

import java.util.*;

/**
 * What triage recorded for one case, as the two reads answer it: the doctor's read by queue ticket (ConsultationHttpHandler) and the nurse's read
 * by patient and case (TriageReadHttpHandler). Both are built here, from the same members, so they cannot drift. Each caller has already
 * checked access to the patient and verified the case's audit chain; nothing here reads or writes the database.
 */
final class TriageRecordView {
 private TriageRecordView(){}

 private static Map<String,Object> map(Object... kv){var m=new LinkedHashMap<String,Object>();for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);return m;}
 /** The texts added after signing, in the order they are stored. */
 private static List<String> addenda(TriageCase c){
  return c.metadata().entrySet().stream().filter(m->m.getKey().startsWith("addendum-")).map(Map.Entry::getValue).toList();
 }
 /** The ids of the measurements that a later measurement corrects, each with the id of its correction. */
 private static Map<UUID,UUID> corrections(TriageCase c){
  var corrected=new HashMap<UUID,UUID>();
  for(var o:c.observations().values())if(o.replaces()!=null)corrected.put(o.replaces(),o.id());
  return corrected;
 }
 /** Oldest first, then by code: the order of both reads. */
 private static List<TriageCase.Observation> ordered(TriageCase c){
  return c.observations().values().stream().sorted(Comparator.comparing(TriageCase.Observation::takenAt).thenComparing(TriageCase.Observation::code)).toList();
 }
 /** The four members every measurement carries in both reads. */
 private static Map<String,Object> measurement(TriageCase.Observation o){
  return map("code",o.code(),"value",o.value(),"unit",o.unit(),"takenAt",o.takenAt());
 }

 /** The measurements recorded as not taken, each with the reason given (owner decision 2026-12-12: the doctor sees them too, so a missing value is never read as normal). */
 private static List<Map<String,Object>> declined(TriageCase c){
  return c.metadata().entrySet().stream().filter(m->m.getKey().startsWith("declined-"))
    .map(m->map("code",m.getKey().substring("declined-".length()),"reason",m.getValue())).toList();
 }

 /** The doctor's read: the latest version of each measurement (a corrected measurement is replaced by its correction), the measurements declined with their reasons, and the visit linked to the ticket. */
 static Map<String,Object> forTicket(TriageCase c,UUID patient,UUID encounter){
  var corrected=corrections(c);
  return map("caseId",c.id(),"patientId",patient,"encounterId",encounter,"signed",c.assessedSigned(),"arrivalReason",c.metadata().get("arrivalReason"),"narrative",c.metadata().get("assessmentNarrative"),
    "addenda",addenda(c),"declinedMeasurements",declined(c),"priorityCode",c.clinicianPriority(),
    "observations",ordered(c).stream().filter(o->!corrected.containsKey(o.id())).map(TriageRecordView::measurement).toList());
 }

 /**
  * The nurse's read of what is saved on the case: every measurement, corrected ones included, each with its identifier, who recorded it, the
  * measurement it corrects and the measurement that corrects it, and the measurements recorded as declined with the reason given.
  */
 static Map<String,Object> forCase(TriageCase c){
  var corrected=corrections(c);
  var declined=declined(c);
  var observations=ordered(c).stream().map(o->{
   var row=new LinkedHashMap<String,Object>();
   row.put("id",o.id());
   row.putAll(measurement(o));
   row.put("recordedBy",o.recordedBy());row.put("replaces",o.replaces());row.put("replacedBy",corrected.get(o.id()));
   return (Map<String,Object>)row;
  }).toList();
  return map("caseId",c.id(),"patientId",c.patient(),"stage",c.stage().name(),"revision",c.revision(),"signed",c.assessedSigned(),"arrivalReason",c.metadata().get("arrivalReason"),
    "narrative",c.metadata().get("assessmentNarrative"),"addenda",addenda(c),"declinedMeasurements",declined,"priorityCode",c.clinicianPriority(),"observations",observations);
 }
}
