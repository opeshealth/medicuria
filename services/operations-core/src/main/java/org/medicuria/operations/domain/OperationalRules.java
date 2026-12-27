package org.medicuria.operations.domain;

import java.util.*;

/**
 * What a step needs before it is stored: the business fields each action requires and the format rules of its module. Pure, no database.
 * {@link OperationWorkflow} calls it for every new record and every step; the steps themselves are listed in {@link ModuleCatalog}.
 */
public final class OperationalRules {
 private OperationalRules(){}
 /** Refuses the step when a field it needs is missing or badly formed. {@code values} are the record's fields with the changes of this step. */
 public static void requireFields(String module,String type,String action,Map<String,Object> values){
  String key=module+":"+type+":"+action;
  String[] required=switch(key){
   // The supplier is chosen at the quotation stage (owner decision 2026-12-19): a requisition is submitted without one; ORDER takes it
   // from the transition fields or from the recorded quotation choice (ProcurementGuards.chosenSupplier).
   case "M21:REQUISITION:SUBMIT" -> new String[]{"currency","amountMinor","costCentre"};
   case "M21:REQUISITION:ORDER" -> new String[]{"purchaseRef"};
   case "M21:REQUISITION:RECEIVE" -> new String[]{"receiptRef"};
   case "M21:REQUISITION:MATCH" -> new String[]{"invoiceRef"};
   case "M21:SUPPLIER:QUALIFY","M21:SUPPLIER:REQUALIFY" ->
      new String[]{"registrationRef","taxRef","qualificationRef"};
   case "M22:STOCK_ITEM:RELEASE" -> new String[]{"sku","lot","bin","unit","quantity","receiptRef"};
   case "M22:STOCK_ITEM:RESERVE","M22:STOCK_ITEM:ISSUE" ->
      new String[]{"sku","lot","bin","quantity"};
   case "M22:STOCK_REQUEST:APPROVE_REQUEST" -> new String[]{"sku","quantity","requestedByRef"};
   case "M22:STOCK_REQUEST:FULFIL_REQUEST" -> new String[]{"issueRef"};
   case "M23:ASSET:COMMISSION" -> new String[]{"serial","locationRef","inspectionRef"};
   case "M23:ASSET:RETURN_TO_SERVICE" -> new String[]{"workOrderRef","inspectionRef"};
   case "M23:ASSET:RETIRE" -> new String[]{"disposalRef","disposalMethod"};
   case "M23:FACILITY_REQUEST:TRIAGE_REQUEST" -> new String[]{"requestCategory","locationRef"};
   case "M23:FACILITY_REQUEST:ASSIGN_REQUEST" -> new String[]{"technicianRef"};
   case "M23:FACILITY_REQUEST:RESOLVE_REQUEST" -> new String[]{"description"};
   case "M23:WORK_ORDER:OPEN_WORK" -> new String[]{"assetRef","dueAt"};
   case "M23:WORK_ORDER:ASSIGN_WORK" -> new String[]{"technicianRef"};
   case "M23:WORK_ORDER:COMPLETE_WORK" -> new String[]{"inspectionRef"};
   case "M23:WORK_ORDER:VERIFY_WORK" -> new String[]{"workOrderRef"};
   case "M23:WORK_ORDER:HOLD_FOR_PARTS","M23:WORK_ORDER:ESCALATE_WORK","M23:ASSET:REJECT_COMMISSIONING" -> new String[]{"stepReason"};
   case "M23:WORK_ORDER:RESUME_WORK" -> new String[]{"technicianRef"};
   case "M25:TRIP:ASSIGN","M25:TRIP:DISPATCH" ->
      new String[]{"vehicleRef","driverRef","originRef","destinationRef"};
   case "M25:TRIP:HANDOVER" -> new String[]{"handoverRef"};
   case "M25:VEHICLE:QUALIFY_VEHICLE","M25:VEHICLE:RESTORE_VEHICLE" ->
      new String[]{"plate","inspectionRef","vehicleType"};
   case "M29:CONFIGURATION:REVIEW","M29:CONFIGURATION:PUBLISH" ->
      new String[]{"schemaVersion","changeImpact"};
   case "M29:SERVICE:REVIEW_SERVICE","M29:SERVICE:PUBLISH_SERVICE" ->
      new String[]{"serviceCode","changeImpact"};
   case "M31:TEMPLATE:APPROVE","M31:TEMPLATE:PUBLISH" ->
      new String[]{"schemaVersion","contentDigest","storageRef","renderVersion","fieldSchemaDigest"};
   case "M31:RETENTION_CODE:APPROVE","M31:RETENTION_CODE:PUBLISH" ->
      new String[]{"retentionCode","retentionPeriodMonths","reviewBasisRef"};
   case "M31:DOCUMENT:SIGN","M31:DOCUMENT:RESIGN" ->
      new String[]{"templateRef","contentDigest","signatureRef","storageRef","retentionCode","language"};
   case "M31:DOCUMENT:AMEND" -> new String[]{"amendmentReason","previousRef","contentDigest","storageRef"};
   case "M31:DOCUMENT:PRINT" -> new String[]{"printPurpose","language"};
   case "M37:MESSAGE:DELIVER" -> new String[]{"recipientRef","templateRef","channel","deliveryRef"};
   case "M37:MESSAGE:ACKNOWLEDGE" -> new String[]{"recipientRef"};
   case "M37:ROUTE:REVIEW_ROUTE","M37:ROUTE:ACTIVATE_ROUTE" ->
      new String[]{"routingRef","retryPolicy","channel"};
   default -> new String[0];
  };
  for(String field:required){
   Object value=values.get(field);
   if(value==null||(value instanceof String s && s.isBlank()))
    throw new WorkflowViolation("required_business_field_missing");
  }
  if(module.equals("M31")&&values.get("language") instanceof String lang&&!lang.matches("en|fr"))
   throw new WorkflowViolation("unsupported_document_language");
  if(module.equals("M31")&&Set.of("SIGN","RESIGN","AMEND","APPROVE","PUBLISH").contains(action)){
   Object digest=values.get("contentDigest");
   if(!(digest instanceof String s)&&digest!=null)
    throw new WorkflowViolation("invalid_document_digest");
   if(digest instanceof String s&&!s.matches("[a-f0-9]{64}"))
    throw new WorkflowViolation("invalid_document_digest");
  }
  if(module.equals("M31"))validateM31Definition(values);
  if(module.equals("M23")&&type.equals("ASSET"))MaintenanceRules.validateAssetMetadata(values);
  if(module.equals("M23"))MaintenanceRules.validateFacilityAndDisposal(values);
  if(module.equals("M22")){
   Object qty=values.get("quantity");
   if(qty instanceof Number n && (n.longValue()<1||n.longValue()>1_000_000))
    throw new WorkflowViolation("invalid_stock_quantity");
  }
 }
 /** Formats of a template version, a field digest and a retention rule. */
 private static void validateM31Definition(Map<String,Object> values){
  if(values.get("renderVersion") instanceof String r&&!r.matches("[A-Za-z0-9_.:-]{1,64}"))
   throw new WorkflowViolation("invalid_render_version");
  if(values.get("fieldSchemaDigest") instanceof String d&&!d.matches("[a-f0-9]{64}"))
   throw new WorkflowViolation("invalid_field_schema_digest");
  if(values.get("retentionCode") instanceof String c&&!c.matches("[A-Za-z0-9_.:/-]{1,160}"))
   throw new WorkflowViolation("invalid_retention_code");
  Object months=values.get("retentionPeriodMonths");
  if(months!=null&&!(months instanceof Integer n&&n>=1&&n<=100000))
   throw new WorkflowViolation("invalid_retention_period");
 }
 /** The reason of a purchase decision is written by the person who decides, with the decision: the person who asks cannot fill it in. */
 static void noteOnlyWithDecision(String module,String action,Map<String,Object> sent){
  // Why an unfit vehicle leaves in an emergency is written by the person who sends it, with the departure: never beforehand by somebody else.
  if(module.equals("M25")&&sent.containsKey("vehicleOverrideReason")&&(!action.equals("DISPATCH")
    ||!(sent.get("vehicleOverrideReason") instanceof String why)||why.strip().length()<3||why.length()>500))
   throw new WorkflowViolation("invalid_vehicle_reason");
  if(!module.equals("M21")||!sent.containsKey("decisionNote"))return;
  if(!Set.of("APPROVE","REJECT").contains(action)||!(sent.get("decisionNote") instanceof String s)||s.isBlank()||s.length()>500)
   throw new WorkflowViolation("invalid_decision_note");
 }
 /** The rules of a new record. A document can never arrive already signed: the signature is a step with its own proof. */
 public static void validateNew(String module,String type,Map<String,Object>fields){
  if(!(fields.get("title") instanceof String title)||title.isBlank())
   throw new WorkflowViolation("title_required");
  if(module.equals("M22")&&type.equals("STOCK_ITEM"))StockClassGuard.check(fields,true);
  if(module.equals("M23")&&type.equals("ASSET"))MaintenanceRules.validateAssetMetadata(fields);
  if(module.equals("M23"))MaintenanceRules.validateFacilityAndDisposal(fields);
  if(module.equals("M31")&&type.equals("DOCUMENT")&&fields.containsKey("signatureRef"))
   throw new WorkflowViolation("signature_cannot_be_client_declared");
 }
}
