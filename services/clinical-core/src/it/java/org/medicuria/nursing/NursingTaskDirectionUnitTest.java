package org.medicuria.nursing;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/** V496 directed tasks: the permission and shape checks that run BEFORE any database work. No database needed (the connection seam fails). */
final class NursingTaskDirectionUnitTest {
 private static final UUID T=UUID.randomUUID(),F=UUID.randomUUID();
 private static final Instant NOW=Instant.parse("2026-12-09T08:00:00Z");
 private static final BedOccupancyJdbc.Connections NO_DB=()->{throw new java.sql.SQLException("no database in this test");};
 private static TrustedAccessContext who(String... caps){return new TrustedAccessContext(T,F,UUID.randomUUID(),Set.of(caps),Set.of());}
 private static NursingTaskJdbc tasks(){return new NursingTaskJdbc(NO_DB,(a,e,p)->{},ShiftAuthority.UNAVAILABLE,new BedOccupancyJdbc(NO_DB),"SYN-TEST-AUTH-0001");}
 private static final NursingDb.Coding CAT=new NursingDb.Coding("https://terminology.example.invalid/synthetic-task-category","C1","Synthetic");
 private static NursingTaskJdbc.Create patientTask(UUID assignee){return new NursingTaskJdbc.Create(UUID.randomUUID(),UUID.randomUUID(),null,CAT,"synthetic","ROUTINE",NOW.plusSeconds(600),null,null,assignee);}
 private static NursingTaskJdbc.Create wardTask(UUID assignee){return new NursingTaskJdbc.Create(null,null,null,CAT,"synthetic","ROUTINE",NOW.plusSeconds(600),UUID.randomUUID(),"synthetic instructions",assignee);}

 @Test void directingATaskNeedsARealPermission(){
  var nurse=who("nursing_task:read","nursing_task:perform");
  refused("permission_denied",()->tasks().create(nurse,UUID.randomUUID(),patientTask(null),NOW));
  refused("permission_denied",()->tasks().create(nurse,UUID.randomUUID(),wardTask(null),NOW));
  refused("permission_denied",()->tasks().assign(nurse,UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),1,NOW));
  // create without assign may create, but never assign in the same command
  refused("permission_denied",()->tasks().create(who("nursing_task:create"),UUID.randomUUID(),patientTask(UUID.randomUUID()),NOW));
  // the administrator's ward permission never reaches a patient task
  var admin=who("bed:read","nursing_task:ward_assign");
  refused("permission_denied",()->tasks().create(admin,UUID.randomUUID(),patientTask(null),NOW));
  refused("permission_denied",()->tasks().create(admin,UUID.randomUUID(),patientTask(UUID.randomUUID()),NOW));
  refused("permission_denied",()->tasks().worklist(admin,"open",null,null,admin.actorId(),null,50));
  refused("permission_denied",()->tasks().assignedByMe(who("nursing_task:perform"),null,50));
  refused("permission_denied",()->tasks().accept(who("nursing_task:read"),UUID.randomUUID(),UUID.randomUUID(),1,NOW));
 }

 @Test void aTaskIsForAPatientOrForAWardNeverBothNorNeither(){
  var head=who("bed:read","nursing_task:create","nursing_task:assign");
  refused("invalid_task",()->tasks().create(head,UUID.randomUUID(),new NursingTaskJdbc.Create(UUID.randomUUID(),UUID.randomUUID(),null,CAT,"synthetic","ROUTINE",NOW,UUID.randomUUID(),null,null),NOW));
  refused("invalid_task",()->tasks().create(head,UUID.randomUUID(),new NursingTaskJdbc.Create(UUID.randomUUID(),null,null,CAT,"synthetic","ROUTINE",NOW,UUID.randomUUID(),null,null),NOW));
  refused("invalid_task",()->tasks().create(head,UUID.randomUUID(),new NursingTaskJdbc.Create(null,null,null,CAT,"synthetic","ROUTINE",NOW,null,null,null),NOW));
  refused("invalid_task",()->tasks().create(head,UUID.randomUUID(),new NursingTaskJdbc.Create(null,null,null,CAT,"synthetic","SOMETIME",NOW,UUID.randomUUID(),null,null),NOW));
  refused("invalid_instructions",()->tasks().create(head,UUID.randomUUID(),new NursingTaskJdbc.Create(null,null,null,CAT,"synthetic","ROUTINE",NOW,UUID.randomUUID(),"  ",null),NOW));
  refused("invalid_instructions",()->tasks().create(head,UUID.randomUUID(),new NursingTaskJdbc.Create(null,null,null,CAT,"synthetic","ROUTINE",NOW,UUID.randomUUID(),"x".repeat(2001),null),NOW));
  // past the shape checks the (absent) database answers: unavailable, never a silent success
  refused("unavailable",()->tasks().create(head,UUID.randomUUID(),wardTask(null),NOW));
 }

 /** V1159: the reception desk permission opens no patient task and none of the ward, stay, verification or single-task reads. */
 @Test void theDeskPermissionReachesNoNursingCare(){
  var desk=who("nursing_task:desk_perform");
  refused("permission_denied",()->tasks().create(desk,UUID.randomUUID(),patientTask(null),NOW));
  refused("permission_denied",()->tasks().create(desk,UUID.randomUUID(),wardTask(UUID.randomUUID()),NOW));
  refused("permission_denied",()->tasks().assign(desk,UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),1,NOW));
  refused("permission_denied",()->tasks().notDone(desk,UUID.randomUUID(),UUID.randomUUID(),1,"PATIENT_DECLINED",null,NOW));
  refused("permission_denied",()->tasks().worklist(desk,"open",UUID.randomUUID(),null,null,null,50));
  refused("permission_denied",()->tasks().worklist(desk,"all",null,UUID.randomUUID(),null,null,50));
  refused("permission_denied",()->tasks().worklist(desk,"verify",null,null,null,null,50));
  refused("permission_denied",()->tasks().worklist(desk,"open",null,null,UUID.randomUUID(),null,50));
  refused("permission_denied",()->tasks().get(desk,UUID.randomUUID()));
  refused("permission_denied",()->tasks().deskTasks(who("nursing_task:perform"),null,50));
  // its own lists pass the permission and reach the (absent) database
  refused("unavailable",()->tasks().worklist(desk,"open",null,null,desk.actorId(),null,50));
  refused("unavailable",()->tasks().createdByMe(desk,null,50));
  refused("unavailable",()->tasks().deskTasks(desk,null,50));
  assertEquals(403,NursingHttpHandler.statusFor("not_desk_task"));
 }

 @Test void newRefusalsMapToStableStatuses(){
  assertEquals(409,NursingHttpHandler.statusFor("already_accepted"));
  for(String c:List.of("invalid_ward","invalid_instructions","invalid_dose_reference"))assertEquals(422,NursingHttpHandler.statusFor(c),c);
  assertEquals(403,NursingHttpHandler.statusFor("assignee_not_on_shift"));
  assertEquals(503,NursingHttpHandler.statusFor("shift_authority_unavailable"));
 }
}
