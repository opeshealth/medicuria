package org.medicuria.operations;

import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.*;

/**
 * Transactional downstream tables for seven administrative bounded contexts.
 * Called only inside OperationsStore's scoped, RLS-verified JDBC transaction.
 * All SQL is static/parameterized. Any failed invariant rolls back aggregate,
 * audit, idempotency and outbox together.
 */
final class OperationsDomainEffects {
 private OperationsDomainEffects(){}
 private static String str(OperationWorkflow.Item item,String field){
  Object o=item.fields().get(field);
  if(!(o instanceof String value)||value.isBlank())
   throw new WorkflowViolation("required_business_field_missing");
  return value;
 }
 private static UUID ref(OperationWorkflow.Item item,String field){
  try{return UUID.fromString(str(item,field));}
  catch(IllegalArgumentException e){throw new WorkflowViolation("invalid_resource_reference");}
 }
 private static Instant time(OperationWorkflow.Item item,String field){
  try{return Instant.parse(str(item,field));}
  catch(RuntimeException e){throw new WorkflowViolation("invalid_work_order_time");}
 }
 private static long amount(OperationWorkflow.Item item,String field){
  Object raw=item.fields().get(field);
  if(!(raw instanceof Number number)||number.longValue()<0)
   throw new WorkflowViolation("invalid_amount");
  return number.longValue();
 }
 private static int update(JdbcTemplate jdbc,String sql,Object... args){
  int count=jdbc.update(sql,args);
  if(count!=1)throw new WorkflowViolation("downstream_state_inconsistent");
  return count;
 }
 /** Only a value the command sets is checked, so a record keeps a code that the facility removed from its list later. */
 private static void facilityLists(JdbcTemplate jdbc,OperationWorkflow.Item before,OperationWorkflow.Item after){
  if(!after.module().equals("M23"))return;
  facilityCode(jdbc,before,after,"disposalMethod","disposal_methods","invalid_disposal_method");
  facilityCode(jdbc,before,after,"requestCategory","facility_categories","invalid_facility_category");
 }
 private static void facilityCode(JdbcTemplate jdbc,OperationWorkflow.Item before,OperationWorkflow.Item after,String field,String key,String refusal){
  Object value=after.fields().get(field);
  if(value!=null&&(before==null||!value.equals(before.fields().get(field))))
   FacilitySettings.requireCode(jdbc,after.cell(),after.facility(),"M23",key,(String)value,refusal);
 }
 static void onCreate(JdbcTemplate jdbc,OperationWorkflow.Item item){
  facilityLists(jdbc,null,item);
  if(item.module().equals("M37")&&item.recordType().equals("MESSAGE")){
   update(jdbc,"INSERT INTO medicuria_operations.notification_jobs "+
    // The hospital's language of messages (m37.settings); English while it never chose one.
    "(cell_id,facility_id,item_id,recipient_ref,template_ref,channel,locale) VALUES (?,?,?,?,?,?,"+
    "COALESCE((SELECT s.default_locale FROM medicuria_operations.notification_settings s WHERE s.cell_id=? AND s.facility_id=?),'en'))",
    item.cell(),item.facility(),item.id(),str(item,"recipientRef"),str(item,"templateRef"),
    str(item,"channel"),item.cell(),item.facility());
  }
 }
 /**
  * Runs the module's own checks and writes for one change of state. Called by OperationsStore inside the transition's transaction, so a refusal
  * here undoes the whole change.
  */
 static void onTransition(JdbcTemplate jdbc,OperationWorkflow.Item before,
                          OperationWorkflow.Item after,String action){
  facilityLists(jdbc,before,after);
  String module=after.module(),type=after.recordType();
  if(module.equals("M21")&&type.equals("REQUISITION"))procurement(jdbc,after,action);
  if(module.equals("M23")&&type.equals("WORK_ORDER"))maintenance(jdbc,after,action);
  if(module.equals("M23")&&type.equals("ASSET")&&(action.equals("RETURN_TO_SERVICE")||action.equals("ACTIVATE")))MaintenanceGuards.requireNoActiveHold(jdbc,after);
  if(module.equals("M23")&&type.equals("ASSET")&&action.equals("RETURN_TO_SERVICE")){
   UUID work=ref(after,"workOrderRef");
   Long verified=jdbc.queryForObject(
    "SELECT count(*) FROM medicuria_operations.maintenance_orders " +
    "WHERE cell_id=? AND facility_id=? AND item_id=? AND asset_ref=? AND state='VERIFIED'",
    Long.class,after.cell(),after.facility(),work,after.id());
   if(verified==null||verified!=1)throw new WorkflowViolation("maintenance_clearance_not_verified");
   MaintenanceGuards.requireCalibrationCurrent(jdbc,after);
  }
  if(module.equals("M25")&&type.equals("TRIP")&&action.equals("HANDOVER"))TransportHandoverGuard.require(jdbc,before,after);
  if(module.equals("M25")&&type.equals("TRIP")&&(action.equals("RESUME")||action.equals("CANCEL")))TransportExceptionGuard.require(jdbc,before,after,action);
  if(module.equals("M25")&&type.equals("TRIP"))transport(jdbc,after,action);
  if(module.equals("M29"))configuration(jdbc,after,action);
  if(module.equals("M31")&&type.equals("DOCUMENT"))document(jdbc,before,after,action);
  if(module.equals("M31")&&type.equals("RETENTION_CODE"))retentionCode(jdbc,after,action);
  if(module.equals("M37")&&type.equals("MESSAGE"))notification(jdbc,after,action);
 }
 /** Purchase requisitions: the guard of each step runs before its write. An order needs a qualified supplier. */
 private static void procurement(JdbcTemplate jdbc,OperationWorkflow.Item item,String action){
  switch(action){
   case "SUBMIT" -> ProcurementGuards.onSubmit(jdbc,item);
   case "APPROVE" -> ProcurementGuards.onApprove(jdbc,item);
   case "ORDER" -> {
    UUID supplier=item.fields().get("supplierRef")!=null?ref(item,"supplierRef"):ProcurementGuards.chosenSupplier(jdbc,item);
    Long qualified=jdbc.queryForObject(
     "SELECT count(*) FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? "+
     "AND id=? AND module_id='M21' AND record_type='SUPPLIER' AND status='SUPPLIER_QUALIFIED'",
     Long.class,item.cell(),item.facility(),supplier);
    if(qualified==null||qualified!=1)throw new WorkflowViolation("supplier_not_qualified");
    ProcurementGuards.onOrder(jdbc,item);
    update(jdbc,"INSERT INTO medicuria_operations.procurement_orders "+
     "(cell_id,facility_id,item_id,supplier_ref,purchase_ref,amount_minor,currency) "+
     "VALUES(?,?,?,?,?,?,?)",
     item.cell(),item.facility(),item.id(),supplier.toString(),str(item,"purchaseRef"),
     amount(item,"amountMinor"),str(item,"currency"));
   }
   case "RECEIVE" -> { ProcurementGuards.onReceive(jdbc,item);
    update(jdbc,"UPDATE medicuria_operations.procurement_orders "+
    "SET receipt_ref=?,state='RECEIVED' WHERE item_id=? AND cell_id=? AND facility_id=? AND state='ORDERED'",
    str(item,"receiptRef"),item.id(),item.cell(),item.facility()); }
   case "MATCH" -> { ProcurementGuards.onMatch(jdbc,item);
    update(jdbc,"UPDATE medicuria_operations.procurement_orders "+
    "SET invoice_ref=?,state='MATCHED' WHERE item_id=? AND cell_id=? AND facility_id=? AND state='RECEIVED'",
    str(item,"invoiceRef"),item.id(),item.cell(),item.facility()); }
   case "CLOSE" -> update(jdbc,"UPDATE medicuria_operations.procurement_orders "+
    "SET state='CLOSED' WHERE item_id=? AND cell_id=? AND facility_id=? AND state='MATCHED'",
    item.id(),item.cell(),item.facility());
   default -> {}
  }
 }
 /**
  * Work orders. Work opens only on an asset that is out of use, goes to a technician who is on the current roster, and is verified by somebody
  * else.
  */
 private static void maintenance(JdbcTemplate jdbc,OperationWorkflow.Item item,String action){
  switch(action){
   case "OPEN_WORK" -> {
    UUID asset=ref(item,"assetRef");
    Long count=jdbc.queryForObject(
     "SELECT count(*) FROM medicuria_operations.items WHERE id=? AND cell_id=? AND facility_id=? "+
     "AND module_id='M23' AND record_type='ASSET' AND status='MAINTENANCE'",
     Long.class,asset,item.cell(),item.facility());
    if(count==null||count!=1)throw new WorkflowViolation("asset_not_offline_for_work");
    update(jdbc,"INSERT INTO medicuria_operations.maintenance_orders "+
     "(cell_id,facility_id,item_id,asset_ref,due_at) VALUES(?,?,?,?,?)",
     item.cell(),item.facility(),item.id(),asset,java.sql.Timestamp.from(time(item,"dueAt")));
   }
   case "ASSIGN_WORK" -> {
    MaintenanceGuards.requireAssetOffline(jdbc,item);
    String technician=MaintenanceGuards.requireLiveTechnician(jdbc,item,str(item,"technicianRef")).toString();
    update(jdbc,"UPDATE medicuria_operations.maintenance_orders "+
     "SET technician_ref=?,state='ASSIGNED' WHERE item_id=? AND cell_id=? AND facility_id=? AND state='OPEN'",
     technician,item.id(),item.cell(),item.facility());
   }
   case "COMPLETE_WORK" -> update(jdbc,"UPDATE medicuria_operations.maintenance_orders "+
    "SET inspection_ref=?,state='COMPLETED' WHERE item_id=? AND cell_id=? AND facility_id=? AND state='ASSIGNED'",
    str(item,"inspectionRef"),item.id(),item.cell(),item.facility());
   case "VERIFY_WORK" -> { MaintenanceGuards.requireIndependentVerifier(jdbc,item);
    update(jdbc,"UPDATE medicuria_operations.maintenance_orders "+
    "SET state='VERIFIED',verified_at=clock_timestamp() "+
    "WHERE item_id=? AND cell_id=? AND facility_id=? AND state='COMPLETED'",
    item.id(),item.cell(),item.facility()); }
   default -> {}
  }
 }
 /** Transport trips. A trip needs an available vehicle and a driver whose shift is running now. */
 private static void transport(JdbcTemplate jdbc,OperationWorkflow.Item item,String action){
  switch(action){
   case "ASSIGN" -> {
    UUID vehicle=ref(item,"vehicleRef");
    Long ready=jdbc.queryForObject(
     "SELECT count(*) FROM medicuria_operations.items WHERE id=? AND cell_id=? AND facility_id=? "+
     "AND module_id='M25' AND record_type='VEHICLE' AND status='VEHICLE_AVAILABLE'",
     Long.class,vehicle,item.cell(),item.facility());
    if(ready==null||ready!=1)throw new WorkflowViolation("vehicle_not_qualified");
    UUID driver=ref(item,"driverRef");
    Long onShift=jdbc.queryForObject(
     "SELECT count(*) FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? " +
     "AND actor_id=? AND active AND shift_from<=clock_timestamp() AND " +
     "shift_until>clock_timestamp() AND valid_until>clock_timestamp()",
     Long.class,item.cell(),item.facility(),driver);
    if(onShift==null||onShift!=1)throw new WorkflowViolation("driver_shift_not_authorized");
    TransportVehicleDeparture.free(jdbc,item.cell(),item.facility(),jdbc.queryForObject("SELECT fields->>'plate' FROM medicuria_operations.items WHERE id=?",String.class,vehicle),item.id());
    update(jdbc,"INSERT INTO medicuria_operations.transport_assignments "+
     "(cell_id,facility_id,item_id,vehicle_ref,driver_ref,origin_ref,destination_ref,transfer_kind) VALUES(?,?,?,?,?,?,?,?)",
     item.cell(),item.facility(),item.id(),vehicle.toString(),str(item,"driverRef"),
     str(item,"originRef"),str(item,"destinationRef"),
     TransportHandoverGuard.transferKind(item.fields().get("transferKind") instanceof String k?k:null));
   }
   // The vehicle must be fit to leave, or an emergency says why it leaves anyway; the reason stays with the person who sent it (V1700).
   case "DISPATCH" -> {
    var vehicle=TransportVehicleDeparture.ofTrip(jdbc,item);
    update(jdbc,"UPDATE medicuria_operations.transport_assignments "+
     "SET state='DISPATCHED',vehicle_refusal=?,vehicle_override_reason=?,vehicle_override_by=? WHERE item_id=? AND cell_id=? AND facility_id=? AND active",
     vehicle.refusal(),vehicle.reason(),vehicle.reason()==null?null:item.lastActor(),item.id(),item.cell(),item.facility());
   }
   case "ARRIVE" -> update(jdbc,"UPDATE medicuria_operations.transport_assignments "+
     "SET state='ARRIVED' WHERE item_id=? AND cell_id=? AND facility_id=? AND active",
     item.id(),item.cell(),item.facility());
   // The handover stamps whether the hospital asked for consent and acceptance (V1329); the database checks the same.
   case "HANDOVER" -> update(jdbc,"UPDATE medicuria_operations.transport_assignments "+
     "SET state='HANDED_OVER',handover_check_required=? WHERE item_id=? AND cell_id=? AND facility_id=? AND active",
     TransportHandoverGuard.required(jdbc,item),item.id(),item.cell(),item.facility());
   case "COMPLETE","CANCEL" -> {
    // CANCEL is valid even before ASSIGN; no existing vehicle reservation then.
    jdbc.update("UPDATE medicuria_operations.transport_assignments "+
     "SET state=?,active=false,ended_at=clock_timestamp() "+
     "WHERE item_id=? AND cell_id=? AND facility_id=? AND active",
     action.equals("COMPLETE")?"COMPLETED":"CANCELLED",
     item.id(),item.cell(),item.facility());
   }
   case "RESUME" -> update(jdbc,"UPDATE medicuria_operations.transport_assignments "+
    "SET state='DISPATCHED' WHERE item_id=? AND cell_id=? AND facility_id=? AND active AND state='ESCALATED'",
    item.id(),item.cell(),item.facility());
   case "ESCALATE" -> update(jdbc,"UPDATE medicuria_operations.transport_assignments "+
    "SET state='ESCALATED' WHERE item_id=? AND cell_id=? AND facility_id=? AND active",
    item.id(),item.cell(),item.facility());
   default -> {}
  }
 }
 /**
  * Publishes, rolls back or withdraws a facility configuration. One version per key is in force, and a new one may not start before the latest
  * one.
  */
 private static void configuration(JdbcTemplate jdbc,OperationWorkflow.Item item,String action){
  if(Set.of("PUBLISH","PUBLISH_SERVICE","ROLLBACK").contains(action)){
   String key=item.recordType().equals("SERVICE")?str(item,"serviceCode"):
    item.fields().containsKey("serviceCode")?str(item,"serviceCode"):str(item,"locationRef");
   String version=item.recordType().equals("SERVICE")?
    String.valueOf(item.version()):str(item,"schemaVersion");
   String impact=str(item,"changeImpact");
   if(impact.length()>1000)throw new WorkflowViolation("change_impact_too_long");
   Instant effective=Instant.now();
   if(item.fields().containsKey("effectiveAt")&&!action.equals("ROLLBACK")){
    try{effective=Instant.parse(str(item,"effectiveAt"));}
    catch(RuntimeException e){throw new WorkflowViolation("invalid_effective_at");}
   }
   M29Supersession.lockKey(jdbc,item.cell(),item.facility(),key);
   UUID publicationId=UUID.randomUUID();
   M29Supersession.supersedeHolder(jdbc,item.cell(),item.facility(),key,item.id(),
    item.fields().get("supersedesRef"),publicationId,item.lastActor(),action.equals("ROLLBACK"));
   UUID rollbackOf=null;
   if(action.equals("ROLLBACK")){
    var prior=jdbc.queryForList("SELECT publication_id FROM medicuria_operations.facility_publications "+
     "WHERE cell_id=? AND facility_id=? AND item_id=? AND config_key=? AND superseded_at IS NOT NULL "+
     "ORDER BY item_version DESC LIMIT 1",item.cell(),item.facility(),item.id(),key);
    if(prior.isEmpty())throw new WorkflowViolation("rollback_target_not_found");
    rollbackOf=(UUID)prior.getFirst().get("publication_id");
   }else{
    java.sql.Timestamp latest=jdbc.queryForObject(
     "SELECT max(effective_at) FROM medicuria_operations.facility_publications "+
     "WHERE cell_id=? AND facility_id=? AND config_key=?",
     java.sql.Timestamp.class,item.cell(),item.facility(),key);
    if(latest!=null&&effective.isBefore(latest.toInstant()))
     throw new WorkflowViolation("effective_date_precedes_prior_publication");
   }
   update(jdbc,"INSERT INTO medicuria_operations.facility_publications "+
    "(publication_id,cell_id,facility_id,item_id,config_key,schema_version,item_version,content_digest,"+
    "published_by,effective_at,change_impact,rollback_of,publication_kind) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    publicationId,item.cell(),item.facility(),item.id(),key,version,
    item.version(),contentDigest(item),item.lastActor(),java.sql.Timestamp.from(effective),impact,
    rollbackOf,action.equals("ROLLBACK")?"ROLLBACK":"PUBLISH");
  }
  if(Set.of("SUPERSEDE","DEPRECATE_SERVICE").contains(action)){
   update(jdbc,"UPDATE medicuria_operations.facility_publications "+
    "SET superseded_at=clock_timestamp() "+
    "WHERE item_id=? AND cell_id=? AND facility_id=? AND superseded_at IS NULL",
    item.id(),item.cell(),item.facility());
  }
 }
 private static String contentDigest(OperationWorkflow.Item item){
  try{
   byte[] value=java.security.MessageDigest.getInstance("SHA-256").digest(
    new TreeMap<>(item.fields()).toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
   return HexFormat.of().formatHex(value);
  }catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable");}
 }
 /** Records one print of the latest signed version, with the next print number of that document. */
 private static void printEvent(JdbcTemplate jdbc,OperationWorkflow.Item item){
  var latest=jdbc.queryForList("SELECT document_version,content_digest,language,render_version,field_schema_digest FROM "+
   "medicuria_operations.document_versions WHERE cell_id=? AND facility_id=? AND item_id=? "+
   "AND disposition IN('SIGNED','RESIGNED') ORDER BY document_version DESC LIMIT 1",
   item.cell(),item.facility(),item.id());
  if(latest.isEmpty()||latest.get(0).get("language")==null||latest.get(0).get("render_version")==null)
   throw new WorkflowViolation("document_not_printable");
  Long sequence=jdbc.queryForObject("SELECT coalesce(max(print_sequence),0)+1 FROM "+
   "medicuria_operations.document_print_events WHERE cell_id=? AND facility_id=? AND item_id=?",
   Long.class,item.cell(),item.facility(),item.id());
  update(jdbc,"INSERT INTO medicuria_operations.document_print_events "+
   "(print_id,cell_id,facility_id,item_id,document_version,content_digest,language,purpose,"+
   "print_sequence,actor_id,render_version,field_schema_digest) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
   UUID.randomUUID(),item.cell(),item.facility(),item.id(),latest.get(0).get("document_version"),
   latest.get(0).get("content_digest"),latest.get(0).get("language"),str(item,"printPurpose"),
   sequence,item.lastActor(),latest.get(0).get("render_version"),latest.get(0).get("field_schema_digest"));
 }
 /** Projects a frozen, independently approved RETENTION_CODE item into the catalogue (PUBLISH) or retires it. */
 private static void retentionCode(JdbcTemplate jdbc,OperationWorkflow.Item item,String action){
  if(action.equals("PUBLISH")){
   Object months=item.fields().get("retentionPeriodMonths");
   if(!(months instanceof Number n))throw new WorkflowViolation("invalid_retention_period");
   update(jdbc,"INSERT INTO medicuria_operations.document_retention_catalogue "+
    "(cell_id,facility_id,retention_code,item_id,retention_period_months,review_basis_ref,created_by,activated_by) "+
    "VALUES(?,?,?,?,?,?,?,?)",item.cell(),item.facility(),str(item,"retentionCode"),item.id(),
    n.intValue(),str(item,"reviewBasisRef"),item.createdBy(),item.lastActor());
  }else if(action.equals("RETIRE")){
   update(jdbc,"UPDATE medicuria_operations.document_retention_catalogue SET status='RETIRED',"+
    "retired_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND item_id=? AND status='ACTIVE'",
    item.cell(),item.facility(),item.id());
  }
 }
 /**
  * Writes the version row of a signed or amended document. A first signature needs a published template, any signature an active retention
  * code, and an amendment content that differs.
  */
 private static void document(JdbcTemplate jdbc,OperationWorkflow.Item before,
                              OperationWorkflow.Item item,String action){
  if(action.equals("PRINT")){printEvent(jdbc,item);return;}
  if(!Set.of("SIGN","AMEND","RESIGN").contains(action))return;
  if(action.equals("AMEND")&&java.util.Objects.equals(before.fields().get("contentDigest"),
    item.fields().get("contentDigest")))
   throw new WorkflowViolation("amendment_must_change_content");
  if(action.equals("SIGN")){
   UUID template=ref(item,"templateRef");
   Long approved=jdbc.queryForObject(
    "SELECT count(*) FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? " +
    "AND id=? AND module_id='M31' AND record_type='TEMPLATE' AND status='PUBLISHED'",
    Long.class,item.cell(),item.facility(),template);
   if(approved==null||approved!=1)throw new WorkflowViolation("document_template_not_published");
  }
  String templateVersion=null,templateDigest=null,renderVersion,fieldSchema;UUID templateId=null;
  if(!action.equals("AMEND")){
   String code=str(item,"retentionCode");
   Long active=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.document_retention_catalogue "+
    "WHERE cell_id=? AND facility_id=? AND retention_code=? AND status='ACTIVE'",
    Long.class,item.cell(),item.facility(),code);
   if(active==null||active!=1)throw new WorkflowViolation("retention_code_not_active");
   templateId=ref(item,"templateRef");
   var t=jdbc.queryForList("SELECT fields->>'schemaVersion' v,fields->>'contentDigest' d,"+
    "fields->>'renderVersion' r,fields->>'fieldSchemaDigest' f FROM "+
    "medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=?",
    item.cell(),item.facility(),templateId);
   if(t.isEmpty())throw new WorkflowViolation("document_template_not_published");
   templateVersion=(String)t.get(0).get("v");templateDigest=(String)t.get(0).get("d");
   renderVersion=(String)t.get(0).get("r");fieldSchema=(String)t.get(0).get("f");
  }else{
   var p=jdbc.queryForList("SELECT render_version r,field_schema_digest f FROM "+
    "medicuria_operations.document_versions WHERE cell_id=? AND facility_id=? AND item_id=? "+
    "ORDER BY document_version DESC LIMIT 1",item.cell(),item.facility(),item.id());
   if(p.isEmpty())throw new WorkflowViolation("document_lineage_missing");
   renderVersion=(String)p.get(0).get("r");fieldSchema=(String)p.get(0).get("f");
  }
  if(renderVersion==null||fieldSchema==null)throw new WorkflowViolation("render_binding_missing");
  String disposition=action.equals("SIGN")?"SIGNED":action.equals("AMEND")?"AMENDMENT":"RESIGNED";
  String digest=str(item,"contentDigest");
  String signature=action.equals("AMEND")?null:str(item,"signatureRef");
  String previous=action.equals("AMEND")?str(item,"previousRef"):null;
  update(jdbc,"INSERT INTO medicuria_operations.document_versions "+
   "(version_id,cell_id,facility_id,item_id,document_version,disposition,content_digest," +
   "storage_ref,signature_ref,previous_ref,actor_id,template_ref,template_schema_version,"+
   "template_content_digest,language,retention_code,render_version,field_schema_digest) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   UUID.randomUUID(),item.cell(),item.facility(),item.id(),item.version(),disposition,
   digest,str(item,"storageRef"),signature,previous,item.lastActor(),templateId,templateVersion,
   templateDigest,str(item,"language"),str(item,"retentionCode"),renderVersion,fieldSchema);
 }
 /** Moves the delivery job of a message with the message itself. Only the person it was sent to may acknowledge it. */
 private static void notification(JdbcTemplate jdbc,OperationWorkflow.Item item,String action){
  String state=switch(action){
   case "DELIVER" -> "DELIVERED";case "ACKNOWLEDGE"->"ACKNOWLEDGED";
   case "FAIL"->"FAILED";case "RETRY"->"RETRYING";
   case "ESCALATE"->"ESCALATED";default->null;
  };
  if(state==null)return;
  if(action.equals("ACKNOWLEDGE")&&!item.lastActor().equals(ref(item,"recipientRef")))
   throw new WorkflowViolation("notification_recipient_mismatch");
  String delivery=action.equals("DELIVER")?str(item,"deliveryRef"):null;
  UUID acknowledged=action.equals("ACKNOWLEDGE")?item.lastActor():null;
  update(jdbc,"UPDATE medicuria_operations.notification_jobs "+
   "SET state=?,delivery_ref=coalesce(?,delivery_ref),"+
   "acknowledged_by=coalesce(?,acknowledged_by),"+
   "delivery_attempts=delivery_attempts+?,updated_at=clock_timestamp() "+
   "WHERE item_id=? AND cell_id=? AND facility_id=?",
   state,delivery,acknowledged,action.equals("RETRY")?1:0,
   item.id(),item.cell(),item.facility());
 }
}
