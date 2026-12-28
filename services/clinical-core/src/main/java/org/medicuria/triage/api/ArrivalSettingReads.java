package org.medicuria.triage.api;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.OptionalInt;
import org.medicuria.triage.ArrivalOption;

/**
 * M03 public read for other modules: the versioned reception and triage settings that decide something outside M03. Everything runs on the caller's
 * scoped connection (FORCE RLS applies), so the value is the one of the caller's facility.
 */
public final class ArrivalSettingReads {
 private ArrivalSettingReads(){}
 /** SQL expression, no bind: hours after which a proposed outcome counts as waiting too long (setting outcomeLateHours; 48 without a choice, as {@link ArrivalOption#OUTCOME_LATE_HOURS}). */
 public static final String OUTCOME_LATE_HOURS=latest("outcomeLateHours",48);
 /** SQL expression, no bind: days after which an order without its result counts as overdue (setting orderOverdueDays; 7 without a choice, as {@link ArrivalOption#ORDER_OVERDUE_DAYS}). */
 public static final String ORDER_OVERDUE_DAYS=latest("orderOverdueDays",7);
 /** The number of the version in force, or the default when the hospital never chose. */
 private static String latest(String field,int fallback){
  return "COALESCE((SELECT (vs.options->>'"+field+"')::integer FROM consultation_arrival_settings vs ORDER BY vs.version DESC LIMIT 1),"+fallback+")";
 }
 /** Latest visits of a patient whose signed notes a director may read. */
 public static int directorNoteVisits(Connection c)throws SQLException{
  return ArrivalOption.DIRECTOR_NOTE_VISITS.in(c) instanceof Integer visits?visits:20;
 }
 /** Hours an open visit is continued by a new consultation (0: always a new visit); empty while the hospital leaves the installation's value in force. */
 public static OptionalInt visitReuseHours(Connection c)throws SQLException{
  return ArrivalOption.VISIT_REUSE_HOURS.in(c) instanceof Integer hours?OptionalInt.of(hours):OptionalInt.empty();
 }
}
