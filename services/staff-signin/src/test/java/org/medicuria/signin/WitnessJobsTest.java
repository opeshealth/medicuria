package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

/** Who may confirm a controlled medicine as the second person at the pharmacy counter. */
class WitnessJobsTest {
  static final UUID NURSE = UUID.fromString("0b6f3c1e-9a7d-4c2b-8e1f-2a3b4c5d6e7f"), CASHIER = UUID.fromString("1b6f3c1e-9a7d-4c2b-8e1f-2a3b4c5d6e7f");
  static String line(String menu, UUID person, String rights) { return menu + "|Name|" + person + "|t|f|c|" + rights; }

  @Test void aNurseOrPharmacistMayAndACashierMayNot() throws Exception {
    var file = List.of("# comment", line("jobnurse2", NURSE, "x-operations=m22:request"), line("jobcashier", CASHIER, "x-operations=billing:read"));
    var jobs = new WitnessJobs(null, List.of(p -> null, p -> WitnessJobs.lineOf(file, p)));
    assertTrue(jobs.mayWitness(NURSE));
    assertFalse(jobs.mayWitness(CASHIER));
    assertFalse(jobs.mayWitness(UUID.randomUUID()), "nobody knows this person");
  }

  @Test void aSecondJobIsRecognisedByItsRights() {
    var jobs = new WitnessJobs(null, List.of());
    assertTrue(jobs.eligible(line("jobreceptionist", NURSE, "x-operations=a;x-clinical=allergy:read,medication:witness|4|1798000000")));
    assertTrue(jobs.eligible(line("pharmacist", NURSE, "x-pharmacy=pharmacy.read,pharmacy.exception.resolve")));
    assertFalse(jobs.eligible(line("jobpharmacytechnician", NURSE, "x-pharmacy=pharmacy.read,pharmacy.dispense")));
  }

  /** Beside a bed only the right medication:witness counts: no job name and no pharmacy right stands in for it. */
  @Test void aDoseIsWitnessedByJobOnlyWithTheRightItself() throws Exception {
    var file = List.of(line("jobnurse2", NURSE, "x-operations=a;x-clinical=allergy:read,medication:witness|4|1798000000"), line("jobnurse3", CASHIER, "x-pharmacy=pharmacy.exception.resolve"));
    var jobs = new WitnessJobs(null, List.of(p -> null, p -> WitnessJobs.lineOf(file, p)));
    assertTrue(jobs.mayWitnessDose(NURSE));
    assertFalse(jobs.mayWitnessDose(CASHIER));
    assertFalse(jobs.mayWitnessDose(UUID.randomUUID()), "nobody knows this person");
  }

  /** Every job passes here: a registered doctor or midwife whose job lacks medication:witness goes on to the professional register. */
  @Test void aDoseWitnessHasAccessNowWhateverTheJob() throws Exception {
    var identity = Map.of(NURSE, line("jobnurse", NURSE, "x-clinical=medication:witness"), CASHIER, line("jobdoctor", CASHIER, "x-clinical=note.sign"));
    UUID roster = UUID.randomUUID();
    var file = List.of(line("midwife", roster, "x-clinical=medication:administer"));
    var jobs = new WitnessJobs(null, List.of(identity::get, p -> WitnessJobs.lineOf(file, p)));
    assertTrue(jobs.mayActNow(NURSE));
    assertTrue(jobs.mayActNow(CASHIER));
    assertFalse(jobs.mayWitnessDose(CASHIER), "the job alone does not make this person a witness");
    assertTrue(jobs.mayActNow(roster), "the installation's own list counts too");
    assertFalse(jobs.mayActNow(UUID.randomUUID()), "neither source knows this person");
    assertTrue(new WitnessJobs(null, List.of()).mayActNow(NURSE), "no list of jobs here: the register alone decides");
    assertThrows(java.sql.SQLException.class, () -> new WitnessJobs(null, List.of(p -> { throw new java.sql.SQLException("down"); })).mayActNow(NURSE));
  }

  @Test void theHospitalMayNameOtherJobs() {
    var jobs = new WitnessJobs("jobpharmacytechnician", List.of());
    assertTrue(jobs.eligible(line("jobpharmacytechnician", NURSE, "")));
    assertFalse(jobs.eligible(line("jobnurse", NURSE, "")));
  }

  /** V444: the choice on the settings page comes before the installed list; a choice that cannot be read is never a yes. */
  @Test void theChoiceOfTheSettingsPageComesFirst() throws Exception {
    var file = List.of(line("jobdoctor", CASHIER, "x-clinical=note.sign"));
    String[] own = {null};
    var jobs = new WitnessJobs(null, List.of(p -> WitnessJobs.lineOf(file, p))).chosenBy(() -> own[0]);
    assertTrue(jobs.mayWitness(CASHIER), "nobody chose: as installed");
    own[0] = "jobnurse,jobpharmacist";
    assertFalse(jobs.mayWitness(CASHIER));
    assertThrows(java.sql.SQLException.class, () -> new WitnessJobs(null, List.of()).chosenBy(() -> { throw new java.sql.SQLException("down"); }).mayWitness(CASHIER));
    for (String bad : List.of("", " , ", "jobcashier", "jobnurse,jobcashier", "JOB_NURSE")) assertThrows(AdminSettingsStore.Refused.class, () -> AdminSettingsStore.check("wit", bad), bad);
    assertEquals("jobdoctor,jobnurse", AdminSettingsStore.check("wit", "jobnurse, jobdoctor"));
  }

  @Test void aJobThatCannotBeReadIsNeverAYes() {
    var jobs = new WitnessJobs(null, List.of(p -> { throw new java.sql.SQLException("down"); }));
    assertThrows(java.sql.SQLException.class, () -> jobs.mayWitness(NURSE));
  }

  @Test void eachWitnessPurposeHasItsOwnKey() throws Exception {
    assertNotEquals(SignInServer.stepUpProof(PinStepUpProofTest.SECRET, SignInServer.WITNESS_KEY, PinStepUpProofTest.PAYLOAD),
        SignInServer.stepUpProof(PinStepUpProofTest.SECRET, SignInServer.PHARMACY_WITNESS_KEY, PinStepUpProofTest.PAYLOAD));
  }
}
