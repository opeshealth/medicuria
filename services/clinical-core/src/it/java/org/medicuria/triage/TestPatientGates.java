package org.medicuria.triage;

/** TEST-ONLY gates. Lives in the test tree on purpose: main has no permissive gate and no coordinator constructor without a gate. */
public final class TestPatientGates {
 private TestPatientGates(){}
 /** Admits every patient; only for unit and integration tests that exercise something other than the existence gate. */
 public static final TriageCommandCoordinator.PatientGate ALLOW_ALL=(identity,patient)->{};
}
