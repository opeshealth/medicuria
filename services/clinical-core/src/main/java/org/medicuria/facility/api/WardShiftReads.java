package org.medicuria.facility.api;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.NurseShiftAssignmentJdbc;

/**
 * M04 public read for other modules: the nurses whose shift runs now on a ward, and who planned each of those shifts (the ward manager or a head of
 * department, nobody else may). Runs on the caller's scoped connection (FORCE RLS applies) and also filters tenant and facility explicitly.
 */
public final class WardShiftReads {
 private WardShiftReads(){}
 public record Shift(UUID nurse,UUID plannedBy){}
 /** A longer list is a wrong shift plan, not a team. */
 private static final int MOST=24;
 /** The running shifts of the ward; without a ward, those that cover the bed the patient is in now. Empty when neither is known. */
 public static List<Shift> running(Connection c,UUID tenant,UUID facility,UUID ward,UUID patient,Instant now)throws SQLException{
  return NurseShiftAssignmentJdbc.running(c,tenant,facility,ward,patient,now,MOST).stream().map(x->new Shift(x[0],x[1])).toList();
 }
}
