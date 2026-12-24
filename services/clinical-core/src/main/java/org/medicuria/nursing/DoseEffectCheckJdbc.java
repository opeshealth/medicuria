package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.doseadministration.api.DoseEffectChecks;
import org.medicuria.doseadministration.api.DoseReportReads;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * V601: the effect check after a dose (drawn medication round "Effect after 30 minutes"). Append-only and linked to an
 * ADMINISTERED dose record of the same patient (database trigger + FK). Idempotent by command id; the check, its
 * hash-chained audit row and the outbox event (nursing_effect.checked, PHI-free) are written in one transaction.
 * A side effect is also reported to the doctor in the same transaction (V1165, NurseDoctorReportJdbc).
 * The check is accepted whenever the nurse records it (a late check is still a true record of what was seen); its own
 * time is the server clock, never the client's.
 */
public final class DoseEffectCheckJdbc {
 public record Result(UUID effectCheckId,boolean replayed){}
 static final Set<String> EFFECTS=Set.of("HELPED","NO_CHANGE","SIDE_EFFECT");
 private final org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections;private final String authRef;
 public DoseEffectCheckJdbc(org.medicuria.persistence.TenantScopedPatientJdbc.Connections connections,String authorizationRef){
  this.connections=Objects.requireNonNull(connections);this.authRef=NursingDb.authRef(authorizationRef);
 }
 static void validate(String effect,String note){
  if(effect==null||!EFFECTS.contains(effect))throw new Refused("invalid_effect");
  if(note!=null&&(note.isBlank()||note.length()>1000))throw new Refused("invalid_note");
 }
 public Result record(TrustedAccessContext a,UUID command,UUID doseId,String effect,String note,Instant now){
  NursingDb.need(a,"medication:administer");
  validate(effect,note);
  String n=note==null?null:note.strip();
  return NursingDb.tx(connections::open,c->{
   var prior=DoseEffectChecks.byCommand(c,command);
   if(prior.isPresent()){
    var r=prior.get();
    if(!doseId.equals(r.doseId())||!effect.equals(r.effectCode())||!Objects.equals(n,r.note()))throw new Refused("command_id_reused");
    return new Result(r.effectCheckId(),true);
   }
   var dose=DoseEffectChecks.dose(c,doseId).orElseThrow(()->new Refused("not_found"));
   UUID patient=dose.patientId();String outcome=dose.outcome();
   if(!"ADMINISTERED".equals(outcome))throw new Refused("dose_not_administered");
   NursingDb.checkPatient(c,a,patient);
   UUID id=UUID.randomUUID();
   DoseEffectChecks.insert(c,a.tenantId(),a.facilityId(),id,command,doseId,patient,effect,n,a.actorId(),now,authRef);
   NursingDb.outbox(c,a,"medication_effect_check",id,1,"nursing_effect.checked",command,authRef,
    "\"doseId\":"+NursingJson.quote(doseId.toString())+",\"effectCode\":"+NursingJson.quote(effect));
   if("SIDE_EFFECT".equals(effect)){
    // drawn hand-off "Side effect after a dose": the doctor is told which medicine and what the nurse wrote
    var given=DoseReportReads.find(c,a.tenantId(),a.facilityId(),doseId).orElseThrow(()->new Refused("not_found"));
    NurseDoctorReportJdbc.raise(c,a,authRef,command,new NurseDoctorReportJdbc.New("SIDE_EFFECT",patient,null,doseId,given.orderId(),null,null,NurseDoctorReportJdbc.subject(given.medication()),n,a.actorId(),now),now);
   }
   return new Result(id,false);
  });
 }
 /** Every effect check of a dose, oldest first. */
 public Map<String,Object> list(TrustedAccessContext a,UUID doseId){
  NursingDb.need(a,"medication:read");
  return NursingDb.tx(connections::open,c->{
   List<Object> items=new ArrayList<>();
   for(var k:DoseEffectChecks.list(c,doseId)){
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("effectCheckId",k.effectCheckId());m.put("effect",k.effectCode());m.put("note",k.note());m.put("checkedBy",k.checkedBy());m.put("checkedAt",k.checkedAt());
    items.add(m);
   }
   Map<String,Object> out=new LinkedHashMap<>();out.put("doseId",doseId.toString());out.put("items",items);return out;
  });
 }
}
