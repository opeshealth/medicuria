package org.medicuria.http;
import org.medicuria.security.PatientRecordEnvelope;
import org.medicuria.facility.FacilityBinding;
/** Writes the few answers of {@link ClinicalHttpGateway} from checked objects, so that text from a record can never break out of the JSON. */
public final class ClinicalPayload {
 private ClinicalPayload(){}
 public static String patient(PatientRecordEnvelope p){
  if(p==null||!java.util.Set.of("verified","provisional","merged").contains(p.identityStatus())||p.revision()<1)throw new IllegalArgumentException("Unsafe patient DTO");
  return "{\"patientId\":\""+p.patientId()+"\",\"identityStatus\":\""+p.identityStatus()+"\",\"revision\":"+p.revision()+"}";
 }
 public static String facility(FacilityBinding f){
  if(f==null||!"ACTIVE".equals(f.status())||f.revision()<1)throw new IllegalArgumentException("Inactive facility DTO");
  return "{\"facilityId\":\""+f.facilityId()+"\",\"revision\":"+f.revision()+"}";
 }
}
