package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The hospital's own laboratory settings drawn on the laboratory Settings page that are a hospital choice and are enforced
 * by this service: the STAT turnaround target (minutes, displayed against STAT samples) and whether a failed quality
 * control stops result entry on that analyzer. Each change is a new versioned row carrying a reason code (V512); with no
 * row the registered industry defaults apply (60 minutes; stop ON - registers/facility-settings.d/lab-turnaround.json).
 * V1167 adds two more, both ON unless the hospital changes them, as drawn: an analyser result is accepted by one person and verified by another
 * (lab.analyserSecondPerson), and the laboratory may record a critical result read back by telephone (lab.criticalPhoneAcknowledgement). The
 * database guards read the same row. The second-person receive and validate rules are deliberately NOT here: they are safety rules enforced in the database
 * (V091/V092) and are shown on the page as always on, never as a switch.
 */
public final class LabSettingsService {
 static final int DEFAULT_STAT_MINUTES = 60;
 static final boolean DEFAULT_QC_STOP = true;

 static final boolean DEFAULT_ANALYSER_SECOND_PERSON = true;
 static final boolean DEFAULT_PHONE_ACKNOWLEDGEMENT = true;

 public record Current(int statTurnaroundMinutes, boolean qcStopOnFail, boolean analyserSecondPerson, boolean phoneAcknowledgement, int version) {}

 private final LabKernel k;
 public LabSettingsService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 /** The settings in force inside an open transaction: the latest hospital row, or the registered defaults before any change. */
 static Current current(Connection c) throws SQLException {
  Object[] row = one(c, "SELECT stat_turnaround_minutes, qc_stop_on_fail, analyser_second_person, phone_acknowledgement, version FROM lab_settings_versions ORDER BY version DESC LIMIT 1",
   r -> new Object[]{r.getInt(1), r.getBoolean(2), r.getBoolean(3), r.getBoolean(4), r.getInt(5)});
  return row == null ? new Current(DEFAULT_STAT_MINUTES, DEFAULT_QC_STOP, DEFAULT_ANALYSER_SECOND_PERSON, DEFAULT_PHONE_ACKNOWLEDGEMENT, 0)
   : new Current((Integer) row[0], (Boolean) row[1], (Boolean) row[2], (Boolean) row[3], (Integer) row[4]);
 }

 public Map<String, Object> view(TrustedAccessContext a) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   Current cur = current(c);
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("statTurnaroundMinutes", cur.statTurnaroundMinutes());
   out.put("qcStopOnFail", cur.qcStopOnFail());
   out.put("analyserSecondPerson", cur.analyserSecondPerson());
   out.put("phoneAcknowledgement", cur.phoneAcknowledgement());
   out.put("version", cur.version());
   out.put("source", cur.version() == 0 ? "default" : "hospital");
   return out;
  });
 }

 public Result change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, null, null, reasonCode, expectedVersion, now);
 }
 /** A null switch means the caller did not send it: the value in force is kept, so an older form never resets a setting it does not show. */
 public Result change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, String reasonCode, int expectedVersion, Instant now) {
  String ref = k.guard(a, "lab:config_propose");
  if (statMinutes < 1 || statMinutes > 1440 || reasonCode == null || !REASON.matcher(reasonCode).matches()) throw new Refused("invalid_settings");
  String d = digest("lab.settings.change", String.valueOf(statMinutes), String.valueOf(qcStop), reasonCode, String.valueOf(expectedVersion)
   + (analyserSecondPerson == null ? "" : "|analyserSecondPerson=" + analyserSecondPerson) + (phoneAcknowledgement == null ? "" : "|phoneAcknowledgement=" + phoneAcknowledgement));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.settings.change", d);
   if (done != null) return new Result(done, true);
   Current cur = current(c);
   if (expectedVersion != cur.version()) throw new Refused("stale_version");
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_settings_versions (tenant_id,facility_id,settings_id,command_id,version,stat_turnaround_minutes,qc_stop_on_fail,analyser_second_person,phone_acknowledgement,reason_code,changed_by,changed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, cur.version() + 1, statMinutes, qcStop,
    analyserSecondPerson == null ? cur.analyserSecondPerson() : analyserSecondPerson, phoneAcknowledgement == null ? cur.phoneAcknowledgement() : phoneAcknowledgement, reasonCode, a.actorId(), now);
   k.outbox(c, a, "lab_settings", id, cur.version() + 1, "lab.settings.changed", command, Map.of("settingsId", id.toString(), "version", String.valueOf(cur.version() + 1)));
   k.audit(c, a, ref, command, "lab.settings.change", "lab_settings", id, id, d);
   return new Result(id, false);
  });
 }
}
