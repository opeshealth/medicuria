package org.medicuria.consent;

import org.medicuria.http.ClinicalExchange;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.safety.SafetyJson;
import org.medicuria.security.TrustedAccessContext;

/**
 * POST /api/v1/clinical/portal-consent-events: receive endpoint of the portal outbox relay (portal-core PortalEventRelay) for m18.consent_choice
 * events. Only CARE_TEAM_READ choices are kept (V1140); any other consent code is acknowledged as IGNORED so the relay does not retry it.
 * The caller is the relay's service principal: an admitted bearer holding portal.consent.feed, in the facility the event names.
 * Idempotent on the portal event id. Contract: contracts/openapi/medicuria-clinical-portal-consent-events-v1.yaml.
 */
@Controller
@RequestMapping({"/api/v1/clinical/portal-consent-events"})
public final class PortalConsentEventsHttpHandler {
 /** The raw request paths this endpoint answers; the legacy servlet hands exactly these to Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). */
 public static boolean owns(String rawPath){return handles(rawPath);}
 /** Spring MVC entry for every method except OPTIONS; path, method, header and sign-in checks stay in {@link #handle}, in their existing order. */
 @RequestMapping public void serve(HttpServletRequest request,HttpServletResponse response)throws IOException{ClinicalExchange.serve(request,response,this::handle);}
 /** OPTIONS is not matched by a mapping without methods; it reaches {@link #handle} too, which refuses it as before. */
 @RequestMapping(method=RequestMethod.OPTIONS) public void options(HttpServletRequest request,HttpServletResponse response)throws IOException{serve(request,response);}

 public static final String PATH="/api/v1/clinical/portal-consent-events";
 public static final String CAPABILITY="portal.consent.feed";
 private final BearerAdmission bearer;private final PortalCareTeamChoices choices;private final Clock clock;
 public PortalConsentEventsHttpHandler(BearerAdmission bearer,PortalCareTeamChoices choices,Clock clock){
  this.bearer=Objects.requireNonNull(bearer);this.choices=Objects.requireNonNull(choices);this.clock=Objects.requireNonNull(clock);
 }
 public static boolean handles(String rawPath){return PATH.equals(rawPath);}
 private static void problem(ClinicalExchange x,int status,String code,UUID rid)throws IOException{ClinicalResponse.send(x,status,ClinicalResponse.problem(status,code),rid);}

 /** A CARE_TEAM_READ choice parsed from the relay body, or null for a well-formed consent event about another consent. */
 public record Choice(UUID eventId,UUID tenant,UUID facility,UUID patient,boolean given,Instant chosenAt){}
 /** Reads one event strictly. Null means a consent this service does not use: it is acknowledged as ignored, so the sender does not repeat it. */
 public static Choice parse(Map<String,Object> body){
  if(body==null)throw new IllegalArgumentException("invalid_request");
  String type=str(body.get("eventType"));
  if(type==null||!type.startsWith("m18.consent_choice."))throw new IllegalArgumentException("invalid_request");
  if(!(body.get("payload") instanceof Map<?,?> p))throw new IllegalArgumentException("invalid_request");
  UUID event=uuid(body.get("eventId")),cell=uuid(body.get("cellId")),facility=uuid(body.get("facilityId"));
  if(!"CARE_TEAM_READ".equals(p.get("consentCode")))return null;
  if(!(p.get("given") instanceof Boolean given))throw new IllegalArgumentException("invalid_request");
  Instant at;try{at=Instant.parse(String.valueOf(body.get("createdAt")));}catch(DateTimeParseException e){throw new IllegalArgumentException("invalid_request");}
  return new Choice(event,cell,facility,uuid(p.get("subjectRef")),given,at);
 }
 private static String str(Object o){return o instanceof String s?s:null;}
 private static UUID uuid(Object o){
  if(!(o instanceof String s))throw new IllegalArgumentException("invalid_request");
  try{UUID u=UUID.fromString(s);if(!u.toString().equals(s.toLowerCase(Locale.ROOT)))throw new IllegalArgumentException("invalid_request");return u;}
  catch(IllegalArgumentException e){throw new IllegalArgumentException("invalid_request");}
 }

 /** Checks the message envelope and the sender's sign-in before the body is read, then stores the event once; a repeat of the same event changes nothing. */
 public void handle(ClinicalExchange x)throws IOException{
  UUID rid=UUID.randomUUID();
  try{
   if(!PATH.equals(x.getRequestURI().getRawPath())||x.getRequestURI().getRawQuery()!=null){problem(x,404,"not_found",rid);return;}
   if(!"POST".equals(x.getRequestMethod())){problem(x,405,"method_not_allowed",rid);return;}
   Optional<TrustedAccessContext> id=bearer.admit(x.getRequestHeaders(),clock.instant());
   if(id.isEmpty()){problem(x,401,"authentication_required",rid);return;}
   TrustedAccessContext actor=id.get();
   if(!actor.capabilities().contains(CAPABILITY)){problem(x,403,"forbidden",rid);return;}
   byte[] raw=x.getRequestBody().readNBytes(SafetyJson.MAX_BYTES+1);
   if(raw.length>SafetyJson.MAX_BYTES){problem(x,413,"invalid_request",rid);return;}
   Choice c;
   try{c=parse(SafetyJson.parseObject(raw));}catch(RuntimeException e){problem(x,400,"invalid_request",rid);return;}
   if(c==null){ClinicalResponse.send(x,200,"{\"outcome\":\"IGNORED\"}",rid);return;}
   // The portal names its hospital cell, not the clinical tenant; the facility must be the relay principal's own, and the row is written
   // in the principal's tenant and facility (row-level security), so an event can never land in another hospital.
   if(!c.facility().equals(actor.facilityId())){problem(x,403,"forbidden",rid);return;}
   var outcome=choices.record(actor,c.eventId(),c.patient(),c.given(),c.chosenAt());
   ClinicalResponse.send(x,200,"{\"eventId\":\""+c.eventId()+"\",\"outcome\":\""+outcome.name()+"\"}",rid);
  }catch(IllegalStateException|org.medicuria.security.AdmissionUnavailable e){org.medicuria.http.FailureLog.logFailure(e);problem(x,503,"unavailable",rid);}
 }
}
