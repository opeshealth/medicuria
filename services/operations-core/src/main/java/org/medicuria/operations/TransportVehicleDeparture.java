package org.medicuria.operations;

import java.util.Locale;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M25: may this vehicle leave now? The one check of every departure: the drawn register, the working screen and the phone. It follows the hospital's
 * settings refuse_unfit_vehicle, vehicle_check_before_dispatch and vehicle_check_valid_hours. An emergency has a way out while emergency_leaves_with_reason
 * is on: the person who sends the vehicle writes why, and the reason is kept with that person. PostgreSQL repeats the rule (V1700). Runs inside the
 * caller's transaction.
 */
final class TransportVehicleDeparture {
 private TransportVehicleDeparture(){}
 private static final String S="medicuria_operations.transport_";
 /**
  * reference: the vehicle check this departure rests on (typed, or found here), or null. refusal: the rule an emergency left without, with its reason;
  * both null when the vehicle was fit, whatever was typed.
  */
 record Ground(String reference,String refusal,String reason){}
 /**
  * registration: as written; a vehicle that is not in the fleet has no state to look up. emergency: false only for a trip somebody said is planned.
  * The refusal ends in _reason when writing why would let the vehicle leave.
  */
 static Ground ask(JdbcTemplate jdbc,UUID cell,UUID facility,String registration,boolean emergency,String reference,String overrideReason){
  String typed=reference==null||reference.strip().length()<3?null:reference.strip(),found=typed;
  var v=jdbc.queryForList("SELECT v.vehicle_id,v.status,EXISTS(SELECT 1 FROM "+S+"vehicle_checks k WHERE k.cell_id=v.cell_id AND k.facility_id=v.facility_id "
   +"AND k.vehicle_id=v.vehicle_id AND k.status='FAULT') AS fault FROM "+S+"vehicles v WHERE v.cell_id=? AND v.facility_id=? AND "+TransportRegisterService.plate("v.registration")+"="+TransportRegisterService.plate("?")+" FOR SHARE OF v",
   cell,facility,registration==null?"":registration);
  String refusal=null;
  if(!v.isEmpty()&&FacilitySettings.number(jdbc,cell,facility,"M25","refuse_unfit_vehicle")==1)
   refusal="OUT_OF_SERVICE".equals(v.getFirst().get("status"))?"vehicle_out_of_service":Boolean.TRUE.equals(v.getFirst().get("fault"))?"vehicle_fault_open":null;
  if(refusal==null&&typed==null&&FacilitySettings.number(jdbc,cell,facility,"M25","vehicle_check_before_dispatch")==1){
   // The newest signed check that is still valid is the reference: the forms have no field that must be filled in for it.
   var k=v.isEmpty()?java.util.List.<String>of():jdbc.queryForList("SELECT check_id::text FROM "+S+"vehicle_checks WHERE cell_id=? AND facility_id=? AND vehicle_id=? AND status='SIGNED' "
    +"AND decided_at>clock_timestamp()-make_interval(hours=>?) ORDER BY decided_at DESC LIMIT 1",String.class,cell,facility,v.getFirst().get("vehicle_id"),
    (int)FacilitySettings.number(jdbc,cell,facility,"M25","vehicle_check_valid_hours"));
   if(k.isEmpty())refusal="vehicle_check_required";
   else found="Vehicle check / Contr\u00f4le du v\u00e9hicule "+k.getFirst().substring(0,8).toUpperCase(Locale.ROOT);
  }
  if(refusal==null)return new Ground(found,null,null);
  if(!emergency||FacilitySettings.number(jdbc,cell,facility,"M25","emergency_leaves_with_reason")!=1)throw new WorkflowViolation(refusal);
  String why=overrideReason==null?"":overrideReason.strip();
  if(why.length()<3||why.length()>500)throw new WorkflowViolation(refusal+"_reason");
  return new Ground(typed,refusal,why);
 }
 /**
  * One vehicle has one open trip, whichever page sent it (V1994): refuses a vehicle that is reserved by a trip of the working screen or the phone, or out on
  * a trip of the drawn register. except: the trip itself or the assignment it starts from. PostgreSQL holds the rule and a lock on the vehicle until the
  * transaction ends, so the second of two dispatchers waits here and is refused. Never a setting, and an emergency has no way out: the vehicle is not there.
  */
 static void free(JdbcTemplate jdbc,UUID cell,UUID facility,String registration,UUID except){
  if(Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_operations.m25_vehicle_on_trip(?,?,?,?)",Boolean.class,cell,facility,registration,except)))
   throw new WorkflowViolation("vehicle_on_trip");
 }
 /** A trip of the working screen or the phone leaves: the vehicle is the record named at the assignment. Any priority but ROUTINE, and none at all, is an emergency. */
 static Ground ofTrip(JdbcTemplate jdbc,OperationWorkflow.Item trip){
  var plate=jdbc.queryForList("SELECT i.fields->>'plate' FROM medicuria_operations.items i JOIN "+S+"assignments t ON i.id::text=t.vehicle_ref AND i.cell_id=t.cell_id AND i.facility_id=t.facility_id "
   +"WHERE t.cell_id=? AND t.facility_id=? AND t.item_id=? AND t.active AND i.module_id='M25'",String.class,trip.cell(),trip.facility(),trip.id());
  return ask(jdbc,trip.cell(),trip.facility(),plate.isEmpty()?null:plate.getFirst(),!"ROUTINE".equalsIgnoreCase(text(trip,"requestPriority").strip()),
   text(trip,"equipmentCheckRef"),text(trip,"vehicleOverrideReason"));
 }
 private static String text(OperationWorkflow.Item item,String field){return item.fields().get(field) instanceof String s?s:"";}
}
