package org.medicuria.operations.billing;

import java.util.*;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * The services of one visit, on whichever bill they stand. One outpatient visit can have several bills: the consultation fee is on the bill of the
 * arrival, medicines are often on a bill that names no visit (the pharmacy does not know it), and tests and care are on the bill of the consultation
 * record. An insurer's claim takes them all. Read only.
 *
 * Belongs to the visit, and never to two visits:
 * - every charge on a bill that names the consultation record itself;
 * - the bill of the arrival (it names no consultation record), for the first consultation record after that arrival, within the hours of the setting
 *   {@link ConsultationFeeService#WINDOW_SETTING};
 * - a charge on a bill that names neither, given after that arrival (or the start of this record), before the patient's next arrival or next
 *   record, and at most that many hours after the last service of this one.
 * From the last two, what the patient has already paid in full is left out: the insurer is not asked for it again.
 */
final class VisitBills {
 private static final String T="medicuria_operations.";
 private VisitBills(){}
 /** One charge of the visit. {@code own}: its bill names the visit itself. {@code shared}: its bill may also hold services of other days. */
 record Item(UUID charge,UUID invoice,long amount,boolean own,boolean shared){}

 /** Its parameters are named beside the values in {@link #of}. */
 private static final String SQL=
  "WITH who AS (SELECT b.patient_ref FROM "+T+"m19_billable_items b WHERE b.cell_id=? AND b.facility_id=? AND b.encounter_ref=? "+
   "UNION SELECT a.patient_ref FROM "+T+"m19_accounts a WHERE a.cell_id=? AND a.facility_id=? AND a.encounter_ref=?),"+
  // Every consultation record of this patient, each time billing heard of it.
  "seen AS (SELECT b.patient_ref,b.encounter_ref,b.occurred_at AS at FROM "+T+"m19_billable_items b JOIN who ON who.patient_ref=b.patient_ref WHERE b.cell_id=? AND b.facility_id=? AND b.encounter_ref IS NOT NULL "+
   "UNION ALL SELECT a.patient_ref,a.encounter_ref,a.created_at FROM "+T+"m19_accounts a JOIN who ON who.patient_ref=a.patient_ref WHERE a.cell_id=? AND a.facility_id=? AND a.encounter_ref IS NOT NULL),"+
  "me AS (SELECT patient_ref,min(at) AS first,max(at) AS last FROM seen WHERE encounter_ref=? GROUP BY patient_ref),"+
  "records AS (SELECT s.patient_ref,s.encounter_ref,min(s.at) AS first FROM seen s JOIN me ON me.patient_ref=s.patient_ref WHERE s.encounter_ref<>? GROUP BY s.patient_ref,s.encounter_ref),"+
  // The bills of arrivals, at the time the patient arrived.
  "arrivals AS (SELECT a.patient_ref,a.account_id,COALESCE((SELECT min(b.occurred_at) FROM "+T+"m19_billable_items b WHERE b.cell_id=a.cell_id AND b.facility_id=a.facility_id AND b.source_kind='"+ConsultationFeeService.KIND+"' AND b.source_ref=a.visit_ref),a.created_at) AS at "+
   "FROM "+T+"m19_accounts a JOIN me ON me.patient_ref=a.patient_ref WHERE a.cell_id=? AND a.facility_id=? AND a.visit_ref IS NOT NULL AND a.encounter_ref IS NULL),"+
  "mine AS (SELECT me.*,ar.account_id AS arrival_account,COALESCE(ar.at,me.first) AS since,LEAST(me.last+make_interval(hours=>?),"+
   "(SELECT min(r.first) FROM records r WHERE r.patient_ref=me.patient_ref AND (r.first,r.encounter_ref)>(me.first,?::uuid)),(SELECT min(n.at) FROM arrivals n WHERE n.patient_ref=me.patient_ref AND n.at>me.first)) AS until "+
   "FROM me LEFT JOIN LATERAL (SELECT x.account_id,x.at FROM arrivals x WHERE x.patient_ref=me.patient_ref AND x.at<=me.first AND x.at>me.first-make_interval(hours=>?) "+
    // The first record after the arrival takes its fee; of two at the same moment, the one with the lower number.
    "AND NOT EXISTS(SELECT 1 FROM records r WHERE r.patient_ref=me.patient_ref AND r.first>=x.at AND (r.first,r.encounter_ref)<(me.first,?::uuid)) "+
    "ORDER BY x.at DESC,x.account_id LIMIT 1) ar ON true) "+
  "SELECT c.charge_id,c.invoice_id,c.net_minor+c.tax_minor AS amount,(a.encounter_ref IS NOT NULL) AS own,(a.encounter_ref IS NULL AND a.visit_ref IS NULL) AS shared "+
  "FROM "+T+"m19_charges c JOIN "+T+"m19_accounts a ON a.cell_id=c.cell_id AND a.facility_id=c.facility_id AND a.account_id=c.account_id "+
  "LEFT JOIN "+T+"m19_invoices i ON i.cell_id=c.cell_id AND i.facility_id=c.facility_id AND i.invoice_id=c.invoice_id "+
  "LEFT JOIN "+T+"m19_billable_items b ON b.cell_id=c.cell_id AND b.facility_id=c.facility_id AND b.charge_id=c.charge_id "+
  "LEFT JOIN mine m ON m.patient_ref=a.patient_ref "+
  "WHERE c.cell_id=? AND c.facility_id=? AND c.status IN('POSTED','INVOICED') AND (a.encounter_ref=? OR (a.encounter_ref IS NULL AND m.patient_ref IS NOT NULL "+
   "AND (a.account_id=m.arrival_account OR (a.visit_ref IS NULL AND (b.encounter_ref IS NULL OR b.encounter_ref=?) AND COALESCE(b.occurred_at,c.created_at)>=m.since AND COALESCE(b.occurred_at,c.created_at)<m.until)) "+
   "AND NOT (i.invoice_id IS NOT NULL AND i.paid_minor>0 AND i.payer_allocated_minor=0 AND i.total_minor-i.paid_minor-i.credited_minor<=0))) "+
  "ORDER BY c.created_at,c.charge_id";

 /** Call inside the scoped transaction. Empty when billing holds nothing of this visit. */
 static List<Item> of(BillingCore core,OperationWorkflow.Actor a,UUID encounter){
  int hours=(int)org.medicuria.operations.api.FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",ConsultationFeeService.WINDOW_SETTING);
  return core.jdbc.query(SQL,(r,i)->new Item(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getLong(3),r.getBoolean(4),r.getBoolean(5)),
   a.cell(),a.facility(),encounter,a.cell(),a.facility(),encounter,               // who
   a.cell(),a.facility(),a.cell(),a.facility(),encounter,encounter,               // seen, me, records
   a.cell(),a.facility(),hours,encounter,hours,encounter,                         // arrivals, mine
   a.cell(),a.facility(),encounter,encounter);                                    // the charges
 }
}
