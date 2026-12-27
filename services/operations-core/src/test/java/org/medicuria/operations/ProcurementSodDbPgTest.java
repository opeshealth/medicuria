package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.UUID;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;

/**
 * V022: M21 segregation of duties enforced by the database itself. Every negative case is attempted
 * by direct SQL as the restricted NOBYPASSRLS runtime role (no service code in between); the matching
 * positive case proves the legitimate path still works. Synthetic fixtures only.
 */
final class ProcurementSodDbPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 private final UUID maker=UUID.randomUUID(),checker=UUID.randomUUID(),other=UUID.randomUUID();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private Connection scoped() throws SQLException{
  Connection c=DriverManager.getConnection(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
   System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  try(PreparedStatement p=c.prepareStatement("SELECT set_config('medicuria.cell',?,false),set_config('medicuria.facility',?,false)")){
   p.setString(1,cell.toString());p.setString(2,facility.toString());p.execute();}
  return c;
 }
 private void run(String sql,Object...args) throws SQLException{
  try(Connection c=scoped();PreparedStatement p=c.prepareStatement(sql)){
   for(int i=0;i<args.length;i++)p.setObject(i+1,args[i]);
   p.executeUpdate();
  }
 }
 private void denied(String code,String sql,Object...args){
  var e=assertThrows(SQLException.class,()->run(sql,args));
  assertEquals("23514",e.getSQLState());
  assertTrue(e.getMessage().contains(code),e.getMessage());
 }
 private UUID item(String type,String status,UUID createdBy) throws SQLException{
  UUID id=UUID.randomUUID();
  run("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "VALUES(?,?,?,'M21',?,?,1,?,?,'{}'::jsonb)",id,cell,facility,type,status,createdBy,createdBy);
  return id;
 }
 /** V1020: a legitimate M21 approval carries the approver's stamp (limit off, one signature enough). */
 private void stamp(UUID id,UUID approver) throws SQLException{
  run("INSERT INTO medicuria_operations.m21_approval_stamps(cell_id,facility_id,item_id,approver,amount_minor,threshold_minor) VALUES(?,?,?,?,0,0)",
   cell,facility,id,approver);
 }
 private void move(UUID id,String status,UUID actor) throws SQLException{
  run("UPDATE medicuria_operations.items SET status=?,version=version+1,last_actor=? WHERE id=? AND cell_id=?",
   status,actor,id,cell);
 }

 @Test void runtimeRoleIsRestricted() throws Exception{
  ready();
  try(Connection c=scoped();var s=c.createStatement();
      var rs=s.executeQuery("SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user")){
   assertTrue(rs.next());assertFalse(rs.getBoolean(1));assertFalse(rs.getBoolean(2));}
 }

 @Test void requesterCannotApproveRejectOrMatchOwnRequisition() throws Exception{
  ready();
  UUID a=item("REQUISITION","SUBMITTED",maker);
  denied("m21_maker_checker","UPDATE medicuria_operations.items SET status='APPROVED',last_actor=? WHERE id=? AND cell_id=?",maker,a,cell);
  denied("m21_maker_checker","UPDATE medicuria_operations.items SET status='REJECTED',last_actor=? WHERE id=? AND cell_id=?",maker,a,cell);
  stamp(a,checker);
  move(a,"APPROVED",checker); // legitimate independent approver
  UUID r=item("REQUISITION","RECEIVED",maker);
  denied("m21_maker_checker","UPDATE medicuria_operations.items SET status='MATCHED',last_actor=? WHERE id=? AND cell_id=?",maker,r,cell);
  move(r,"MATCHED",checker);
 }

 @Test void supplierQualifySuspendRequalifyNeedAnIndependentActor() throws Exception{
  ready();
  UUID s=item("SUPPLIER","SUPPLIER_DRAFT",maker);
  denied("m21_maker_checker","UPDATE medicuria_operations.items SET status='SUPPLIER_QUALIFIED',last_actor=? WHERE id=? AND cell_id=?",maker,s,cell);
  move(s,"SUPPLIER_QUALIFIED",checker);
  denied("m21_maker_checker","UPDATE medicuria_operations.items SET status='SUPPLIER_SUSPENDED',last_actor=? WHERE id=? AND cell_id=?",maker,s,cell);
  move(s,"SUPPLIER_SUSPENDED",checker);
  denied("m21_maker_checker","UPDATE medicuria_operations.items SET status='SUPPLIER_QUALIFIED',last_actor=? WHERE id=? AND cell_id=?",maker,s,cell);
  move(s,"SUPPLIER_QUALIFIED",other);
 }

 @Test void requesterIdentityCannotBeRewrittenToDefeatTheCheck() throws Exception{
  ready();
  UUID a=item("REQUISITION","SUBMITTED",maker);
  denied("m21_requester_immutable","UPDATE medicuria_operations.items SET created_by=? WHERE id=? AND cell_id=?",checker,a,cell);
  // non-status edits by the same actor remain possible (no rule is invented for them)
  run("UPDATE medicuria_operations.items SET version=version+1,last_actor=? WHERE id=? AND cell_id=?",maker,a,cell);
 }

 @Test void approverWithDeclaredConflictOfInterestCannotApprove() throws Exception{
  ready();
  UUID a=item("REQUISITION","SUBMITTED",maker);
  run("INSERT INTO medicuria_operations.procurement_conflict_declarations(declaration_id,cell_id,facility_id,item_id,declarant,conflict,note) "+
   "VALUES(?,?,?,?,?,true,'synthetic conflict')",UUID.randomUUID(),cell,facility,a,checker);
  run("INSERT INTO medicuria_operations.procurement_conflict_declarations(declaration_id,cell_id,facility_id,item_id,declarant,conflict,note) "+
   "VALUES(?,?,?,?,?,false,'')",UUID.randomUUID(),cell,facility,a,other);
  denied("m21_conflict_of_interest","UPDATE medicuria_operations.items SET status='APPROVED',last_actor=? WHERE id=? AND cell_id=?",checker,a,cell);
  stamp(a,other);
  move(a,"APPROVED",other); // declared no-conflict approver passes
 }

 @Test void matcherCannotBeInvoiceRecorderReceiverOrRequester() throws Exception{
  ready();
  UUID recorder=UUID.randomUUID(),receiver=UUID.randomUUID(),matcher=UUID.randomUUID();
  UUID r=item("REQUISITION","RECEIVED",maker);
  UUID receipt=UUID.randomUUID();
  run("INSERT INTO medicuria_operations.procurement_receipts(receipt_id,cell_id,facility_id,item_id,receipt_ref,payload_digest,received_by) "+
   "VALUES(?,?,?,?,?,repeat('a',64),?)",receipt,cell,facility,r,"GRN-"+receipt,receiver);
  run("INSERT INTO medicuria_operations.procurement_invoices(invoice_id,cell_id,facility_id,item_id,invoice_ref,amount_minor,currency,recorded_by) "+
   "VALUES(?,?,?,?,?,100,'XAF',?)",UUID.randomUUID(),cell,facility,r,"INV-"+receipt,recorder);
  String ins="INSERT INTO medicuria_operations.procurement_matches(match_id,cell_id,facility_id,item_id,ordered_minor,accepted_minor,invoice_minor,currency,matched_by) "+
   "VALUES(?,?,?,?,100,100,100,'XAF',?)";
  denied("m21_match_segregation",ins,UUID.randomUUID(),cell,facility,r,recorder);
  denied("m21_match_segregation",ins,UUID.randomUUID(),cell,facility,r,receiver);
  denied("m21_match_segregation",ins,UUID.randomUUID(),cell,facility,r,maker);
  run(ins,UUID.randomUUID(),cell,facility,r,matcher); // independent matcher passes
 }

 /** V1794: supplier_invoice_needs_second_person at 0 lets the invoice recorder match, never the receiver; match_tolerance_percent bounds the difference. */
 @Test void theMatchFollowsTheSettingsOfTheHospital() throws Exception{
  ready();
  UUID recorder=UUID.randomUUID(),receiver=UUID.randomUUID();
  UUID r=item("REQUISITION","RECEIVED",maker),receipt=UUID.randomUUID();
  run("INSERT INTO medicuria_operations.procurement_receipts(receipt_id,cell_id,facility_id,item_id,receipt_ref,payload_digest,received_by) "+
   "VALUES(?,?,?,?,?,repeat('a',64),?)",receipt,cell,facility,r,"GRN-"+receipt,receiver);
  run("INSERT INTO medicuria_operations.procurement_invoices(invoice_id,cell_id,facility_id,item_id,invoice_ref,amount_minor,currency,recorded_by) "+
   "VALUES(?,?,?,?,?,102,'XAF',?)",UUID.randomUUID(),cell,facility,r,"INV-"+receipt,recorder);
  String ins="INSERT INTO medicuria_operations.procurement_matches(match_id,cell_id,facility_id,item_id,ordered_minor,accepted_minor,invoice_minor,currency,matched_by,tolerance_percent) "+
   "VALUES(?,?,?,?,100,100,?,'XAF',?,50)";
  denied("m21_match_segregation",ins,UUID.randomUUID(),cell,facility,r,102L,recorder);
  try(Connection c=DriverManager.getConnection(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD"));
    PreparedStatement p=c.prepareStatement("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M21','supplier_invoice_needs_second_person','0'::jsonb,?)")){
   p.setObject(1,cell);p.setObject(2,facility);p.setObject(3,checker);p.executeUpdate();}
  denied("m21_match_segregation",ins,UUID.randomUUID(),cell,facility,r,102L,receiver);
  // The writer's own 50 percent is not believed: the shipped 2 percent is stamped.
  denied("procurement_matches_within_tolerance",ins,UUID.randomUUID(),cell,facility,r,103L,recorder);
  run(ins,UUID.randomUUID(),cell,facility,r,102L,recorder);
 }

 @Test void onlyTheRequesterMayRecordLines() throws Exception{
  ready();
  UUID a=item("REQUISITION","DRAFT",maker);
  String ins="INSERT INTO medicuria_operations.procurement_lines(line_id,cell_id,facility_id,item_id,line_no,description,quantity,unit_price_minor,recorded_by) "+
   "VALUES(?,?,?,?,1,'synthetic',1,10,?)";
  denied("m21_lines_requester_only",ins,UUID.randomUUID(),cell,facility,a,checker);
  run(ins,UUID.randomUUID(),cell,facility,a,maker);
 }
}
