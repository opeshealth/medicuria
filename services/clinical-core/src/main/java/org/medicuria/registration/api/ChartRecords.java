package org.medicuria.registration.api;

import java.sql.*;
import java.util.UUID;
import org.medicuria.registration.PatientMergeReversal;

/**
 * M01 for the chart reads of other modules: which records belong to one patient's chart. A merge only sets a pointer, so the records of the closed
 * patient record keep the patient they were filed under and are found through it (V1236). A reversed merge takes the pointer and the records away again;
 * a record two people then assigned to the other patient is shown with that patient. Reads only: nothing is written under a closed record.
 */
public final class ChartRecords {
 private ChartRecords(){}
 /** The patient and every record merged into it, as an SQL list. Binds the chart patient once. */
 public static final String CHART=PatientMergeReversal.CHART;
 /** The rows of {@code table} that belong to a chart, as an SQL condition on the read's own row. Binds the chart patient {@link #BINDS} times. */
 public static String belongs(String table,String ref,String filed){
  return "("+filed+" IN "+PatientMergeReversal.chartFiledUnder(table)+" AND "+PatientMergeReversal.chartOwner(table,ref,filed)+" IN "+CHART+")";
 }
 public static final int BINDS=3;
 /** The record in use for a patient id: itself, or the record it was merged into. The right to read a closed record is the right to read this one. */
 public static UUID holder(Connection c,UUID patient)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT patient_record_holder(?::uuid)")){
   p.setQueryTimeout(5);p.setObject(1,patient);
   try(ResultSet r=p.executeQuery()){r.next();return r.getObject(1,UUID.class);}
  }
 }
}
