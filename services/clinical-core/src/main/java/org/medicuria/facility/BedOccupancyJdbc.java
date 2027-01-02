package org.medicuria.facility;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.wardlist.WardObservationSettings;

/**
 * M04 ward / bed / occupancy authority on PostgreSQL: the cross-case, atomic bed booking that the encounter aggregate delegates to an external
 * authority. One active occupant per bed and one active bed per encounter are enforced by the database (partial unique indexes), beds are locked in
 * a fixed order so concurrent transfers cannot deadlock, every change writes the occupancy ledger and an outbox row in one transaction, and the
 * ledger is append-only (release sets the release columns once). Idempotent by command id. Scope comes only from the bound connection.
 */
public final class BedOccupancyJdbc {
 /** SQL condition: the patient of visit i was not merged into another record. Kept here because this file already reads the patient list. */
 static final String VISIT_PATIENT_NOT_MERGED="AND NOT EXISTS (SELECT 1 FROM patient_master_index p WHERE p.tenant_id=i.tenant_id AND p.patient_id=i.patient_id AND p.identity_status='MERGED') ";
 public static final class Refused extends RuntimeException {
  private final String code;
  public Refused(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public record Placement(UUID assignmentId,UUID bedId,UUID encounterId,UUID patientId,boolean replayed){}
 private static final Pattern CODE=Pattern.compile("^[A-Z0-9][A-Z0-9_-]{0,31}$");
 private static final Set<String> RELEASE_REASONS=Set.of("DISCHARGED","ASSIGNED_IN_ERROR","DECEASED");
 /** Never a release (V1321): a move gives the new bed in the same command, and a patient sent to another hospital has the outcome TRANSFERRED_OUT, which ends the medicines and the visit. */
 private static final Set<String> MOVES=Set.of("TRANSFERRED","BED_CHANGE");
 static final String NOT_A_RELEASE="transfer_is_not_a_release";
 @FunctionalInterface public interface Connections { Connection open() throws SQLException; }
 /**
  * Seam for the checks that depend on state OUTSIDE the occupancy tables (ward privilege, admission consent, the approved admission and proposed bed
  * in the encrypted case aggregate). It runs inside the placement transaction after the bed is locked and must throw {@link Refused} to veto.
  * {@link #NONE} keeps the historical behaviour (exclusivity only); see GatedPlacementGuard for the fail-closed implementation.
  */
 public interface PlacementGuard {
  enum Kind { ADMIT, TRANSFER }
  void check(Connection c,TrustedAccessContext a,Kind kind,UUID wardId,UUID bedId,UUID encounter,UUID patient) throws SQLException;
  PlacementGuard NONE=(c,a,k,w,b,e,p)->{};
 }
 private final Connections connections;
 private final PlacementGuard guard;
 public BedOccupancyJdbc(Connections connections){this(connections,PlacementGuard.NONE);}
 public BedOccupancyJdbc(Connections connections,PlacementGuard guard){this.connections=Objects.requireNonNull(connections);this.guard=Objects.requireNonNull(guard);}

 private DischargePaymentClearance billing=DischargePaymentClearance.UNCONFIGURED;
 /** Who answers for billing when a patient leaves the hospital's beds (V1231). Without it billing counts as not answering. */
 BedOccupancyJdbc dischargePayment(DischargePaymentClearance clearance){this.billing=Objects.requireNonNull(clearance);return this;}

 private org.medicuria.facility.api.StayEnding stay=org.medicuria.facility.api.StayEnding.NONE;
 /** What ends with the stay, in the same transaction: the medicine orders and the visit. */
 BedOccupancyJdbc stay(org.medicuria.facility.api.StayEnding ending){this.stay=Objects.requireNonNull(ending);return this;}

 private interface Work<T> { T run(Connection c) throws SQLException; }
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new Refused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(Refused r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new Refused(map(e));}
   catch(RuntimeException e){try{c.rollback();}catch(SQLException ignored){}throw e;}
  }catch(SQLException e){throw new Refused("unavailable");}
 }
 private static String map(SQLException e){
  String state=e.getSQLState()==null?"":e.getSQLState();
  String constraint=String.valueOf(e.getMessage());
  if(state.equals("23505")){
   if(constraint.contains("\"bed_one_active_occupant\""))return "bed_occupied";
   if(constraint.contains("\"encounter_one_active_bed\""))return "encounter_already_placed";
   return "conflict";
  }
  return switch(state){case "42501"->"forbidden";case "23514","23503","23502"->"constraint_violation";default->"unavailable";};
 }
 private static void need(TrustedAccessContext a,String capability){if(!a.capabilities().contains(capability))throw new Refused("permission_denied");}
 private static int exec(Connection c,String sql,Object... binds) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(5);
   for(int i=0;i<binds.length;i++){Object b=binds[i];if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));else s.setObject(i+1,b);}
   return s.executeUpdate();
  }
 }
 private void outbox(Connection c,TrustedAccessContext a,UUID bed,long revision,String type,UUID correlation) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'bed',?,?,?,1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),bed,revision,type,correlation);
 }

 public UUID createWard(TrustedAccessContext a,String code,String name,Instant now){return createWard(a,code,name,new WardSetupJdbc.Details(null,null,null),now);}
 /** A new ward with its optional floor, wing and number (V482); the round frequency is set only through a confirmed proposal. */
 public UUID createWard(TrustedAccessContext a,String code,String name,WardSetupJdbc.Details details,Instant now){
  need(a,"bed:manage");
  if(code==null||!CODE.matcher(code).matches()||name==null||name.isBlank()||name.length()>120||details==null)throw new Refused("invalid_input");
  UUID id=UUID.randomUUID();
  if(details.floor()==null&&details.wing()==null&&details.wardNumber()==null)
   return tx(c->{exec(c,"INSERT INTO ward_units (tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at) VALUES (?,?,?,?,?,'ACTIVE',1,?)",a.tenantId(),a.facilityId(),id,code,name.strip(),now);FacilityAudit.done(c,a,null,"M04","ward.created",id);return id;});
  return tx(c->{exec(c,"INSERT INTO ward_units (tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at,floor_label,wing_label,ward_number) VALUES (?,?,?,?,?,'ACTIVE',1,?,?,?,?)",
   a.tenantId(),a.facilityId(),id,code,name.strip(),now,details.floor(),details.wing(),details.wardNumber());FacilityAudit.done(c,a,null,"M04","ward.created",id);return id;});
 }
 public UUID addBed(TrustedAccessContext a,UUID ward,String code,Instant now){
  need(a,"bed:manage");
  if(code==null||!CODE.matcher(code).matches())throw new Refused("invalid_input");
  UUID id=UUID.randomUUID();
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT status FROM ward_units WHERE ward_id=? FOR UPDATE")){
    s.setQueryTimeout(5);s.setObject(1,ward);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");if(!"ACTIVE".equals(r.getString(1)))throw new Refused("ward_closed");}
   }
   exec(c,"INSERT INTO ward_beds (tenant_id,facility_id,bed_id,ward_id,bed_code,status,revision,created_at) VALUES (?,?,?,?,?,'IN_SERVICE',1,?)",a.tenantId(),a.facilityId(),id,ward,code,now);
   FacilityAudit.done(c,a,null,"M04","bed.created",id);
   return id;
  });
 }

 private record Bed(String status,long revision,String wardStatus,UUID wardId){}
 private Bed lockBed(Connection c,UUID bed) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT b.status,b.revision,w.status,b.ward_id FROM ward_beds b JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id WHERE b.bed_id=? FOR UPDATE OF b")){
   s.setQueryTimeout(5);s.setObject(1,bed);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");return new Bed(r.getString(1),r.getLong(2),r.getString(3),r.getObject(4,UUID.class));}
  }
 }
 private boolean occupied(Connection c,UUID bed) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM bed_assignments WHERE bed_id=? AND released_at IS NULL")){s.setQueryTimeout(5);s.setObject(1,bed);try(ResultSet r=s.executeQuery()){return r.next();}}
 }
 private void bump(Connection c,UUID bed,long expected,String status) throws SQLException {
  if(exec(c,"UPDATE ward_beds SET revision=?,status=? WHERE bed_id=? AND revision=?",expected+1,status,bed,expected)!=1)throw new Refused("conflict");
 }
 private void checkPatient(Connection c,UUID patient) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT identity_status FROM patient_master_index WHERE patient_id=?")){
   s.setQueryTimeout(5);s.setObject(1,patient);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");if("MERGED".equals(r.getString(1)))throw new Refused("patient_merged");}
  }
 }
 /** Earlier placement made by this command id, or null. A reused id with another effect is refused. */
 private Placement replay(Connection c,UUID command,UUID bed,UUID encounter,UUID patient) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT assignment_id,bed_id,encounter_id,patient_id FROM bed_assignments WHERE command_id=?")){
   s.setQueryTimeout(5);s.setObject(1,command);
   try(ResultSet r=s.executeQuery()){
    if(!r.next())return null;
    if(!bed.equals(r.getObject(2,UUID.class))||!encounter.equals(r.getObject(3,UUID.class))||!patient.equals(r.getObject(4,UUID.class)))throw new Refused("command_id_reused");
    return new Placement(r.getObject(1,UUID.class),bed,encounter,patient,true);
   }
  }
 }
 /** A bed's current markers (V481): cleaning, isolation, cohort rule, acuity and expected discharge; revision 0 means none was ever set. */
 private record Marks(long revision,String cleaning,String isolation,String cohort,String acuity,java.sql.Date expectedDischarge){}
 private Marks marks(Connection c,UUID bed) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT revision,cleaning,isolation,cohort,acuity,expected_discharge FROM ward_bed_markers WHERE bed_id=? ORDER BY revision DESC LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,bed);
   try(ResultSet r=s.executeQuery()){return r.next()?new Marks(r.getLong(1),r.getString(2),r.getString(3),r.getString(4),r.getString(5),r.getDate(6)):new Marks(0,"CLEAN","NONE","ANY","STANDARD",null);}
  }
 }
 /** Appends the next revision of the bed's markers. The bed row is already locked by the caller, so no other writer can take the same revision. */
 private void mark(Connection c,TrustedAccessContext a,UUID bed,Marks old,String cleaning,String isolation,String acuity,java.sql.Date expectedDischarge,UUID command,Instant now) throws SQLException {
  exec(c,"INSERT INTO ward_bed_markers (tenant_id,facility_id,bed_id,revision,cleaning,isolation,cohort,acuity,expected_discharge,changed_at,changed_by) VALUES (?,?,?,?,?,?,?,?,?::date,?,?)",
   a.tenantId(),a.facilityId(),bed,old.revision()+1,cleaning,isolation,old.cohort(),acuity,expectedDischarge==null?null:expectedDischarge.toString(),now,a.actorId());
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,'bed_markers',?,?,'bed.markers_changed',1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),bed,old.revision()+1,command);
 }
 /**
  * The patient has left this bed (14-wards-maternity: "A freed bed shows as To clean"). It is marked to clean, and the marks that belonged to the
  * patient (isolation, acuity, expected discharge) are taken off so that they do not wrongly follow the next one. The bed's own cohort rule stays.
  */
 private Marks freed(Connection c,TrustedAccessContext a,UUID bed,UUID command,Instant now) throws SQLException {
  Marks old=marks(c,bed);
  mark(c,a,bed,old,"DIRTY","NONE","STANDARD",null,command,now);
  return old;
 }
 /**
  * Puts a patient in a bed. The bed is locked first, so two people cannot fill it at once. Then: ward open, bed in service, the placement guard, bed
  * free, and bed clean where the hospital asks for it. Assignment, event and audit are one transaction.
  */
 private Placement place(Connection c,TrustedAccessContext a,UUID command,UUID bed,UUID encounter,UUID patient,Instant now,PlacementGuard.Kind kind) throws SQLException {
  Placement done=replay(c,command,bed,encounter,patient);if(done!=null)return done;
  Bed b=lockBed(c,bed);
  if(!"ACTIVE".equals(b.wardStatus()))throw new Refused("ward_closed");
  if(!"IN_SERVICE".equals(b.status()))throw new Refused("bed_out_of_service");
  checkPatient(c,patient);
  guard.check(c,a,kind,b.wardId(),bed,encounter,patient);
  if(occupied(c,bed))throw new Refused("bed_occupied");
  // Ward setting "A bed is cleaned before it is used again" (m04.wards.cleanBeforeReuse, on at installation).
  if(!"CLEAN".equals(marks(c,bed).cleaning())&&WardObservationSettings.cleanBeforeReuse(c,a))throw new Refused("bed_not_clean");
  UUID id=UUID.randomUUID();
  exec(c,"INSERT INTO bed_assignments (tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES (?,?,?,?,?,?,?,?,?)",
   a.tenantId(),a.facilityId(),id,command,bed,encounter,patient,now,a.actorId());
  bump(c,bed,b.revision(),"IN_SERVICE");
  outbox(c,a,bed,b.revision()+1,"bed.assigned",command);
  FacilityAudit.done(c,a,patient,"M04",kind==PlacementGuard.Kind.TRANSFER?"bed.transferred":"bed.assigned",command);
  return new Placement(id,bed,encounter,patient,false);
 }

 /** Places an admitted encounter in a bed. The caller is responsible for the encounter's admission approval (encounter aggregate); this authority guarantees exclusivity. */
 public Placement assign(TrustedAccessContext a,UUID command,UUID bed,UUID encounter,UUID patient,Instant now){
  need(a,"bed:assign");
  return tx(c->place(c,a,command,bed,encounter,patient,now,PlacementGuard.Kind.ADMIT));
 }

 /**
  * The same placement on a transaction that somebody else opened and will commit: a woman admitted in labour is given her bed in the transaction
  * that starts her labour ({@link LabourBedPlacement}). The owner of the transaction has checked the right of the person; every check of a
  * placement runs, and a {@link Refused} is thrown before anything is written.
  */
 Placement placeWithin(Connection c,TrustedAccessContext a,UUID command,UUID bed,UUID encounter,UUID patient,Instant now) throws SQLException {
  return place(c,a,command,bed,encounter,patient,now,PlacementGuard.Kind.ADMIT);
 }

 /** Ends the assignment. When the caller already holds the lock on the bed, the caller also writes the bed's revision and event. */
 private UUID releaseRow(Connection c,TrustedAccessContext a,UUID command,UUID assignment,String reason,Instant now,boolean lockedBedAlready) throws SQLException {
  UUID bed;UUID patient;
  try(PreparedStatement s=c.prepareStatement("SELECT bed_id,released_at,patient_id FROM bed_assignments WHERE assignment_id=?")){
   s.setQueryTimeout(5);s.setObject(1,assignment);
   try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");if(r.getTimestamp(2)!=null)throw new Refused("already_released");bed=r.getObject(1,UUID.class);patient=r.getObject(3,UUID.class);}
  }
  Bed b=lockedBedAlready?null:lockBed(c,bed);
  if(exec(c,"UPDATE bed_assignments SET release_command_id=?,released_at=?,released_by=?,release_reason=? WHERE assignment_id=? AND released_at IS NULL",command,now,a.actorId(),reason,assignment)!=1)throw new Refused("already_released");
  if(b!=null){bump(c,bed,b.revision(),b.status());outbox(c,a,bed,b.revision()+1,"bed.released",command);freed(c,a,bed,command,now);}
  FacilityAudit.done(c,a,patient,"M04","bed.released",command);
  return bed;
 }
 /** Package-private: used by the ADT outcome workflow, inside ITS transaction on the same scoped connection, to end the encounter's active stay (if any). */
 boolean releaseEncounterStay(Connection c,TrustedAccessContext a,UUID command,UUID encounter,String reason,Instant now) throws SQLException {
  UUID assignment;
  try(PreparedStatement s=c.prepareStatement("SELECT assignment_id FROM bed_assignments WHERE encounter_id=? AND released_at IS NULL")){
   s.setQueryTimeout(5);s.setObject(1,encounter);
   try(ResultSet r=s.executeQuery()){if(!r.next())return false;assignment=r.getObject(1,UUID.class);}
  }
  releaseRow(c,a,command,assignment,reason,now,false);return true;
 }
 /** Releases a stay (discharge, error, etc.). Replaying the same release command is a no-op that returns the same result. */
 public boolean release(TrustedAccessContext a,UUID command,UUID assignment,String reason,Instant now){return release(a,command,assignment,reason,null,now);}
 /** As above. A patient who leaves (DISCHARGED, or in error although care was recorded) waits for the cashier unless {@code without} gives a ground that is allowed. */
 boolean release(TrustedAccessContext a,UUID command,UUID assignment,String reason,DischargePaymentCheck.Without without,Instant now){
  need(a,"bed:assign");
  if(reason!=null&&MOVES.contains(reason))throw new Refused(NOT_A_RELEASE);
  if(reason==null||!RELEASE_REASONS.contains(reason))throw new Refused("invalid_reason");
  DischargePaymentCheck.Decision payment=leaving(a,assignment,reason,without);
  UUID[] ended={null};
  boolean replay=tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT assignment_id FROM bed_assignments WHERE release_command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){if(!assignment.equals(r.getObject(1,UUID.class)))throw new Refused("command_id_reused");return true;}}
   }
   UUID[] visit=visitOf(c,assignment);
   if("DISCHARGED".equals(reason)&&visit!=null)discharged(c,a,visit[1]);
   if(payment!=null)DischargePaymentCheck.record(c,a,command,payment,now);
   releaseRow(c,a,command,assignment,reason,now,false);
   // Placed by mistake: the visit it came from goes on.
   if(visit!=null&&Set.of("DISCHARGED","DECEASED").contains(reason)){
    stay.stopMedicines(c,a,command,visit[0],visit[1],"DECEASED".equals(reason),now);
    stay.closeVisit(c,a,command,visit[0],visit[1],now);
    ended[0]=visit[0];
   }
   return false;
  });
  if(ended[0]!=null)stay.afterCommit(a,ended[0]);
  return replay;
 }
 private static UUID[] visitOf(Connection c,UUID assignment)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT patient_id,encounter_id FROM bed_assignments WHERE assignment_id=? AND released_at IS NULL")){
   s.setQueryTimeout(5);s.setObject(1,assignment);
   try(ResultSet r=s.executeQuery()){return r.next()?new UUID[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class)}:null;}
  }
 }
 /** "Discharged" needs the doctor's signed discharge or a confirmed outcome: a visit that is known and still open is refused. */
 private static void discharged(Connection c,TrustedAccessContext a,UUID encounter)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM encounter_worklist_index i WHERE i.tenant_id=? AND i.facility_id=? AND i.encounter_id=? AND i.stage<>'DISCHARGED' "
    +"AND NOT EXISTS (SELECT 1 FROM encounter_outcomes o WHERE o.tenant_id=i.tenant_id AND o.facility_id=i.facility_id AND o.encounter_id=i.encounter_id AND o.status='CONFIRMED')")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,encounter);
   try(ResultSet r=s.executeQuery()){if(r.next())throw new Refused("discharge_not_authorized");}
  }
 }

 /** What billing says about the patient in this bed; null when nothing has to be asked (the rule is off, a recorded death, a placement in error without care, or the stay is unknown or already ended, which the release itself answers). */
 private DischargePaymentCheck.Decision leaving(TrustedAccessContext a,UUID assignment,String reason,DischargePaymentCheck.Without without){
  UUID[] stay=tx(c->{
   if(!DischargePaymentCheck.applies(c,a))return new UUID[0];
   try(PreparedStatement s=c.prepareStatement("SELECT x.patient_id,x.encounter_id,"+DischargePaymentCheck.care("x")+",bed_stay_death_recorded(x.tenant_id,x.facility_id,x.encounter_id) FROM bed_assignments x WHERE x.assignment_id=? AND x.released_at IS NULL")){
    s.setQueryTimeout(5);s.setObject(1,assignment);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())return new UUID[0];
     if("DECEASED".equals(reason)){if(!r.getBoolean(4))throw new Refused(DischargePaymentCheck.DEATH_MISSING);return new UUID[0];}
     if("ASSIGNED_IN_ERROR".equals(reason)&&!r.getBoolean(3))return new UUID[0];
     return new UUID[]{r.getObject(1,UUID.class),r.getObject(2,UUID.class)};
    }
   }
  });
  return stay.length==0?null:DischargePaymentCheck.decide(billing,a,stay[0],stay[1],false,without);
 }

 /** Atomic move of an encounter's active stay to another bed: either both the release and the new placement commit or neither. */
 public Placement transfer(TrustedAccessContext a,UUID command,UUID encounter,UUID toBed,String reason,Instant now){
  need(a,"bed:assign");
  if(reason==null||!MOVES.contains(reason))throw new Refused("invalid_reason");
  return tx(c->{
   try(PreparedStatement q=c.prepareStatement("SELECT assignment_id,bed_id,encounter_id,patient_id FROM bed_assignments WHERE command_id=?")){
    q.setQueryTimeout(5);q.setObject(1,command);
    try(ResultSet rr=q.executeQuery()){if(rr.next()){
     if(!toBed.equals(rr.getObject(2,UUID.class))||!encounter.equals(rr.getObject(3,UUID.class)))throw new Refused("command_id_reused");
     return new Placement(rr.getObject(1,UUID.class),toBed,encounter,rr.getObject(4,UUID.class),true);}}
   }
   UUID patient;UUID current;UUID fromBed;
   try(PreparedStatement s=c.prepareStatement("SELECT assignment_id,bed_id,patient_id FROM bed_assignments WHERE encounter_id=? AND released_at IS NULL")){
    s.setQueryTimeout(5);s.setObject(1,encounter);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new Refused("not_placed");
     current=r.getObject(1,UUID.class);fromBed=r.getObject(2,UUID.class);patient=r.getObject(3,UUID.class);
    }
   }
   if(fromBed.equals(toBed))throw new Refused("same_bed");
   // Fixed lock order (by bed id) so two opposite transfers cannot deadlock; place() re-locks the target, which is idempotent inside one transaction.
   List<UUID> order=new ArrayList<>(List.of(fromBed,toBed));Collections.sort(order);
   for(UUID bed:order)lockBed(c,bed);
   Bed from=lockBed(c,fromBed);
   if(exec(c,"UPDATE bed_assignments SET release_command_id=?,released_at=?,released_by=?,release_reason=? WHERE assignment_id=? AND released_at IS NULL",command,now,a.actorId(),reason,current)!=1)throw new Refused("already_released");
   bump(c,fromBed,from.revision(),from.status());outbox(c,a,fromBed,from.revision()+1,"bed.released",command);
   Marks carried=freed(c,a,fromBed,command,now);
   Placement placed=place(c,a,command,toBed,encounter,patient,now,PlacementGuard.Kind.TRANSFER);
   // The precautions, acuity and expected discharge belong to the patient: they move to the new bed with the patient.
   if(!"NONE".equals(carried.isolation())||!"STANDARD".equals(carried.acuity())||carried.expectedDischarge()!=null){
    Marks to=marks(c,toBed);
    mark(c,a,toBed,to,to.cleaning(),"NONE".equals(carried.isolation())?to.isolation():carried.isolation(),carried.acuity(),carried.expectedDischarge(),command,now);
   }
   return placed;
  });
 }

 /** Takes a bed out of (or back into) service. Refused while occupied, so a patient is never left in an unusable bed silently. */
 public long setBedService(TrustedAccessContext a,UUID bed,long expectedRevision,boolean inService){
  need(a,"bed:manage");
  return tx(c->{
   Bed b=lockBed(c,bed);
   if(b.revision()!=expectedRevision)throw new Refused("stale_revision");
   if(!inService&&occupied(c,bed))throw new Refused("bed_occupied");
   String next=inService?"IN_SERVICE":"OUT_OF_SERVICE";
   if(next.equals(b.status()))throw new Refused("no_change");
   bump(c,bed,b.revision(),next);
   outbox(c,a,bed,b.revision()+1,inService?"bed.in_service":"bed.out_of_service",UUID.randomUUID());
   FacilityAudit.done(c,a,null,"M04",inService?"bed.in_service":"bed.out_of_service",bed);
   return b.revision()+1;
  });
 }

 /** The approved ward setting "Hours between nursing rounds", or null when none is approved or it cannot be read (a board read never depends on it). */
 Integer approvedRoundHours(TrustedAccessContext a){
  need(a,"bed:read");
  try{return tx(c->WardObservationSettings.approvedRoundHours(c,a));}catch(Refused r){return null;}
 }

 /** Ward setting "A bed is cleaned before it is used again", for the board: false when it cannot be read, so no bed is marked then; placement itself still checks. */
 boolean cleanBeforeReuse(TrustedAccessContext a){
  need(a,"bed:read");
  try{return tx(c->WardObservationSettings.cleanBeforeReuse(c,a));}catch(Refused r){return false;}
 }

 /** The same as {@link #placementOf}, with the nurses whose running shift covers the bed or its whole ward. A nurse the staff register does not name has a null name; the whole
  *  list is null when it could not be read, so the place of the patient never depends on it. */
 public Map<String,Object> placementWithNurses(TrustedAccessContext a,UUID encounter,Instant now){
  var out=new LinkedHashMap<>(placementOf(a,encounter));
  UUID patient=UUID.fromString((String)out.get("patientId"));
  List<Map<String,Object>> inCharge=null;
  try{inCharge=tx(c->{
   var nurses=NurseShiftAssignmentJdbc.onDutyFor(c,a.tenantId(),a.facilityId(),patient,now,12);
   var names=org.medicuria.facility.api.PractitionerReads.names(c,nurses);
   List<Map<String,Object>> rows=new ArrayList<>();
   for(UUID n:nurses){Map<String,Object> m=new LinkedHashMap<>();m.put("staffId",n.toString());m.put("name",names.get(n));rows.add(m);}
   return rows;
  });}catch(Refused unread){/* null: not known */}
  out.put("nursesInCharge",inCharge);
  return out;
 }

 /** Where the patient of this visit lies now. Needs bed:read. */
 public Map<String,Object> placementOf(TrustedAccessContext a,UUID encounter){
  need(a,"bed:read");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT x.assignment_id,x.bed_id,x.patient_id,x.assigned_at,w.ward_code,b.bed_code,b.ward_id FROM bed_assignments x JOIN ward_beds b ON b.tenant_id=x.tenant_id AND b.facility_id=x.facility_id AND b.bed_id=x.bed_id JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id WHERE x.encounter_id=? AND x.released_at IS NULL")){
    s.setQueryTimeout(5);s.setObject(1,encounter);
    try(ResultSet r=s.executeQuery()){
     if(!r.next())throw new Refused("not_found");
     Map<String,Object> m=new LinkedHashMap<>();m.put("assignmentId",r.getString(1));m.put("bedId",r.getString(2));m.put("patientId",r.getString(3));m.put("assignedAt",r.getTimestamp(4).toInstant().toString());m.put("ward",r.getString(5));m.put("bed",r.getString(6));m.put("wardId",r.getString(7));return m;
    }
   }
  });
 }

 /** An admission that is approved and whose patient has not been given a bed yet: patientId and waiting:true. Anything else is not_found. */
 public Map<String,Object> waitingForBed(TrustedAccessContext a,UUID encounter){
  need(a,"bed:read");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT i.patient_id FROM encounter_worklist_index i WHERE i.tenant_id=? AND i.facility_id=? AND i.encounter_id=? AND i.stage='ACTIVE' AND NOT i.admission_awaiting_approval "
     +"AND EXISTS (SELECT 1 FROM admission_request_details d WHERE d.tenant_id=i.tenant_id AND d.facility_id=i.facility_id AND d.encounter_id=i.encounter_id) "
     +"AND NOT EXISTS (SELECT 1 FROM bed_assignments b WHERE b.tenant_id=i.tenant_id AND b.facility_id=i.facility_id AND b.encounter_id=i.encounter_id AND (b.released_at IS NULL OR b.release_reason<>'ASSIGNED_IN_ERROR')) "
     +"AND NOT EXISTS (SELECT 1 FROM encounter_outcomes o WHERE o.tenant_id=i.tenant_id AND o.facility_id=i.facility_id AND o.encounter_id=i.encounter_id AND o.status='CONFIRMED')")){
    s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,encounter);
    try(ResultSet r=s.executeQuery()){if(!r.next())throw new Refused("not_found");Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",r.getString(1));m.put("waiting",true);return m;}
   }
  });
 }

 record ProjectionBacklog(long pending,Instant oldestAt,Instant lastAppliedAt){}
 /** Committed bed changes of this facility that bed_state_projection has not applied (R152 lets the runtime role read these bed event columns, never payloads). */
 ProjectionBacklog projectionBacklog(TrustedAccessContext a){
  need(a,"bed:read");
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT count(*),min(o.created_at),(SELECT max(updated_at) FROM bed_state_projection) FROM ward_beds b "
     +"LEFT JOIN bed_state_projection p ON p.tenant_id=b.tenant_id AND p.facility_id=b.facility_id AND p.bed_id=b.bed_id "
     +"JOIN clinical_outbox o ON o.tenant_id=b.tenant_id AND o.facility_id=b.facility_id AND o.aggregate_type='bed' AND o.aggregate_id=b.bed_id AND o.aggregate_revision>COALESCE(p.last_revision,0) "
     +"WHERE b.revision>COALESCE(p.last_revision,0)")){
    s.setQueryTimeout(5);
    try(ResultSet r=s.executeQuery()){
     r.next();Timestamp oldest=r.getTimestamp(2),applied=r.getTimestamp(3);
     return new ProjectionBacklog(r.getLong(1),oldest==null?null:oldest.toInstant(),applied==null?null:applied.toInstant());
    }
   }
  });
 }

 /** Beds of one ward with status, revision and the active occupant (if any): the data of a bed board. */
 public List<Map<String,Object>> bedsOfWard(TrustedAccessContext a,UUID ward){
  need(a,"bed:read");
  return tx(c->{
   try(PreparedStatement w=c.prepareStatement("SELECT 1 FROM ward_units WHERE ward_id=?")){w.setQueryTimeout(5);w.setObject(1,ward);try(ResultSet r=w.executeQuery()){if(!r.next())throw new Refused("not_found");}}
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT b.bed_id,b.bed_code,b.status,b.revision,x.assignment_id,x.encounter_id,x.patient_id,x.assigned_at FROM ward_beds b LEFT JOIN bed_assignments x ON x.tenant_id=b.tenant_id AND x.facility_id=b.facility_id AND x.bed_id=b.bed_id AND x.released_at IS NULL WHERE b.ward_id=? ORDER BY b.bed_code")){
    s.setQueryTimeout(5);s.setObject(1,ward);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     Map<String,Object> m=new LinkedHashMap<>();m.put("bedId",r.getString(1));m.put("bed",r.getString(2));m.put("status",r.getString(3));m.put("revision",r.getLong(4));
     m.put("assignmentId",r.getString(5));m.put("encounterId",r.getString(6));m.put("patientId",r.getString(7));m.put("assignedAt",r.getTimestamp(8)==null?null:r.getTimestamp(8).toInstant().toString());out.add(m);
    }}
   }
   return out;
  });
 }

 /** Occupancy per active ward: beds in service, occupied, reserved for a visit, and free. A reserved bed is not free. */
 public List<Map<String,Object>> occupancy(TrustedAccessContext a){
  need(a,"bed:read");
  return tx(c->{
   List<Map<String,Object>> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT w.ward_id,w.ward_code,w.ward_name,count(b.bed_id) FILTER (WHERE b.status='IN_SERVICE'),count(b.bed_id) FILTER (WHERE b.status='OUT_OF_SERVICE'),count(x.assignment_id),w.revision,w.ward_number,w.floor_label,w.wing_label,w.round_frequency_hours,"+WardBoardJdbc.BEDS_HELD+" FROM ward_units w LEFT JOIN ward_beds b ON b.tenant_id=w.tenant_id AND b.facility_id=w.facility_id AND b.ward_id=w.ward_id LEFT JOIN bed_assignments x ON x.tenant_id=b.tenant_id AND x.facility_id=b.facility_id AND x.bed_id=b.bed_id AND x.released_at IS NULL WHERE w.status='ACTIVE' GROUP BY w.ward_id,w.ward_code,w.ward_name,w.revision,w.ward_number,w.floor_label,w.wing_label,w.round_frequency_hours ORDER BY w.ward_code")){
    s.setQueryTimeout(5);
    try(ResultSet r=s.executeQuery()){while(r.next()){
     long inService=r.getLong(4),oos=r.getLong(5),occ=r.getLong(6),held=r.getLong(12);
     Map<String,Object> m=new LinkedHashMap<>();m.put("wardId",r.getString(1));m.put("ward",r.getString(2));m.put("name",r.getString(3));
     m.put("bedsInService",inService);m.put("bedsOutOfService",oos);m.put("occupied",occ);m.put("reserved",held);m.put("free",Math.max(0,inService-occ-held));
     // V482 ward setup: null when not set up; the round frequency is the approved one only.
     m.put("revision",r.getLong(7));m.put("wardNumber",r.getString(8));m.put("floor",r.getString(9));m.put("wing",r.getString(10));
     int h=r.getInt(11);m.put("roundingHours",r.wasNull()?null:h);out.add(m);
    }}
   }
   return out;
  });
 }
}
