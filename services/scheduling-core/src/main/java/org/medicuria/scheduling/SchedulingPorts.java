package org.medicuria.scheduling;

import java.time.Instant;
import java.util.UUID;
import org.medicuria.scheduling.SchedulingApplication.Actor;
import org.medicuria.scheduling.SchedulingApplication.Denied;

/**
 * Fail-closed integration contracts. Each interface models a decision that needs an external system, legislation or clinical-governance
 * approval that this service must not invent. The DEFAULT implementations refuse every request; a deployment supplies a Spring bean to enable one.
 */
public final class SchedulingPorts {
 private SchedulingPorts(){}

 /** Clinical-governance decision for an appointment override (booking outside normal rules). No policy exists, so the default refuses. */
 public interface OverrideGovernance {
  /** Returns normally only when governance approves the override request; otherwise throws Denied. */
  void authorize(Actor actor,UUID appointmentId,String reasonCode);
 }

 /** M37 notification contract: minimum-necessary reminder request. Carries NO patient identity, name, contact or clinical data. */
 public record ReminderRequest(UUID appointmentId,Instant startsAtUtc,String facilityTimeZone,UUID cell,UUID facility){}
 public interface ReminderChannel {
  /** Hands the request to the notification service (M37); throws Denied when no channel is connected. */
  void request(Actor actor,ReminderRequest request);
 }

 /** Patient proxy / consent decision (M18). Required before an appointment may be booked on behalf of a patient. */
 public interface ConsentPort {
  /** Returns normally only when the proxy is currently authorised for the patient; otherwise throws Denied. */
  void requireProxyConsent(Actor actor,UUID patientRef,UUID proxyRef);
 }

 public static final OverrideGovernance DENY_OVERRIDE=(actor,id,reason)->{throw new Denied("override_governance_unavailable");};
 public static final ReminderChannel NO_REMINDER_CHANNEL=(actor,request)->{throw new Denied("reminder_channel_unavailable");};
 public static final ConsentPort DENY_PROXY=(actor,patient,proxy)->{throw new Denied("proxy_consent_unavailable");};
}
