package org.medicuria.nursing;

import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;

/** Shared harness for the M10 PostgreSQL tests: a REAL PostgreSQL 18.6 as the restricted NOBYPASSRLS runtime role. Synthetic data only. */
final class NursingFixture {
 static String env(String k){return System.getenv(k);}
 static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 static final String AUTH="SYN-TEST-AUTH-0001";
 static final String SYS="https://terminology.example.invalid/synthetic-task-category";
 static final Set<String> ALL=Set.of("bed:read","nursing_plan:read","nursing_plan:write","nursing_plan:publish","nursing_plan:review","nursing_plan:close",
  "nursing_task:read","nursing_task:create","nursing_task:assign","nursing_task:perform","nursing_task:verify","nursing_task:cancel","nursing_task:escalate",
  "nursing_handover:read","nursing_handover:submit","nursing_handover:acknowledge","nursing_policy:read","nursing_policy:propose","nursing_policy:review");

 /** Controllable stand-in for the M24 feed port: actors on shift, or a stale/unreachable feed. */
 static final class Shifts implements ShiftAuthority {
  final Map<UUID,UUID> onShift=new ConcurrentHashMap<>();volatile boolean stale=false;
  /** People whom HR has stopped (suspended, left, licence run out). */
  final Set<UUID> withheld=ConcurrentHashMap.newKeySet();
  @Override public Standing standing(UUID actor,Instant at){return withheld.contains(actor)?Standing.WITHHELD:ShiftAuthority.super.standing(actor,at);}
  UUID put(UUID actor){UUID s=UUID.randomUUID();onShift.put(actor,s);return s;}
  @Override public Optional<Shift> covering(UUID actor,Instant at){
   if(stale)throw new NursingDb.Refused("shift_authority_unavailable");
   UUID s=onShift.get(actor);return s==null?Optional.empty():Optional.of(new Shift(actor,s,at.minusSeconds(3600),at.plusSeconds(3600)));
  }
 }

 final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),tenant2=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),fac3=UUID.randomUUID();
 final Shifts shifts=new Shifts();
 final Instant now=Instant.now();
 void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 void execAdmin(String sql,Object...a)throws SQLException{try(Connection c=admin()){exec(c,sql,a);}}
 long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 String str(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getString(1);}}}
 NursingFixture()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   for(UUID t:List.of(tenant,tenant2))exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",t,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"N1-"+fac);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac2,"N2-"+fac2);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant2,cell,fac3,"N3-"+fac3);
  }
 }
 TrustedAccessContext who(UUID t,UUID f,Set<String> caps){return new TrustedAccessContext(t,f,UUID.randomUUID(),caps,Set.of());}
 TrustedAccessContext who(){return who(tenant,fac,ALL);}
 TrustedAccessContext who(Set<String> caps){return who(tenant,fac,caps);}
 BedOccupancyJdbc.Connections scoped(TrustedAccessContext a){return ()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;};}
 NursingContext ctx(TrustedAccessContext a){return new NursingContext.Placement(new BedOccupancyJdbc(scoped(a)));}
 CarePlanJdbc plans(TrustedAccessContext a){return new CarePlanJdbc(scoped(a),ctx(a),AUTH);}
 NursingTaskJdbc tasks(TrustedAccessContext a){return new NursingTaskJdbc(scoped(a),ctx(a),shifts,new BedOccupancyJdbc(scoped(a)),AUTH);}
 NursingHandoverJdbc handovers(TrustedAccessContext a){return new NursingHandoverJdbc(scoped(a),ctx(a),shifts,new BedOccupancyJdbc(scoped(a)),AUTH);}
 NursingPolicyJdbc policies(TrustedAccessContext a){return new NursingPolicyJdbc(scoped(a),AUTH);}

 record Stay(UUID encounter,UUID patient,UUID ward){}
 /** A patient admitted to a bed (M04 tables written by the admin role; M10 only ever reads them through the M04 read contract). */
 Stay admitted()throws SQLException{
  UUID p=UUID.randomUUID(),ward=UUID.randomUUID(),bed=UUID.randomUUID(),enc=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);
   exec(c,"INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at) VALUES(?,?,?,?,?,'ACTIVE',1,now())",tenant,fac,ward,"W"+ward.toString().substring(0,6).toUpperCase(),"Synthetic ward");
   exec(c,"INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,revision,created_at) VALUES(?,?,?,?,'B1','IN_SERVICE',1,now())",tenant,fac,bed,ward);
   exec(c,"INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,?,?,?,?,?,now(),?)",tenant,fac,UUID.randomUUID(),UUID.randomUUID(),bed,enc,p,UUID.randomUUID());
  }
  return new Stay(enc,p,ward);
 }
 /** Another encounter in the same ward on another bed. */
 Stay admittedTo(UUID ward)throws SQLException{
  UUID p=UUID.randomUUID(),bed=UUID.randomUUID(),enc=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);
   exec(c,"INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,revision,created_at) VALUES(?,?,?,?,?,'IN_SERVICE',1,now())",tenant,fac,bed,ward,"B"+bed.toString().substring(0,5).toUpperCase());
   exec(c,"INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,?,?,?,?,?,now(),?)",tenant,fac,UUID.randomUUID(),UUID.randomUUID(),bed,enc,p,UUID.randomUUID());
  }
  return new Stay(enc,p,ward);
 }
 /** Governed policy for a synthetic category, activated by a different person (the maker-checker path). */
 void activate(String code,int grace,boolean critical,boolean verify,Integer escalate){
  var maker=who(Set.of("nursing_policy:propose","nursing_policy:read"));var checker=who(Set.of("nursing_policy:review","nursing_policy:read"));
  var res=policies(maker).propose(maker,UUID.randomUUID(),new NursingPolicyJdbc.Proposal(SYS,code,grace,critical,verify,escalate,"SYNTHETIC-TEST-SOURCE"),now);
  policies(checker).review(checker,res.policyId(),true,"synthetic test activation",now);
 }
 /** First publication needs an approver different from the author. */
 /** Switches on m10.carePlan.secondPerson (off at installation) for this hospital, through the real setting. */
 void secondPersonForCarePlans(){
  var admin=who(Set.of("clinical:workflow_rules"));
  new CarePlanSettings(scoped(admin),AUTH).change(admin,UUID.randomUUID(),0,true,"HOSPITAL_POLICY",now);
 }
 /** Sets the rule nursing.handover_without_verified_shift (on at installation) for this hospital, as its administrator does. */
 void handoverWithoutShift(boolean allowed)throws SQLException{rule(org.medicuria.workflowrules.WorkflowRule.NURSING_HANDOVER_WITHOUT_VERIFIED_SHIFT,allowed);}
 /** Sets the rule nursing.task_without_verified_shift (on at installation) for this hospital. */
 void taskWithoutShift(boolean allowed)throws SQLException{rule(org.medicuria.workflowrules.WorkflowRule.NURSING_TASK_WITHOUT_VERIFIED_SHIFT,allowed);}
 /** Sets the rule nursing.task_verification_second_person (on at installation) for this hospital. */
 void taskCheckedByAnother(boolean on)throws SQLException{rule(org.medicuria.workflowrules.WorkflowRule.NURSING_TASK_VERIFICATION_SECOND_PERSON,on);}
/** Sets the rule nursing.handover_withdrawn_by_colleague (on at installation) for this hospital. */
 void handoverWithdrawnByColleague(boolean allowed)throws SQLException{rule(org.medicuria.workflowrules.WorkflowRule.NURSING_HANDOVER_WITHDRAWN_BY_COLLEAGUE,allowed);}
 private void rule(org.medicuria.workflowrules.WorkflowRule rule,boolean on)throws SQLException{
  // A rule that asks for a second person is switched off by two administrators (V1590): the second request is sent only when the first one waits.
  for(int n=0;n<2;n++){
   var admin=who(Set.of("clinical:workflow_rules"));
   try(Connection c=scoped(admin).open()){
    var o=org.medicuria.workflowrules.WorkflowRules.change(c,admin,UUID.randomUUID(),rule.key(),null,on,"HOSPITAL_POLICY",now);c.commit();
    if(!o.waiting())return;
   }
  }
 }
 CarePlanJdbc.Result publishByOther(UUID plan,long version){var b=who();return plans(b).publish(b,UUID.randomUUID(),plan,version,now);}
 static String content(String title){
  return "{\"title\":\""+title+"\",\"goals\":[{\"description\":\"synthetic goal\"}],\"activities\":[{\"description\":\"synthetic activity\",\"frequencyText\":\"synthetic\"}]}";
 }
 static Map<String,Object> contentMap(String title){return NursingJson.parseObject(content(title).getBytes(java.nio.charset.StandardCharsets.UTF_8));}
 static ShiftAuthority.Feed publishedFeed(Instant generated, ShiftAuthority.Shift... shifts){
  UUID reviewer=UUID.randomUUID();
  var rows=Arrays.stream(shifts).map(shift->Map.of("actor_id",shift.actorId().toString(),"shift_id",shift.shiftId().toString(),
   "approved_by",reviewer.toString(),"approved_at",generated.minusSeconds(10).toString(),"starts_at",shift.startsAt().toString(),"ends_at",shift.endsAt().toString())).toList();
  String body=NursingJson.canonical(Map.of("source",ShiftAuthority.Feed.SOURCE,"carriesPermissions",false,"generatedAt",generated.toString(),"validForSeconds",300,"withheld",List.of(),"shifts",rows));
  return new ShiftAuthority.Feed(()->body,Clock.fixed(generated,ZoneOffset.UTC),ShiftAuthority.Feed.DEFAULT_MAX_AGE);
 }
 static void refused(String code,Runnable r){var e=org.junit.jupiter.api.Assertions.assertThrows(NursingDb.Refused.class,r::run);org.junit.jupiter.api.Assertions.assertEquals(code,e.code());}
 NursingDb.Coding cat(String code){return new NursingDb.Coding(SYS,code,"Synthetic "+code);}
}
