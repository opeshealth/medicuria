package org.medicuria.operations;

import java.util.*;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow.Actor;

/**
 * What the blood bank, theatre and transport still hold under one patient record, for the person who decides whether that record is closed by a merge.
 * Numbers only. Contract: medicuria-merge-check-v1.yaml. Each part has its own narrow right.
 */
@RestController
public final class PatientMergeCheckApi {
 private final WorkforceAdmission admission;private final Counts counts;
 public PatientMergeCheckApi(WorkforceAdmission admission,Counts counts){this.admission=admission;this.counts=counts;}
 @GetMapping("/api/v1/operations/{part:M14|M15|M25}/merge-check/{patientRef}")
 public ResponseEntity<Map<String,Object>> check(@PathVariable String part,@PathVariable UUID patientRef,@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(counts.of(admission.requireAuthoritativeGrant(jwt),part,patientRef));
 }

 @Service
 public static class Counts {
  private static final String T="medicuria_operations.";
  private final OperationsStore store;private final JdbcTemplate jdbc;
  public Counts(OperationsStore store,JdbcTemplate jdbc){this.store=store;this.jdbc=jdbc;}
  public Map<String,Object> of(Actor a,String part,UUID patient){
   a.require(part.toLowerCase(Locale.ROOT)+":merge_check");
   return store.scoped(a,()->switch(part){
    case "M15"->Map.<String,Object>of("BLOOD_GROUP",n(a,patient,"blood_patient_evidence WHERE cell_id=? AND facility_id=? AND patient_ref=?::uuid AND kind='GROUPING' AND revoked_at IS NULL"),
     "BLOOD_REQUEST",n(a,patient,"blood_requests WHERE cell_id=? AND facility_id=? AND patient_ref=?::uuid AND status NOT IN('CLOSED','CANCELLED','REFUSED')"),
     "BLOOD_RESERVATION",n(a,patient,"blood_reservations WHERE cell_id=? AND facility_id=? AND patient_ref=?::uuid AND status IN('ACTIVE','ISSUED','ADMINISTERED')"));
    case "M14"->Map.<String,Object>of("THEATRE_CASE",n(a,patient,"m14_cases WHERE cell_id=? AND facility_id=? AND lower(patient_ref)=? AND state NOT IN('COMPLETED','CANCELLED')"));
    default->Map.<String,Object>of("TRIP",n(a,patient,"transport_register_cases c WHERE c.cell_id=? AND c.facility_id=? AND c.patient_ref=?::uuid AND c.screen IN('trequest','trips') "+
     "AND EXISTS(SELECT 1 FROM "+T+"transport_register_transitions t WHERE t.screen=c.screen AND t.from_status=c.status)"));
   });
  }
  private Long n(Actor a,UUID patient,String from){return jdbc.queryForObject("SELECT count(*) FROM "+T+from,Long.class,a.cell(),a.facility(),patient.toString());}
 }
}
