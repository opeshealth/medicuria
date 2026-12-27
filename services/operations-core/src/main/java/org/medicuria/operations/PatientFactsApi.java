package org.medicuria.operations;

import java.util.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.api.PatientFactListener;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Receives what the patient registry says about a record: a death, its correction, a merge and its reversal (V1810). The caller is the registry's relay,
 * admitted like any workforce caller with m37:patient_facts. Contract: contracts/openapi/medicuria-operations-patient-facts-v1.yaml.
 */
@RestController
public final class PatientFactsApi {
 private final WorkforceAdmission admission;private final Facts facts;
 public PatientFactsApi(WorkforceAdmission admission,Facts facts){this.admission=admission;this.facts=facts;}
 public record Fact(UUID patientRef,String kind,UUID keptRef,Long revision,UUID sourceEventId){}
 @PostMapping("/api/v1/operations/patient-facts")
 public ResponseEntity<Map<String,Object>> receive(@RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Fact fact,@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(facts.receive(admission.requireAuthoritativeGrant(jwt),key,fact));
 }

 @Service
 public static class Facts {
  static final String RIGHT="m37:patient_facts";
  private static final Set<String> DEATHS=Set.of("DECEASED","DEATH_CORRECTED"),MERGES=Set.of("MERGED","UNMERGED");
  private final OperationsStore store;private final JdbcTemplate jdbc;private final List<PatientFactListener> listeners;
  public Facts(OperationsStore store,JdbcTemplate jdbc,List<PatientFactListener> listeners){this.store=store;this.jdbc=jdbc;this.listeners=List.copyOf(listeners);}
  public Map<String,Object> receive(Actor a,String key,Fact f){
   a.require(RIGHT);
   if(f==null||f.patientRef()==null||f.kind()==null||f.sourceEventId()==null||f.revision()==null||f.revision()<1||!f.sourceEventId().toString().equalsIgnoreCase(key)
    ||!(DEATHS.contains(f.kind())&&f.keptRef()==null||MERGES.contains(f.kind())&&f.keptRef()!=null&&!f.keptRef().equals(f.patientRef())))throw new WorkflowViolation("invalid_request");
   return store.scoped(a,()->{
    // One at a time in a hospital: a death and a merge that arrive together must see each other, or nobody is told about the other record.
    jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended('patient-facts|'||?::text||'|'||?::text,0))::text",a.cell(),a.facility());
    boolean merged="MERGED".equals(f.kind()),keptDead=merged&&dead(a,f.keptRef()),closedDead=merged&&dead(a,f.patientRef());
    int added=jdbc.update("INSERT INTO medicuria_operations.patient_facts(event_id,cell_id,facility_id,patient_ref,kind,kept_ref,revision,received_by) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT (event_id) DO NOTHING",
     f.sourceEventId(),a.cell(),a.facility(),f.patientRef(),f.kind(),f.keptRef(),f.revision(),a.actor());
    if(added==0){
     Long same=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.patient_facts WHERE event_id=? AND cell_id=? AND facility_id=? AND patient_ref=? AND kind=? AND kept_ref IS NOT DISTINCT FROM ?::uuid AND revision=?",Long.class,
      f.sourceEventId(),a.cell(),a.facility(),f.patientRef(),f.kind(),f.keptRef(),f.revision());
     if(same==null||same!=1)throw new WorkflowViolation("idempotency_collision");
     return Map.<String,Object>of("status","DUPLICATE");
    }
    // A late DECEASED behind its own correction tells nobody.
    // A merge of a dead and a living record tells too: what is booked under the other record was not known at the death.
    if("DECEASED".equals(f.kind())&&dead(a,f.patientRef())||merged&&keptDead!=closedDead&&dead(a,f.patientRef()))
     for(PatientFactListener l:listeners)l.patientDied(a,f.sourceEventId(),f.patientRef());
    return Map.<String,Object>of("status","RECORDED");
   });
  }
  /** One record of this person says so (V1810). */
  private boolean dead(Actor a,UUID patient){return Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_operations.patient_is_deceased(?,?,?)",Boolean.class,a.cell(),a.facility(),patient.toString()));}
 }
}
