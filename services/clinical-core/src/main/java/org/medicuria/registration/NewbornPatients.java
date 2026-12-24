package org.medicuria.registration;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;
import java.util.UUID;
import org.medicuria.registration.api.NewbornRegistration;
import org.medicuria.safety.HospitalDay;
import org.medicuria.security.TrustedAccessContext;

/**
 * The patient record of a baby born in the hospital, written with the one provisional-registration write set, plus the NEWBORN reason that names
 * the mother. Runs in the caller's transaction, so the birth and the patient are saved together or not at all. The caller has checked who may record
 * the birth. The record stays provisional: reception completes it, and the Health ID is asked from OHN by the usual path.
 */
public final class NewbornPatients implements NewbornRegistration {
 private static final int NAME_MAX=200;
 /** Only used for its steps on a caller-owned connection; it never opens one. */
 private final PatientIdentityJdbc identity=new PatientIdentityJdbc(()->{throw new SQLException("the caller owns the transaction");});

 private static RegistrationDraft.AdministrativeSex sex(String code){
  return switch(String.valueOf(code)){case "F"->RegistrationDraft.AdministrativeSex.FEMALE;case "M"->RegistrationDraft.AdministrativeSex.MALE;default->throw new IllegalArgumentException("sex");};
 }
 /** "BB" and the mother's name, as wards write it until the family gives a name; the number from the second baby on. Null when her name is not known. */
 static String provisionalName(String motherName,int babyNumber){
  if(motherName==null||motherName.isBlank())return null;
  String tail=babyNumber>1?" ("+babyNumber+")":"",name="BB "+motherName.strip();
  int room=NAME_MAX-tail.length();
  if(name.length()>room)name=name.substring(0,Character.isHighSurrogate(name.charAt(room-1))?room-1:room).strip();
  return name+tail;
 }
 /** Tells a repeated command from another one; made of ids only. */
 private static byte[] fingerprint(TrustedAccessContext a,UUID command,UUID mother){
  try{return MessageDigest.getInstance("SHA-256").digest(("M10-NEWBORN-v1|"+a.tenantId()+"|"+a.facilityId()+"|"+command+"|"+mother).getBytes(StandardCharsets.UTF_8));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }

 /**
  * Creates the provisional patient of a newborn, with the reason that names the mother.
  * Writes on the caller's connection and never commits: the birth and the patient stand or fall together.
  */
 @Override public UUID register(Connection c,TrustedAccessContext a,UUID command,UUID mother,int babyNumber,String sex,Instant bornAt,Instant now) throws SQLException {
  String motherName=null,language=null;
  try(PreparedStatement s=c.prepareStatement("SELECT legal_name,preferred_language FROM patient_registration_demographics WHERE patient_id=?")){
   s.setQueryTimeout(5);s.setObject(1,mother);
   try(ResultSet r=s.executeQuery()){if(r.next()){motherName=r.getString(1);language=r.getString(2);}}
  }
  var draft=new RegistrationDraft(provisionalName(motherName,babyNumber),HospitalDay.of(a,bornAt),null,RegistrationDraft.BirthInformation.KNOWN,language,true,sex(sex));
  UUID patient=UUID.randomUUID();
  ProvisionalPatientWriter.write(c,a,new RegistrationCommand(patient,command,UUID.randomUUID(),fingerprint(a,command,mother),draft,now),now);
  PatientIdentityJdbc.exec(c,"INSERT INTO patient_provisional_reasons(tenant_id,facility_id,patient_id,reason,mother_patient_id,note_ref,recorded_by,recorded_at) VALUES(?,?,?,'NEWBORN',?,NULL,?,?)",
   a.tenantId(),a.facilityId(),patient,mother,a.actorId(),now);
  identity.event(c,a,command,patient,1,"PROVISIONAL_REASON_RECORDED","NEWBORN",null,mother,now);
  identity.outbox(c,a,patient,1,"patient.provisional.reason_recorded",command);
  return patient;
 }

 /**
  * Corrects the baby's name, sex or birth time while the record is still provisional.
  * False means reception owns the record now and nothing was changed.
  */
 @Override public boolean correct(Connection c,TrustedAccessContext a,UUID command,UUID patient,String name,String sex,Instant bornAt,Instant now) throws SQLException {
  try{
   var master=identity.lock(c,patient);
   // Once reception has verified the identity, or joined it to another record, its details are changed there and nowhere else.
   if(!"PROVISIONAL".equals(master.status()))return false;
   String oldName,language,oldSex;LocalDate oldDay;
   try(PreparedStatement s=c.prepareStatement("SELECT legal_name,preferred_language,administrative_sex,date_of_birth FROM patient_registration_demographics WHERE patient_id=?")){
    s.setQueryTimeout(5);s.setObject(1,patient);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())return false;
     oldName=r.getString(1);language=r.getString(2);oldSex=r.getString(3);oldDay=r.getObject(4,LocalDate.class);
    }
   }
   String newName=name==null?oldName:name;LocalDate day=HospitalDay.of(a,bornAt);var newSex=sex(sex);
   if(Objects.equals(newName,oldName)&&day.equals(oldDay)&&newSex.code().equals(oldSex))return true;
   identity.changeDemographicsIn(c,a,command,patient,master.revision(),new RegistrationDraft(newName,day,null,RegistrationDraft.BirthInformation.KNOWN,language,true,newSex),true,"BIRTH_DETAILS_CORRECTED",now);
   return true;
  }catch(PatientIdentityJdbc.Refused e){throw new SQLException("newborn details not saved: "+e.code(),"23514",e);}
 }
}
