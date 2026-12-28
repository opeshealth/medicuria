package org.medicuria.facility.api;

import java.time.Instant;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/** M04 port: makes a visit answer to another doctor. The composition root wires the chart (M05), which owns the commands and the right encounter.assign. */
@FunctionalInterface public interface VisitDoctor {
 /**
  * True when the visit now answers to {@code doctor}. False, with nothing changed, when this person may not assign or the visit is not in progress.
  * Throws {@link NotChanged} when the visit changed meanwhile: the person saves again.
  */
 boolean change(TrustedAccessContext a,UUID encounter,UUID patient,UUID doctor,Instant now);
 final class NotChanged extends RuntimeException {
  public NotChanged(){super("visit_doctor_not_changed");}
 }
}
