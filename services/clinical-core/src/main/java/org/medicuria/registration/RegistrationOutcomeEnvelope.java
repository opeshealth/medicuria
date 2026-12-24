package org.medicuria.registration;
/**
 * Only committed JDBC evidence may produce success, no raw database/internal exception/PII in outcome.
 * Reference code: nothing in the running service calls it. Registration runs through PatientRegistryHttpHandler and RegistrationJdbc.
 */
public final class RegistrationOutcomeEnvelope {
 public enum Status{REJECTED,UNKNOWN_OUTCOME,COMMITTED}
 public record Outcome(Status status,String code,boolean retrySameCommandOnly){ }
 private RegistrationOutcomeEnvelope(){}
 /** Anything that is not a proven commit or a clear refusal is "unknown": the caller may only retry the same command. */
 public static Outcome from(RegistrationJdbc.Result db,boolean authoritativeCommitRecord){
  if(db==null)return new Outcome(Status.UNKNOWN_OUTCOME,"REGISTRATION_OUTCOME_UNKNOWN",true);
  if(db.state()==RegistrationJdbc.State.SEX_REQUIRED)return new Outcome(Status.REJECTED,"ADMINISTRATIVE_SEX_REQUIRED",false);
  if(db.state()==RegistrationJdbc.State.REJECTED)return new Outcome(Status.REJECTED,"REGISTRATION_NOT_AUTHORIZED",false);
  if(db.state()==RegistrationJdbc.State.COMMITTED&&db.patientId()!=null&&authoritativeCommitRecord)return new Outcome(Status.COMMITTED,"REGISTRATION_COMMITTED",false);
  return new Outcome(Status.UNKNOWN_OUTCOME,"REGISTRATION_OUTCOME_UNKNOWN",true);
 }
}
