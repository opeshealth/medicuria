package org.medicuria.operations.billing;

import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.medicuria.operations.api.DecisionJobs;
import org.medicuria.operations.api.DirectorDays;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M19 admission. Same authority model as the other operations modules (JWT already signature/issuer/audience validated by
 * the SecurityFilterChain, then the CURRENT revocable, shift-bounded workforce grant must match the token revision and a
 * token may carry only a SUBSET of the current permissions), restricted to m19:* grants. M19 invents no identity provider.
 */
@Component
public final class BillingAdmission {
 private static final Pattern GRANT=Pattern.compile("m19:[a-z_]{1,40}");
 private final JdbcTemplate jdbc;
 private final TransactionTemplate tx;
 private final java.util.function.BiFunction<UUID,UUID,Optional<java.time.ZoneId>> zones;
 public BillingAdmission(JdbcTemplate jdbc,PlatformTransactionManager manager){this(jdbc,manager,"");}
 @org.springframework.beans.factory.annotation.Autowired
 public BillingAdmission(JdbcTemplate jdbc,PlatformTransactionManager manager,
   @org.springframework.beans.factory.annotation.Value("${medicuria.ops.facility-zone:}") String facilityZone){
  this.jdbc=jdbc;this.tx=new TransactionTemplate(manager);this.zones=org.medicuria.operations.api.FacilityClock.zones(facilityZone);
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
   Set<String> distinct=org.medicuria.operations.ModuleGrants.owned(jwt.getClaimAsStringList("medicuria_permissions"),GRANT);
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
  // Read before the transaction: it may ask the scheduling service over the network.
  java.time.LocalDate today=!DirectorDays.asks(candidate)?null
   :java.time.LocalDate.now(zones.apply(candidate.cell(),candidate.facility()).orElse(java.time.ZoneOffset.UTC));
  return Objects.requireNonNull(tx.execute(status->{
   if(!"medicuria_operations_runtime".equals(jdbc.queryForObject("SELECT current_user",String.class)))throw new WorkflowViolation("database_role_denied");
   jdbc.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,candidate.cell().toString());
   jdbc.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,candidate.facility().toString());
   List<Object[]> rows=jdbc.query("SELECT grant_revision,permissions,active,shift_from,shift_until,valid_until FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? AND actor_id=?",
    (rs,i)->new Object[]{rs.getLong(1),rs.getArray(2)==null?new String[0]:rs.getArray(2).getArray(),rs.getBoolean(3),rs.getTimestamp(4).toInstant(),rs.getTimestamp(5).toInstant(),rs.getTimestamp(6).toInstant()},
    candidate.cell(),candidate.facility(),candidate.actor());
   if(rows.size()!=1)throw new WorkflowViolation("workforce_grant_not_current");
   Object[] g=rows.getFirst();
   Set<String> current=Set.of((String[])g[1]);
   if(!(Boolean)g[2]||(Long)g[0]!=revision.longValue()||!current.containsAll(candidate.permissions()))throw new WorkflowViolation("workforce_grant_not_current");
   Instant now=Instant.now();
   if(now.isBefore((Instant)g[3])||!now.isBefore((Instant)g[4])||!now.isBefore((Instant)g[5]))throw new WorkflowViolation("workforce_shift_inactive");
   // The decisions about money then follow the jobs the hospital picked (M19 money_back_decision_jobs and the three beside it).
   return DecisionJobs.apply(today==null?candidate:DirectorDays.today(today,candidate,current,jdbc),"M19",jdbc);
  }));
 }
}
