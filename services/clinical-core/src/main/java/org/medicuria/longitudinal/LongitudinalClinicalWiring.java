package org.medicuria.longitudinal;

import java.time.Clock;
import java.util.Objects;
import javax.sql.DataSource;
import org.medicuria.http.BearerAdmission;
import org.medicuria.observation.ObservationAdmissionGuard;
import org.medicuria.observation.ObservationPorts.AlertSink;
import org.medicuria.observation.ObservationPorts.QuarantineSink;

/**
 * Puts the parts of the visit service together for a server that is set up elsewhere. The running service builds them in its own start-up classes; only
 * a test uses this one.
 */
public final class LongitudinalClinicalWiring {
 private LongitudinalClinicalWiring(){}
 public static LongitudinalHttpHandler jdbcHandler(DataSource dataSource,
         LongitudinalEnvelopeCrypto.KeyResolver keys,BearerAdmission admission,
         LongitudinalHttpHandler.ClinicalEvidenceSource evidence,Clock clock){
  return jdbcHandler(dataSource,keys,admission,evidence,clock,NoteSigningPolicy.denyAll());
 }
 /** As above with the hospital-configured signing-authority policy (V046 registry codes); the shorter form denies every signature. */
 public static LongitudinalHttpHandler jdbcHandler(DataSource dataSource,
         LongitudinalEnvelopeCrypto.KeyResolver keys,BearerAdmission admission,
         LongitudinalHttpHandler.ClinicalEvidenceSource evidence,Clock clock,NoteSigningPolicy signing){
  return jdbcHandler(dataSource,keys,admission,evidence,clock,signing,null);
 }
 /** As above, with the facility workflow-rule reader (V513): when it is supplied and the note second-review rule is off, a new
  *  draft by an author holding "note.single_sign" is stamped exempt; without it every note keeps the two-person route. */
 public static LongitudinalHttpHandler jdbcHandler(DataSource dataSource,
         LongitudinalEnvelopeCrypto.KeyResolver keys,BearerAdmission admission,
         LongitudinalHttpHandler.ClinicalEvidenceSource evidence,Clock clock,NoteSigningPolicy signing,
         org.medicuria.workflowrules.WorkflowRules.Reader workflowRules){
  Objects.requireNonNull(signing);
  Objects.requireNonNull(admission);Objects.requireNonNull(evidence);Objects.requireNonNull(clock);
  // No OIDC, data source, clinical consent provider, KMS or server is created implicitly.
  var gateway=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(dataSource,keys),signing);
  // The deployed service supplies the rule reader; it also keeps the record of who read a chart.
  if(workflowRules!=null)gateway.workflowRules(workflowRules).readAudit(org.medicuria.persistence.RecordReadAudit::writeForChart);
  return new LongitudinalHttpHandler(admission,evidence,gateway,clock);
 }
 /**
  * Same wiring with the M06 observation governance collaborators supplied by the deployer: the admission guard (terminology / reviewed-policy / device
  * sources), the quarantine sink (ObservationGovernanceJdbc) and the alert sink (ObservationAlertJdbc::record). The unconfigured overload above keeps the guard
  * open; nothing here creates a policy, a threshold or an adapter.
  */
 public static LongitudinalHttpHandler jdbcHandler(DataSource dataSource,
         LongitudinalEnvelopeCrypto.KeyResolver keys,BearerAdmission admission,
         LongitudinalHttpHandler.ClinicalEvidenceSource evidence,Clock clock,
         ObservationAdmissionGuard guard,QuarantineSink quarantine,AlertSink alerts){
  Objects.requireNonNull(admission);Objects.requireNonNull(evidence);Objects.requireNonNull(clock);
  Objects.requireNonNull(guard);Objects.requireNonNull(quarantine);Objects.requireNonNull(alerts);
  return new LongitudinalHttpHandler(admission,evidence,
    new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(dataSource,keys),guard,quarantine,alerts),clock);
 }
}
