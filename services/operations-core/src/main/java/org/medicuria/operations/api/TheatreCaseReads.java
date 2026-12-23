package org.medicuria.operations.api;

import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/** OPS-ROOT (M14) published read: procedures booked and not started, and bookings cancelled. The reference is the case. A case without a patient identifier has nobody to bill. Call inside the caller's scoped transaction (FORCE RLS). */
public final class TheatreCaseReads {
 private TheatreCaseReads(){}
 private static final String PATIENT="CASE WHEN c.patient_ref ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' THEN c.patient_ref::uuid END";
 private static final String BOOKED="SELECT c.case_id AS ref,c.procedure_code AS code,'Procedure '||c.procedure_code AS label,"+PATIENT+" AS patient,c.created_at AS at,NULL::uuid AS was "+
   "FROM medicuria_operations.m14_cases c WHERE c.cell_id=? AND c.facility_id=? AND c.created_at>? AND c.state IN('PROPOSED','BOOKED','PRE_OP_VERIFIED') AND "+PATIENT+" IS NOT NULL";
 private static final String CANCELLED="SELECT c.case_id AS ref,c.procedure_code AS code,'Procedure '||c.procedure_code AS label,"+PATIENT+" AS patient,e.occurred_at AS at,NULL::uuid AS was "+
   "FROM medicuria_operations.m14_audit_events e JOIN medicuria_operations.m14_cases c ON c.cell_id=e.cell_id AND c.facility_id=e.facility_id AND c.case_id=e.case_id "+
   "WHERE e.cell_id=? AND e.facility_id=? AND e.action='CASE_CANCELLED' AND e.occurred_at>?";
 /** Recorded after this time, oldest first, at most {@code limit}. */
 public static List<BillableEvents.Event> booked(JdbcTemplate jdbc,UUID cell,UUID facility,Timestamp after,int limit){return BillableEvents.read(jdbc,BOOKED,cell,facility,after,limit);}
 public static List<BillableEvents.Event> cancelled(JdbcTemplate jdbc,UUID cell,UUID facility,Timestamp after,int limit){return BillableEvents.read(jdbc,CANCELLED,cell,facility,after,limit);}
}
