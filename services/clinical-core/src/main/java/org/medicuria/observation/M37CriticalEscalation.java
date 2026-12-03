package org.medicuria.observation;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.*;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Raises a critical observation through M37's governed MESSAGE workflow, the path M14 already uses for handovers. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * M37 owns delivery, acknowledgement, retry and escalation, so an alert left unacknowledged at a shift change moves on there. The message names identifiers only: no value, code or patient name.
 * One observation, recipient and reviewed limit give one command id, so a retry after a lost answer finds the same alert and never raises a second one.
 */
final class M37CriticalEscalation implements CriticalResultEscalation {
 static final String PREFIX="MEDICURIA_M06_ALERTS_";
 static final Set<String> PERMISSIONS=Set.of("m37:create");
 static final String TEMPLATE="M06_CRITICAL_OBSERVATION";
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000006a2");
 private final ServiceReader writer;
 M37CriticalEscalation(ServiceReader writer){this.writer=Objects.requireNonNull(writer);}
 static M37CriticalEscalation configured(Map<String,String> env,UUID cell,UUID tenant,Clock clock){return new M37CriticalEscalation(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock));}

 static Map<String,Object> request(CriticalResultNotice n){
  Map<String,Object> fields=Map.of("title","Critical observation awaiting acknowledgement","recipientRef",n.recipient().toString(),"templateRef",TEMPLATE,"channel","internal","severity","CRITICAL",
    "escalationRef","m06:"+n.patient()+"/"+n.encounter()+"/"+n.observation());
  UUID command=UUID.nameUUIDFromBytes((ContentJson.canonical(fields)+n.tenant()+n.facility()+n.policyId()+n.policyVersion()+n.direction()).getBytes(StandardCharsets.UTF_8));
  return Map.of("recordType","MESSAGE","fields",fields,"commandId",command.toString());
 }
 @Override public EscalationReceipt raise(CriticalResultNotice n){
  // The encounter names nobody to receive it. That is a fact about the encounter, not an outage.
  if(n.recipient()==null)throw new ObservationAdmissionGuard.Refusal("RECEIVING_CLINICIAN_REQUIRED");
  try{
   var body=request(n);
   var reply=writer.post(new TrustedAccessContext(n.tenant(),n.facility(),SENDER,Set.of(),Set.of()),"/api/v1/operations/M37/items",body);
   var answer=ContentJson.object(reply.body());
   // M37 answers this only for the same command whose message has since been delivered, acknowledged or escalated.
   if(reply.status()==409&&"idempotency_result_superseded".equals(answer.get("error")))return new EscalationReceipt("m37:command:"+body.get("commandId"));
   var fields=ContentJson.object(answer.get("fields"));
   if(reply.status()!=201||!"M37".equals(answer.get("module"))||!"MESSAGE".equals(answer.get("recordType"))||!n.facility().toString().equals(answer.get("facility"))||!body.get("fields").equals(fields))
    throw new IllegalStateException("M37 answer");
   return new EscalationReceipt("m37:"+UUID.fromString((String)answer.get("id")));
  }catch(RuntimeException e){throw new SourceUnavailableException("M37 critical-result escalation");}
 }
}
