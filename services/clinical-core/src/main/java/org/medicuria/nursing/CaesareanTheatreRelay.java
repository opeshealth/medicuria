package org.medicuria.nursing;

import java.time.Clock;
import java.time.Duration;
import java.util.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.registration.api.NewbornRegistration;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * A caesarean call reaches theatre by itself: the call writes one event in its own transaction, and this relay sends the theatre request, which puts the
 * woman on the list "waiting for theatre" and alerts the theatre staff on shift. The outbox event id is the command id and the call id is the source,
 * so a retry after a lost answer finds the same request. An outage keeps the event pending; once theatre has it, the labour ward sees when it was told.
 * A call that was withdrawn, or whose baby is already born, is not sent. A withdrawal is sent too, so that theatre stands down.
 */
public final class CaesareanTheatreRelay implements ClinicalOutboxDispatcher.Sink {
 public static final String PREFIX="MEDICURIA_M14_REQUESTS_";
 static final String AGGREGATE="maternity_caesarean",CALLED="nursing_maternity.caesarean_called",WITHDRAWN="nursing_maternity.caesarean_withdrawn",
  PATH="/api/v1/operations/M14/theatre-requests",WITHDRAW_PATH=PATH+"/withdraw";
 static final Set<String> PERMISSIONS=Set.of("m14:request");
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000014a1");
 private final ServiceReader writer;
 private final MaternityJdbc maternity;
 private final Clock clock;
 CaesareanTheatreRelay(ServiceReader writer,MaternityJdbc maternity,Clock clock){
  this.writer=Objects.requireNonNull(writer);this.maternity=Objects.requireNonNull(maternity);this.clock=Objects.requireNonNull(clock);
 }

 /** Null, with a warning, when the settings are absent or invalid: the events then stay pending and are sent once it is configured. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,NursingHttpHandler.ScopedConnections connections,NewbornRegistration newbornPatients,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  try{
   var ref=new NursingModuleGate(env::get).authorizationRef();
   if(ref.isPresent()&&env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))
    return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),Set.of(AGGREGATE),
     new CaesareanTheatreRelay(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),new MaternityJdbc(connections,ref.get(),newbornPatients),clock),clock);
   warnings.add(PREFIX+"* is not configured: a caesarean call shows on the theatre list, but theatre staff get no request and no message.");
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid: a caesarean call shows on the theatre list, but theatre staff get no request and no message.");}
  return null;
 }
 static Map<String,Object> request(UUID event,UUID call,UUID patient,String indication){
  // Theatre takes 3 to 1000 characters.
  String why="Caesarean / Césarienne: "+indication;if(why.length()>1000)why=why.substring(0,999)+"…";
  return Map.of("commandId",event.toString(),"source","MATERNITY","sourceRef",call.toString(),"patientRef",patient.toString(),"reason",why);
 }
 /** Named by the call, like the request: theatre finds the request itself, or answers that it never had one. */
 static Map<String,Object> withdrawal(UUID event,UUID call){
  return Map.of("commandId",event.toString(),"source","MATERNITY","sourceRef",call.toString());
 }
 /** Sends one call to theatre and writes back when theatre has it. Skips a call that was withdrawn, already told or already born. */
 @Override public void publish(Event e) throws Exception {
  var relay=new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of());
  if(WITHDRAWN.equals(e.eventType())){
   ServiceReader.Reply reply;
   try{reply=writer.command(relay,WITHDRAW_PATH,e.eventId(),withdrawal(e.eventId(),e.aggregateId()));}
   catch(SafetyRefused r){throw new ClinicalOutboxDispatcher.Unavailable("M14_UNAVAILABLE");}
   if(reply.status()!=200)throw new IllegalStateException("theatre refused the withdrawal");
   return;
  }
  if(!CALLED.equals(e.eventType()))throw new IllegalStateException("unmapped caesarean event");
  MaternityJdbc.TheatreCall call;
  try{call=maternity.theatreCall(relay,e.aggregateId());}catch(NursingDb.Refused r){throw new ClinicalOutboxDispatcher.Unavailable("MATERNITY_UNAVAILABLE");}
  if(call==null)throw new IllegalStateException("the caesarean call is not there");
  if(call.told()||!call.stands())return;
  ServiceReader.Reply reply;
  try{reply=writer.command(relay,PATH,e.eventId(),request(e.eventId(),e.aggregateId(),call.patient(),call.indication()));}
  catch(SafetyRefused r){throw new ClinicalOutboxDispatcher.Unavailable("M14_UNAVAILABLE");}
  if(reply.status()!=200&&reply.status()!=201)throw new IllegalStateException("theatre refused the caesarean request");
  UUID request=UUID.fromString(String.valueOf(ContentJson.object(reply.body()).get("requestId")));
  try{maternity.theatreTold(relay,e.aggregateId(),request,e.eventId(),clock.instant());}catch(NursingDb.Refused r){throw new ClinicalOutboxDispatcher.Unavailable("MATERNITY_UNAVAILABLE");}
 }
}
