package org.medicuria.operations;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M31 retention read models. REVIEW ONLY: reports signed documents whose retention period, as configured in the
 * facility's maker-checker retention-code catalogue, has elapsed. It never deletes, archives or disposes anything,
 * and no jurisdictional period is built in (periods exist only as approved catalogue data).
 */
@Service
public final class DocumentRetentionService {
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 public DocumentRetentionService(OperationsStore store,JdbcTemplate jdbc){
  this.store=Objects.requireNonNull(store);this.jdbc=Objects.requireNonNull(jdbc);
 }
 /** Signed documents whose retention review date has come, soonest first. Needs m31:read. A list for people to review; nothing is removed. */
 public List<Map<String,Object>> reviewDue(OperationWorkflow.Actor actor,int limit){
  actor.require("m31:read");
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  return store.scoped(actor,()->jdbc.queryForList(
   "SELECT item_id::text AS \"itemId\",document_version AS \"documentVersion\",retention_code AS \"retentionCode\","+
   "retention_period_months AS \"retentionPeriodMonths\",review_basis_ref AS \"reviewBasisRef\","+
   "code_status AS \"codeStatus\",signed_at AS \"signedAt\",review_due_at AS \"reviewDueAt\" "+
   "FROM medicuria_operations.document_retention_review_due WHERE cell_id=? AND facility_id=? "+
   "ORDER BY review_due_at,item_id LIMIT ?",actor.cell(),actor.facility(),limit));
 }
 /** The facility's retention codes and their periods. Needs m31:read, or the right to propose (m31:create) or approve (m31:approve) them. No document is in it. */
 public List<Map<String,Object>> catalogue(OperationWorkflow.Actor actor,int limit){
  if(!actor.permissions().contains("m31:create")&&!actor.permissions().contains("m31:approve")&&!actor.permissions().contains(NativeSigningService.SETTINGS_APPROVE))actor.require("m31:read");
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  return store.scoped(actor,()->jdbc.queryForList(
   "SELECT retention_code AS \"retentionCode\",retention_period_months AS \"retentionPeriodMonths\","+
   "review_basis_ref AS \"reviewBasisRef\",status,activated_at AS \"activatedAt\",retired_at AS \"retiredAt\" "+
   "FROM medicuria_operations.document_retention_catalogue WHERE cell_id=? AND facility_id=? "+
   "ORDER BY retention_code LIMIT ?",actor.cell(),actor.facility(),limit));
 }
}
