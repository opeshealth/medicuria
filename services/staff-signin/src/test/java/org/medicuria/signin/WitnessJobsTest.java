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

  @Test void theHospitalMayNameOtherJobs() {
    var jobs = new WitnessJobs("jobpharmacytechnician", List.of());
    assertTrue(jobs.eligible(line("jobpharmacytechnician", NURSE, "")));
    assertFalse(jobs.eligible(line("jobnurse", NURSE, "")));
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
