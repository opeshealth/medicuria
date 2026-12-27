package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.medicuria.operations.domain.OperationWorkflow;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * The hospital's choice whether a step of purchasing (M21) or the stores (M22) needs a second person. Each setting ships 1: another person decides,
 * as before the settings existed. With 0 the same person may, when they hold the right to the step. PostgreSQL reads the same setting, stamps it on the
 * row at the decision and checks it (V1720 to V1731, V1741). The witness of a controlled drug is not here: no setting changes it.
 */
final class SecondPerson {
 /** M22: checking and signing a stock count. */
 static final String COUNT="stock_count_needs_second_person";
 /** M22: donations, loans and disposals. */
 static final String EXIT="stock_exit_needs_second_person";
 /** M22: closing a recall, a quarantine or a quality complaint, and ending a count freeze. */
 static final String HOLD="stock_hold_needs_second_person";
 /** M22: the decision on a temperature excursion, and its closure. It protects patients: one mistaken person could release a spoiled batch. */
 static final String EXCURSION="stock_excursion_needs_second_person";
 /** M22: signing a closed month of the stores journal. */
 static final String MONTH="stock_month_needs_second_person";
 /** M22: goods held on arrival, and returned goods. */
 static final String CHECK="stock_check_needs_second_person";
 /** M22: a department's stock request, and the enquiry of a short delivery. */
 static final String REQUEST="stock_request_needs_second_person";
 /** M21: the purchasing lists and the buying policy. */
 static final String RULES="purchasing_rules_need_second_person";
 /** M21: approving or refusing one's own purchase request. */
 static final String APPROVAL="requisition_approval_needs_second_person";
 /** M21: both signatures of a purchase above the hospital's limit by one person. */
 static final String SIGNATURES="two_signatures_need_second_person";
 /** M21: approval of a supplier and of a change to it. */
 static final String SUPPLIER="supplier_approval_needs_second_person";
 /** M21: receiving goods the same person asked for or ordered. */
 static final String RECEIPT="receipt_needs_second_person";
 /** M21: matching a supplier's invoice, and recording its payment. This setting is itself changed by two people. */
 static final String INVOICE="supplier_invoice_needs_second_person";
 private SecondPerson(){}

 /** True when the hospital lets one person do both. */
 static boolean oneMay(JdbcTemplate jdbc,OperationWorkflow.Actor a,String module,String key){
  return FacilitySettings.number(jdbc,a.cell(),a.facility(),module,key)==0;
 }
 /** The same answer as a column of a list or a record, for the row of the given alias or table. */
 static String own(String row,String key){
  return "(medicuria_operations.hospital_setting("+row+".cell_id,"+row+".facility_id,'M22','"+key+"',1)=0) AS \"ownDecisionAllowed\",";
 }
 /**
  * Says in the audit record that one person did both steps. It is written beside the audit row of the decision, in its transaction, and is a fact for the
  * audit only: no other service is told. The item is the stock item, supplier or order concerned, or null for a record that has none.
  */
 static void audit(JdbcTemplate jdbc,OperationWorkflow.Actor a,String module,UUID item,String action,UUID command,String digest){
  UUID subject=item;
  if(subject==null){
   // The register item of the module, the same one the stock office records hang on (StockOfficeService.ledgerSubject).
   subject=UUID.nameUUIDFromBytes((a.cell()+":"+a.facility()+":"+module+":stock-office-registers").getBytes(StandardCharsets.UTF_8));
   jdbc.update("INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
    +" VALUES (?,?,?,?,'STOCK_REGISTER','REGISTERED',1,?,?,'{\"title\":\"Stock office registers (audit subject)\"}'::jsonb) ON CONFLICT DO NOTHING",
    subject,a.cell(),a.facility(),module,a.actor(),a.actor());
  }
  // The step does not move the item: its own state stands before and after (the action has 64 characters, a state only 40).
  var now=jdbc.queryForMap("SELECT status,version FROM medicuria_operations.items WHERE id=?",subject);
  jdbc.update("INSERT INTO medicuria_operations.audit_events (event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,item_version,"
   +"actor_id,command_id,field_digest) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),subject,module,action,now.get("status"),now.get("status"),
   now.get("version"),a.actor(),command==null?UUID.randomUUID():command,StockOfficeService.sha(a.cell()+"|"+action+"|"+digest));
 }
}
