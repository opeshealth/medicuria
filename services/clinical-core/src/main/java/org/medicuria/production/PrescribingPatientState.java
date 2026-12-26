package org.medicuria.production;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import org.medicuria.medication.MedicationPorts.PatientState;
import org.medicuria.medication.MedicationPorts.PatientStatePort;
import org.medicuria.nursing.api.PregnancyReads;
import org.medicuria.registration.api.PatientAgeSexReads;
import org.medicuria.safety.HospitalDay;
import org.medicuria.security.TrustedAccessContext;

/**
 * Age, sex and pregnancy for the dose rules and for the person who prescribes or dispenses. The composition root joins them, because the maternity
 * register belongs to a module that itself uses the medication module. What nobody recorded stays null: a rule that needs it says it could not be decided.
 */
public final class PrescribingPatientState implements PatientStatePort {
 @Override public PatientState of(Connection c,TrustedAccessContext a,UUID patient,Instant now) throws SQLException {
  return of(PatientAgeSexReads.of(c,patient),PregnancyReads.of(c,a.tenantId(),a.facilityId(),patient,HospitalDay.zone(a)),HospitalDay.of(a,now));
 }
 static PatientState of(PatientAgeSexReads.Basis who,PregnancyReads.Latest last,LocalDate today){
  Integer days=who.ageInDays(today);
  LocalDate born=days==null?null:today.minusDays(days);
  Boolean pregnant=null;LocalDate due=null;Integer sinceBirth=null;
  if("MALE".equalsIgnoreCase(who.sex()))pregnant=false;
  else if(last!=null&&last.bornOn()!=null)sinceBirth=last.bornOn().isAfter(today)?null:(int)ChronoUnit.DAYS.between(last.bornOn(),today);
  // A pregnancy with no birth recorded here counts until 42 completed weeks (WHO, ICD-10: post-term), two weeks after the due date. Later it is not known.
  // Without a due date she counts as pregnant until a birth or an end is recorded: the warnings stay.
  else if(last!=null&&!last.ended()&&(last.dueDate()==null||!today.isAfter(last.dueDate().plusWeeks(2)))){pregnant=true;due=last.dueDate();}
  return new PatientState(days,born==null?null:Period.between(born,today).getYears(),who.sex(),pregnant,due,sinceBirth);
 }
}
