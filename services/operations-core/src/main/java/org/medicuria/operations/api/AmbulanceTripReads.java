package org.medicuria.operations.api;

import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * OPS-ROOT (M25) published read: ambulance trips asked for, given up, and ended with their patient handed over. The reference is the request, or the
 * assignment when nobody wrote a request, so a trip paid before it left is not charged again when it ends. A second trip of one request has its own
 * reference. A trip without a registered patient is left out. Call inside the caller's scoped transaction (FORCE RLS).
 */
public final class AmbulanceTripReads {
 private AmbulanceTripReads(){}
 private static final String T="medicuria_operations.transport_register_",AS=" AS ref,'TRIP' AS code,'Ambulance trip' AS label,c.patient_ref AS patient,";
 private static final String ASKED="SELECT c.id"+AS+"c.created_at AS at,NULL::uuid AS was FROM "+T+"cases c WHERE c.cell_id=? AND c.facility_id=? AND c.created_at>? AND c.patient_ref IS NOT NULL AND ("+
   "(c.screen='trequest' AND c.status IN('NEW','PROGRESS') AND NOT EXISTS(SELECT 1 FROM "+T+"cases g WHERE g.cell_id=c.cell_id AND g.facility_id=c.facility_id AND g.source_case=c.id AND g.status='SENT')) "+
   "OR (c.screen='assign' AND c.source_case IS NULL AND c.status IN('NEW','OK')))";
 private static final String GIVEN_UP="SELECT c.id"+AS+"t.occurred_at AS at,NULL::uuid AS was FROM "+T+"steps t JOIN "+T+"cases c ON c.cell_id=t.cell_id AND c.facility_id=t.facility_id AND c.id=t.case_id "+
   "WHERE t.cell_id=? AND t.facility_id=? AND t.screen='trequest' AND t.to_status='REJECTED' AND t.occurred_at>?";
 private static final String DONE="SELECT CASE WHEN g.id IS NULL OR EXISTS(SELECT 1 FROM "+T+"cases o JOIN "+T+"cases og ON og.cell_id=o.cell_id AND og.facility_id=o.facility_id AND og.id=o.source_case "+
   "WHERE o.cell_id=c.cell_id AND o.facility_id=c.facility_id AND o.screen='trips' AND og.source_case=g.source_case AND (o.created_at,o.id)<(c.created_at,c.id)) THEN c.id ELSE COALESCE(g.source_case,g.id) END"+AS+
   "min(t.occurred_at) AS at,c.id AS was FROM "+T+"steps t JOIN "+T+"cases c ON c.cell_id=t.cell_id AND c.facility_id=t.facility_id AND c.id=t.case_id "+
   "LEFT JOIN "+T+"cases g ON g.cell_id=c.cell_id AND g.facility_id=c.facility_id AND g.id=c.source_case AND g.screen='assign' "+
   "WHERE t.cell_id=? AND t.facility_id=? AND t.screen='trips' AND t.to_status='DONE' AND c.patient_ref IS NOT NULL AND t.occurred_at>? GROUP BY c.cell_id,c.facility_id,c.id,c.created_at,c.patient_ref,g.id,g.source_case";
 /** Recorded after this time, oldest first, at most {@code limit}. */
 public static List<BillableEvents.Event> asked(JdbcTemplate jdbc,UUID cell,UUID facility,Timestamp after,int limit){return BillableEvents.read(jdbc,ASKED,cell,facility,after,limit);}
 public static List<BillableEvents.Event> givenUp(JdbcTemplate jdbc,UUID cell,UUID facility,Timestamp after,int limit){return BillableEvents.read(jdbc,GIVEN_UP,cell,facility,after,limit);}
 public static List<BillableEvents.Event> completed(JdbcTemplate jdbc,UUID cell,UUID facility,Timestamp after,int limit){return BillableEvents.read(jdbc,DONE,cell,facility,after,limit);}
}
