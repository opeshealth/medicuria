package org.medicuria.security;
import org.medicuria.persistence.TransactionalPatientReadJdbc;
/**
 * P03-B0014. Only a committed read-with-audit result can reach a response mapper.
 * Reference code: nothing in the running service calls it. Sign-in runs through TrustedSessionAdmission.
 */
public final class PatientReadReleaseFence {
 private PatientReadReleaseFence(){}
 public static PatientRecordEnvelope released(TransactionalPatientReadJdbc.Result result){
  return result!=null&&result.status()==TransactionalPatientReadJdbc.Status.OK?result.patient():null;
 }
}
