package org.medicuria.operations.api;

import java.util.UUID;
import org.medicuria.operations.domain.OperationWorkflow;

/** A module that must act when the registry says a patient has died. Called in the transaction that keeps the fact, once per event, inside the facility's scope. */
@FunctionalInterface public interface PatientFactListener {
 /** Tells the people who can cancel or release. The module cancels nothing itself. */
 void patientDied(OperationWorkflow.Actor relay,UUID eventId,UUID patient);
}
