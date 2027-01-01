package org.medicuria.doseadministration;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.medication.api.OrderSupply;
import org.medicuria.safety.SafetyJson;
import org.medicuria.safety.SafetyRefused;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;

/**
 * Carries a dose given on a ward, and its correction, to the stores (operations-core, department stock): the stock of the ward's department goes down
 * as the medicine is given (owner, 28 December 2026). Only a dose of an order the department supplies from its own stock is sent (supplySource
 * DEPARTMENT_STOCK in the event, {@link OrderSupply}); a dose of an order the pharmacy supplies, and a medicine the family brought, take nothing and the
 * event is simply done. The event id is the Idempotency-Key, and the stores write one line per dose, so a retry after a lost answer takes nothing twice.
 * An outage of the stores keeps the event pending for as long as it lasts. Only the two events named here are claimed: a dose that was not given stays
 * with its own consumer.
 */
public final class DoseStockRelay implements ClinicalOutboxDispatcher.Sink {
 public static final String PREFIX="MEDICURIA_M09_STOCK_";
 static final Set<String> PERMISSIONS=Set.of("m22:dose_use");
 static final String PATH="/api/v1/operations/M22/stores/department-stock/doses";
 private static final UUID SENDER=UUID.nameUUIDFromBytes("medicuria.system.m09-dose-stock-relay".getBytes(StandardCharsets.UTF_8));
 private static final System.Logger LOG=System.getLogger(DoseStockRelay.class.getName());
 private final ServiceReader stores;
 DoseStockRelay(ServiceReader stores){this.stores=Objects.requireNonNull(stores);}

 /** Null, with a warning, when the settings are absent or invalid: the events then stay pending and nothing is claimed. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  String effect=": a dose given on a ward does not lower the stock of its department; the department writes the use by hand until it is.";
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))return runner(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),dispatcher,clock);
   warnings.add(PREFIX+"* is not configured"+effect);
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid"+effect);}
  return null;
 }
 static ClinicalOutboxRunner runner(ServiceReader stores,ClinicalOutboxDispatcher.Connections dispatcher,Clock clock){
  return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(5)),Set.of(DoseAdministrationModel.AGGREGATE),null,
   new DoseStockRelay(stores),clock,null,()->{},Set.of(DoseAdministrationModel.EVENT_GIVEN,DoseAdministrationModel.EVENT_CORRECTED));
 }

 private static void put(Map<String,Object> body,String name,Object value){if(value instanceof String s&&!s.isBlank())body.put(name,s);}
 /**
  * What the stores are told about one event, or null when the event says nothing to them. seq 0 is the dose given; a correction carries its own number.
  * doseValue and doseUnit of a correction are there only when the correction changed the dose.
  */
 static Map<String,Object> message(ClinicalOutboxDispatcher.Event e){
  Map<String,Object> p=SafetyJson.parseObject(e.payload()==null?"{}":e.payload());
  if(!OrderSupply.DEPARTMENT_STOCK.equals(p.get("supplySource"))||"FAMILY".equals(p.get("suppliedBy")))return null;
  boolean given=DoseAdministrationModel.EVENT_GIVEN.equals(e.eventType());
  Map<String,Object> body=new TreeMap<>();
  body.put("sourceEventId",e.eventId().toString());body.put("doseId",e.aggregateId().toString());
  if(given){body.put("seq",0L);body.put("kind","GIVEN");}
  else{
   if(!(p.get("correctionSeq") instanceof Number seq)||seq.longValue()<1||!(p.get("kind") instanceof String kind))throw new IllegalStateException("not a dose correction");
   body.put("seq",seq.longValue());body.put("kind",kind);
  }
  put(body,"patientRef",p.get("patientId"));put(body,"patientNumber",p.get("patientNumber"));put(body,"nurse",p.get("actorId"));
  put(body,"doseValue",p.get("doseValue"));put(body,"doseUnit",p.get("doseUnit"));
  if(given){put(body,"wardCode",p.get("wardCode"));put(body,"wardName",p.get("wardName"));put(body,"medicineCode",p.get("medicineCode"));put(body,"medicineName",p.get("medicineName"));}
  return body;
 }

 /** Sends one dose or one correction. No answer keeps the event waiting; a refusal counts as a failed attempt. */
 @Override public void publish(ClinicalOutboxDispatcher.Event e) throws Exception {
  if(!DoseAdministrationModel.AGGREGATE.equals(e.aggregateType())||!(DoseAdministrationModel.EVENT_GIVEN.equals(e.eventType())||DoseAdministrationModel.EVENT_CORRECTED.equals(e.eventType())))
   throw new IllegalStateException("not a dose given or corrected");
  Map<String,Object> body=message(e);
  if(body==null)return;
  ServiceReader.Reply reply;
  try{reply=stores.command(new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of()),PATH,e.eventId(),body);}
  catch(SafetyRefused r){
   LOG.log(System.Logger.Level.WARNING,"the stores are unavailable for a dose given (event "+e.eventId()+", attempt "+e.attempt()+"); it is retried");
   throw new ClinicalOutboxDispatcher.Unavailable("OPERATIONS_UNAVAILABLE");
  }
  if(reply.status()!=200)throw new IllegalStateException("the stores refused the dose");
 }
}
