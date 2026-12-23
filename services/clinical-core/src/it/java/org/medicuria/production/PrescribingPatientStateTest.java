package org.medicuria.production;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.medicuria.nursing.api.PregnancyReads.Latest;
import org.medicuria.registration.api.PatientAgeSexReads.Basis;

/** What a dose rule may know about the patient: recorded facts only, and "not recorded" is never "no". */
class PrescribingPatientStateTest {
 private static final LocalDate TODAY=LocalDate.of(2026,12,23);
 private static Basis born(String sex,LocalDate day){return new Basis(sex,day,null,TODAY);}

 @Test void aBabyHasItsAgeInDays(){
  var s=PrescribingPatientState.of(born("FEMALE",TODAY.minusDays(40)),null,TODAY);
  assertEquals(40,s.ageDays());assertEquals(0,s.ageYears());assertNull(s.pregnant());
 }
 @Test void aRegisteredPregnancyCountsUntilFortyTwoWeeks(){
  var woman=born("FEMALE",LocalDate.of(1998,5,1));
  assertEquals(true,PrescribingPatientState.of(woman,new Latest(TODAY.plusDays(60),null),TODAY).pregnant());
  assertEquals(true,PrescribingPatientState.of(woman,new Latest(TODAY.minusDays(14),null),TODAY).pregnant());
  assertNull(PrescribingPatientState.of(woman,new Latest(TODAY.minusDays(15),null),TODAY).pregnant());
 }
 @Test void aRecordedBirthGivesTheDaysSince(){
  var s=PrescribingPatientState.of(born("FEMALE",LocalDate.of(1998,5,1)),new Latest(TODAY.minusDays(8),TODAY.minusDays(10)),TODAY);
  assertNull(s.pregnant());assertEquals(10,s.daysSinceDelivery());assertNull(s.dueDate());
 }
 @Test void aMalePatientIsNotPregnantAndNothingElseIsGuessed(){
  assertEquals(false,PrescribingPatientState.of(born("MALE",null),null,TODAY).pregnant());
  var unknown=PrescribingPatientState.of(Basis.UNKNOWN,null,TODAY);
  assertNull(unknown.ageDays());assertNull(unknown.ageYears());assertNull(unknown.sex());assertNull(unknown.pregnant());
 }
}
