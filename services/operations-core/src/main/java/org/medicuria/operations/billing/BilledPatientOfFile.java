package org.medicuria.operations.billing;

import java.util.Optional;
import java.util.UUID;
import org.medicuria.operations.api.PatientOfFile;
import org.springframework.stereotype.Component;

/** The patient of a stay (ward-record: the encounter) and of an imaging request, from what billing keeps of them. The other kinds are not known here. */
@Component
public class BilledPatientOfFile implements PatientOfFile {
 private final BillingCore core;
 public BilledPatientOfFile(BillingCore core){this.core=core;}
 @Override public Optional<UUID> find(UUID cell,UUID facility,String owner,String subject){
  if(!subject.matches("[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"))return Optional.empty();
  UUID ref=UUID.fromString(subject);
  return switch(owner){
   case "ward-record"->one("SELECT patient_ref FROM medicuria_operations.m19_inpatient_stays WHERE cell_id=? AND facility_id=? AND encounter_ref=? "+
    "UNION SELECT patient_ref FROM medicuria_operations.m19_accounts WHERE cell_id=? AND facility_id=? AND encounter_ref=?",cell,facility,ref,cell,facility,ref);
   case "imaging-study"->one("SELECT patient_ref FROM medicuria_operations.m19_billable_items WHERE cell_id=? AND facility_id=? AND source_kind='IMAGING' AND source_ref=?",cell,facility,ref);
   default->Optional.empty();
  };
 }
 /** Two different patients for one reference: none is named rather than the wrong one. */
 private Optional<UUID> one(String sql,Object... args){
  var found=core.jdbc.queryForList(sql,UUID.class,args);
  return found.size()==1?Optional.of(found.getFirst()):Optional.empty();
 }
}
