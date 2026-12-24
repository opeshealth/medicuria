package org.medicuria.operations.archive;

import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Admission to the former system records. Same authority model as the other operations paths: the token is already validated by the
 * SecurityFilterChain, then the CURRENT, revocable, shift-bounded workforce grant must match its revision, and the token may carry only a
 * subset of the current permissions. Only the existing read rights that open a group of the archive are kept (ArchiveService.GROUPS), so the
 * actor returned here can do nothing else. The shared api.WorkforceGrantAdmission leaves the billing rights out, so finance could not come in by it.
 */
@Component
public final class ArchiveAdmission {
 private static final Pattern GRANT=Pattern.compile("m21:read|m22:receive|m19:read|gov:read|m29:settings_manage");
 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 public ArchiveAdmission(JdbcTemplate jdbc,PlatformTransactionManager manager){this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);}

 /** One token carries the rights of several areas; only the ones that open the archive are kept, and none of them is a refusal. */
 static Set<String> owned(List<String> grants){
  if(grants==null||grants.isEmpty()||grants.size()>512||new HashSet<>(grants).size()!=grants.size())throw new WorkflowViolation("grant_denied");
  Set<String> kept=new HashSet<>();
  for(String g:grants)if(g!=null&&GRANT.matcher(g).matches())kept.add(g);
  if(kept.isEmpty())throw new WorkflowViolation("grant_denied");
  return kept;
 }
 /**
  * What the token claims: person, cell, facility and the rights this path owns. A token without an expiry, expired, or valid for more than
  * 15 minutes is refused. Not yet an admission: {@link #requireAuthoritativeGrant} compares it with the current grant.
  */
 static OperationWorkflow.Actor candidate(Jwt jwt){
  if(jwt==null)throw new WorkflowViolation("identity_denied");
  try{
   UUID actor=UUID.fromString(jwt.getSubject());
   UUID cell=UUID.fromString(jwt.getClaimAsString("medicuria_cell"));
   UUID facility=UUID.fromString(jwt.getClaimAsString("medicuria_facility"));
   Set<String> distinct=owned(jwt.getClaimAsStringList("medicuria_permissions"));
   Number expires=jwt.getClaim("medicuria_grant_expires");
   long now=Instant.now().getEpochSecond();
   if(expires==null||expires.longValue()<=now||expires.longValue()>now+900)throw new WorkflowViolation("grant_expired");
   return new OperationWorkflow.Actor(actor,cell,facility,distinct);
  }catch(IllegalArgumentException|NullPointerException e){throw new WorkflowViolation("identity_denied");}
 }

 /**
  * Admits the caller or refuses. The stored grant must be active, inside its shift and validity, of the same revision as the token, and must
  * still hold every right the token carries: a right taken away stops working at once, not when the token ends.
  */
 public OperationWorkflow.Actor requireAuthoritativeGrant(Jwt jwt){
  OperationWorkflow.Actor candidate=candidate(jwt);
  Number revision=jwt.getClaim("medicuria_grant_revision");
  if(revision==null||revision.longValue()<1)throw new WorkflowViolation("workforce_revision_required");
  return Objects.requireNonNull(tx.execute(status->{
   if(!"medicuria_operations_runtime".equals(jdbc.queryForObject("SELECT current_user",String.class)))throw new WorkflowViolation("database_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,candidate.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,candidate.facility().toString());
   List<Object[]> rows=jdbc.query("SELECT grant_revision,permissions,active,shift_from,shift_until,valid_until FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? AND actor_id=?",
    (rs,i)->new Object[]{rs.getLong(1),rs.getArray(2)==null?new String[0]:rs.getArray(2).getArray(),rs.getBoolean(3),rs.getTimestamp(4).toInstant(),rs.getTimestamp(5).toInstant(),rs.getTimestamp(6).toInstant()},
    candidate.cell(),candidate.facility(),candidate.actor());
   if(rows.size()!=1)throw new WorkflowViolation("workforce_grant_not_current");
   Object[] g=rows.getFirst();
   Set<String> current=new HashSet<>(Arrays.asList((String[])g[1]));
   if(!(Boolean)g[2]||(Long)g[0]!=revision.longValue()||!current.containsAll(candidate.permissions()))throw new WorkflowViolation("workforce_grant_not_current");
   Instant now=Instant.now();
   if(now.isBefore((Instant)g[3])||!now.isBefore((Instant)g[4])||!now.isBefore((Instant)g[5]))throw new WorkflowViolation("workforce_shift_inactive");
   return candidate;
  }));
 }
}
