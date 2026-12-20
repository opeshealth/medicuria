package org.medicuria.operations;

import java.time.OffsetDateTime;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Receive endpoint of the portal outbox relay (portal-core PortalEventRelay) for m18.consent_choice events. Only SMS_MESSAGES choices are
 * kept here (V1160); any other consent code is acknowledged and ignored, so the relay does not retry it. Idempotent on the portal event id:
 * a redelivery changes nothing. The caller is the relay's service principal, admitted like any workforce caller and holding m37:consent-feed.
 * Contract: contracts/openapi/medicuria-m37-portal-consent-feed-v1.yaml.
 */
@RestController
@RequestMapping("/api/v1/operations/M37/portal-consent-events")
public final class PortalConsentFeedApi {
 private final WorkforceAdmission admission;private final Feed feed;
 public PortalConsentFeedApi(WorkforceAdmission admission,Feed feed){this.admission=admission;this.feed=feed;}
 public record Event(UUID eventId,UUID cellId,UUID facilityId,String eventType,Map<String,Object> payload,String createdAt){}
 @PostMapping
 public Map<String,Object> receive(@RequestBody Event e,@AuthenticationPrincipal Jwt jwt){
  return feed.receive(admission.requireAuthoritativeGrant(jwt),e);
 }

 @Service
 public static class Feed {
  private final OperationsStore store;private final JdbcTemplate jdbc;
  public Feed(OperationsStore store,JdbcTemplate jdbc){this.store=store;this.jdbc=jdbc;}
  public Map<String,Object> receive(OperationWorkflow.Actor a,Event e){
   a.require("m37:consent-feed");
   Choice c=parse(a,e);
   if(c==null)return Map.of("eventId",String.valueOf(e==null?null:e.eventId()),"outcome","IGNORED");
   return store.scoped(a,()->{
    int n=jdbc.update("INSERT INTO medicuria_operations.portal_sms_choices(event_id,cell_id,facility_id,subject_ref,given,chosen_at,received_by) "+
     "VALUES(?,?,?,?,?,?,?) ON CONFLICT (event_id) DO NOTHING",e.eventId(),a.cell(),a.facility(),c.subject(),c.given(),c.at(),a.actor());
    return Map.<String,Object>of("eventId",e.eventId().toString(),"outcome",n==1?"RECORDED":"DUPLICATE");
   });
  }
  record Choice(UUID subject,boolean given,OffsetDateTime at){}
  /** Validated SMS choice, or null for a well-formed consent event that is not about SMS. Scope must match the caller's grant. */
  static Choice parse(OperationWorkflow.Actor a,Event e){
   if(e==null||e.eventId()==null||e.payload()==null||e.eventType()==null||!e.eventType().startsWith("m18.consent_choice."))throw new WorkflowViolation("invalid_request");
   if(!a.cell().equals(e.cellId())||!a.facility().equals(e.facilityId()))throw new WorkflowViolation("capability_denied");
   if(!"SMS_MESSAGES".equals(e.payload().get("consentCode")))return null;
   Object given=e.payload().get("given"),subject=e.payload().get("subjectRef");
   if(!(given instanceof Boolean g)||!(subject instanceof String s))throw new WorkflowViolation("invalid_request");
   OffsetDateTime at;
   try{at=OffsetDateTime.parse(e.createdAt());}catch(RuntimeException x){throw new WorkflowViolation("invalid_request");}
   try{return new Choice(UUID.fromString(s),g,at);}catch(IllegalArgumentException x){throw new WorkflowViolation("invalid_request");}
  }
 }
}
