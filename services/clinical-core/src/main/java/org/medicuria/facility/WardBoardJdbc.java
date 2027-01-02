package org.medicuria.facility;

import java.sql.*;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.medicuria.facility.api.StayChecks;
import org.medicuria.security.TrustedAccessContext;

/**
 * M04 ward rounds and bed status markers on PostgreSQL (V481, R481). Audit findings PA-02 and PA-09: the bed board recorded rounds and
 * markers that no server stored.
 * <ul>
 *  <li>A round is appended for the patient who ACTIVELY occupies the bed at that moment: the patient, encounter and assignment are read from
 *  bed_assignments in the same transaction, never taken from the caller. The caller names the stay it showed: when the bed now holds somebody
 *  else the round is refused, so it never goes into the next patient's record. Idempotent by command id; a reused id with another bed is refused.</li>
 *  <li>Bed markers are an append-only history; the caller states the revision it saw and a concurrent change fails as "conflict".</li>
 * </ul>
 * Every write adds an outbox row in the same transaction. Scope (tenant, facility, actor) comes only from the bound connection and RLS.
 */
public final class WardBoardJdbc {
 public static final Set<String> ROUND_TYPES=Set.of("NURSING_HOURLY","SHIFT_SAFETY","PHYSICIAN_ROUND","MULTIDISCIPLINARY");
 public static final Set<String> CLEANING=Set.of("CLEAN","DIRTY","IN_PROGRESS");
 public static final Set<String> ISOLATION=Set.of("NONE","CONTACT","DROPLET","AIRBORNE");
 public static final Set<String> COHORT=Set.of("ANY","F","M");
 public static final Set<String> ACUITY=Set.of("STANDARD","HIGH","CRITICAL");
 /** The bedside checks, in the order of the panel. */
 public static final List<String> CHECKS=List.of("checkPain","checkPosition","checkToileting","checkPossessions","checkIvSite","checkSkinFalls");

 /** encounter: the stay the page showed when the round was written; null from a page of an older version, which does not send it. checks: true done, false not done, null not asked (V1701). */
 public record Round(UUID command,UUID bed,UUID encounter,String type,Boolean[] checks,Integer pain,Integer news2,boolean escalation,String note){
  public Round(UUID command,UUID bed,String type,Boolean[] checks,Integer pain,Integer news2,boolean escalation,String note){this(command,bed,null,type,checks,pain,news2,escalation,note);}
 }
 public record Markers(long expectedRevision,String cleaning,String isolation,String cohort,String acuity,LocalDate expectedDischarge){}
 public record Recorded(UUID roundId,boolean replayed){}

 private final BedOccupancyJdbc.Connections connections;
 private final StayChecks checks;
 public WardBoardJdbc(BedOccupancyJdbc.Connections connections){this(connections,StayChecks.NONE);}
 /** @param checks when nursing last recorded a check of the ward round for a stay; it counts as a round */
 public WardBoardJdbc(BedOccupancyJdbc.Connections connections,StayChecks checks){this.connections=Objects.requireNonNull(connections);this.checks=Objects.requireNonNull(checks);}

 private interface Work<T> { T run(Connection c) throws SQLException; }
 private <T> T tx(Work<T> work){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new BedOccupancyJdbc.Refused("unavailable");
   try{T out=work.run(c);c.commit();return out;}
   catch(BedOccupancyJdbc.Refused r){try{c.rollback();}catch(SQLException ignored){}throw r;}
   catch(SQLException e){try{c.rollback();}catch(SQLException ignored){}throw new BedOccupancyJdbc.Refused(map(e));}
  }catch(SQLException e){throw new BedOccupancyJdbc.Refused("unavailable");}
 }
 private static String map(SQLException e){
  String state=e.getSQLState()==null?"":e.getSQLState();
  return switch(state){case "23505"->"conflict";case "42501"->"permission_denied";case "23514","23503","23502"->"invalid_input";default->"unavailable";};
 }
 private static void need(TrustedAccessContext a,String... any){
  for(String c:any)if(a.capabilities().contains(c))return;
  throw new BedOccupancyJdbc.Refused("permission_denied");
 }
 private static PreparedStatement prepare(Connection c,String sql,Object... binds) throws SQLException {
  PreparedStatement s=c.prepareStatement(sql);
  s.setQueryTimeout(5);
  for(int i=0;i<binds.length;i++){Object b=binds[i];
   if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));
   else if(b instanceof LocalDate d)s.setObject(i+1,d);
   else if(b==null)s.setNull(i+1,Types.NULL);
   else s.setObject(i+1,b);}
  return s;
 }
 private static int exec(Connection c,String sql,Object... binds) throws SQLException {
  try(PreparedStatement s=prepare(c,sql,binds)){return s.executeUpdate();}
 }
 private static void outbox(Connection c,TrustedAccessContext a,String type,UUID aggregate,long revision,String event,UUID correlation) throws SQLException {
  exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,'{}'::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),type,aggregate,revision,event,correlation);
 }
 private static void requireWard(Connection c,UUID ward) throws SQLException {
  try(PreparedStatement s=prepare(c,"SELECT 1 FROM ward_units WHERE ward_id=?",ward);ResultSet r=s.executeQuery()){if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");}
 }
 /** Validates the bedside values; the database repeats the rule that a check not done or not asked, or a raised score needs a note. */
 public static void validate(Round r){
  if(r==null||r.command()==null||r.bed()==null||!ROUND_TYPES.contains(r.type())||r.checks()==null||r.checks().length!=CHECKS.size())throw new BedOccupancyJdbc.Refused("invalid_input");
  if(r.pain()!=null&&(r.pain()<0||r.pain()>10))throw new BedOccupancyJdbc.Refused("invalid_input");
  if(r.news2()!=null&&(r.news2()<0||r.news2()>20))throw new BedOccupancyJdbc.Refused("invalid_input");
  String note=r.note()==null?"":r.note().strip();
  if(note.length()>1000||note.chars().anyMatch(ch->ch<0x20&&ch!='\n'))throw new BedOccupancyJdbc.Refused("invalid_input");
  boolean allChecked=true;for(Boolean b:r.checks())allChecked&=Boolean.TRUE.equals(b);
  boolean raised=(r.pain()!=null&&r.pain()>=7)||(r.news2()!=null&&r.news2()>=5);
  if((!allChecked||raised)&&note.length()<5)throw new BedOccupancyJdbc.Refused("note_required");
 }

 /** Records a round at a bed of this ward for its current occupant. Needs bed:read plus observation.write (bedside documentation). */
 public Recorded recordRound(TrustedAccessContext a,UUID ward,Round round,Instant now){
  need(a,"bed:read");need(a,"observation.write");
  validate(round);
  return tx(c->{
   try(PreparedStatement s=prepare(c,"SELECT round_id,bed_id,encounter_id FROM ward_rounds WHERE command_id=?",round.command());ResultSet r=s.executeQuery()){
    if(r.next()){if(!round.bed().equals(r.getObject(2,UUID.class))||round.encounter()!=null&&!round.encounter().equals(r.getObject(3,UUID.class)))throw new BedOccupancyJdbc.Refused("command_id_reused");return new Recorded(r.getObject(1,UUID.class),true);}
   }
   UUID assignment,patient,encounter;
   try(PreparedStatement s=prepare(c,"SELECT x.assignment_id,x.patient_id,x.encounter_id,w.status FROM ward_beds b JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id "+
     "LEFT JOIN bed_assignments x ON x.tenant_id=b.tenant_id AND x.facility_id=b.facility_id AND x.bed_id=b.bed_id AND x.released_at IS NULL WHERE b.bed_id=? AND b.ward_id=?",round.bed(),ward);ResultSet r=s.executeQuery()){
    if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");
    if(!"ACTIVE".equals(r.getString(4)))throw new BedOccupancyJdbc.Refused("ward_closed");
    if(r.getObject(1)==null)throw new BedOccupancyJdbc.Refused("not_placed");
    assignment=r.getObject(1,UUID.class);patient=r.getObject(2,UUID.class);encounter=r.getObject(3,UUID.class);
   }
   // PATIENT SAFETY: the patient the page showed has left this bed and somebody else is in it now.
   if(round.encounter()!=null&&!round.encounter().equals(encounter))throw new BedOccupancyJdbc.Refused("bed_occupant_changed");
   UUID id=UUID.randomUUID();Boolean[] k=round.checks();
   exec(c,"INSERT INTO ward_rounds (tenant_id,facility_id,round_id,command_id,ward_id,bed_id,assignment_id,patient_id,encounter_id,round_type,check_pain,check_position,check_toileting,check_possessions,check_iv_site,check_skin_falls,pain_score,news2_score,escalation_needed,note,recorded_at,recorded_by) "+
     "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,round.command(),ward,round.bed(),assignment,patient,encounter,round.type(),k[0],k[1],k[2],k[3],k[4],k[5],
    round.pain()==null?null:round.pain().shortValue(),round.news2()==null?null:round.news2().shortValue(),round.escalation(),round.note()==null?"":round.note().strip(),now,a.actorId());
   outbox(c,a,"ward_round",id,1,"ward.round_recorded",round.command());
   return new Recorded(id,false);
  });
 }

 /** The latest rounds of one stay, in whichever ward they were made (newest first, at most 100): on a busy ward a patient's older notes are not among the ward's latest. */
 public List<Map<String,Object>> roundsOfStay(TrustedAccessContext a,UUID encounter){
  need(a,"bed:read");
  return tx(c->rounds(c,"r.encounter_id",encounter));
 }

 /** The latest rounds of a ward (newest first, at most 100). */
 public List<Map<String,Object>> rounds(TrustedAccessContext a,UUID ward){
  need(a,"bed:read");
  return tx(c->{
   requireWard(c,ward);
   return rounds(c,"r.ward_id",ward);
  });
 }
 private static List<Map<String,Object>> rounds(Connection c,String column,UUID value) throws SQLException {
  List<Map<String,Object>> out=new ArrayList<>();
  try(PreparedStatement s=prepare(c,"SELECT r.round_id,r.ward_id,r.bed_id,b.bed_code,r.patient_id,r.encounter_id,r.round_type,r.recorded_at,r.recorded_by,r.check_pain,r.check_position,r.check_toileting,r.check_possessions,r.check_iv_site,r.check_skin_falls,r.pain_score,r.news2_score,r.escalation_needed,r.note "+
    "FROM ward_rounds r JOIN ward_beds b ON b.tenant_id=r.tenant_id AND b.facility_id=r.facility_id AND b.bed_id=r.bed_id WHERE "+column+"=? ORDER BY r.recorded_at DESC,r.round_id LIMIT 100",value);ResultSet r=s.executeQuery()){
   while(r.next()){
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("roundId",r.getString(1));m.put("wardId",r.getString(2));m.put("bedId",r.getString(3));m.put("bed",r.getString(4));
    m.put("patientId",r.getString(5));m.put("encounterId",r.getString(6));m.put("roundType",r.getString(7));
    m.put("recordedAt",r.getTimestamp(8).toInstant().toString());m.put("recordedBy",r.getString(9));
    Map<String,Object> checks=new LinkedHashMap<>();
    checks.put("pain",r.getObject(10,Boolean.class));checks.put("position",r.getObject(11,Boolean.class));checks.put("potty",r.getObject(12,Boolean.class));
    checks.put("possessions",r.getObject(13,Boolean.class));checks.put("ivSite",r.getObject(14,Boolean.class));checks.put("skinFalls",r.getObject(15,Boolean.class));
    m.put("checks",checks);
    short pain=r.getShort(16);m.put("painScore",r.wasNull()?null:(long)pain);
    short news=r.getShort(17);m.put("news2Score",r.wasNull()?null:(long)news);
    m.put("escalationNeeded",r.getBoolean(18));m.put("note",r.getString(19));
    out.add(m);
   }
  }
  return out;
 }

 /** Appends the next revision of a bed's markers. expectedRevision 0 means "no markers yet". Needs bed:manage or observation.write. */
 public long setMarkers(TrustedAccessContext a,UUID bed,Markers m,Instant now){
  need(a,"bed:manage","observation.write");
  if(m==null||m.expectedRevision()<0||!CLEANING.contains(m.cleaning())||!ISOLATION.contains(m.isolation())||!COHORT.contains(m.cohort())||!ACUITY.contains(m.acuity()))
   throw new BedOccupancyJdbc.Refused("invalid_input");
  return tx(c->{
   try(PreparedStatement s=prepare(c,"SELECT 1 FROM ward_beds WHERE bed_id=? FOR UPDATE",bed);ResultSet r=s.executeQuery()){if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");}
   long current=0;
   try(PreparedStatement s=prepare(c,"SELECT coalesce(max(revision),0) FROM ward_bed_markers WHERE bed_id=?",bed);ResultSet r=s.executeQuery()){if(r.next())current=r.getLong(1);}
   if(current!=m.expectedRevision())throw new BedOccupancyJdbc.Refused("stale_revision");
   long next=current+1;
   exec(c,"INSERT INTO ward_bed_markers (tenant_id,facility_id,bed_id,revision,cleaning,isolation,cohort,acuity,expected_discharge,changed_at,changed_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),bed,next,m.cleaning(),m.isolation(),m.cohort(),m.acuity(),m.expectedDischarge(),now,a.actorId());
   outbox(c,a,"bed_markers",bed,next,"bed.markers_changed",UUID.randomUUID());
   return next;
  });
 }

 /**
  * V1176: which visit (alias i) keeps a bed that was reserved for it. One rule for the board and for the placement check, so that nobody is refused for a
  * reservation the board does not show. A visit holds its bed only while it is in progress and still waiting for one. It holds none once it has
  * ended or been given a bed (a bed given by mistake does not count), its end is confirmed (left, cancelled, moved to another hospital), or the
  * patient has died or was merged into another record: such a visit can no longer be placed, and its reservation may be impossible to release.
  * A reservation has no time limit: whoever may write on the visit can release it, not only the person who made it.
  */
 static final String HOLDS_BED="i.stage='ACTIVE' "+
  "AND NOT EXISTS (SELECT 1 FROM bed_assignments g WHERE g.tenant_id=i.tenant_id AND g.facility_id=i.facility_id AND g.encounter_id=i.encounter_id AND (g.released_at IS NULL OR g.release_reason<>'ASSIGNED_IN_ERROR')) "+
  "AND NOT EXISTS (SELECT 1 FROM encounter_outcomes o WHERE o.tenant_id=i.tenant_id AND o.facility_id=i.facility_id AND o.encounter_id=i.encounter_id AND o.status='CONFIRMED') "+
  BedOccupancyJdbc.VISIT_PATIENT_NOT_MERGED+
  "AND NOT patient_is_deceased(i.tenant_id,i.patient_id) ";
 /** Beds in service (alias b) without a patient (alias x, the live assignment) that are held for a visit: they are not free. For the ward counts. */
 static final String BEDS_HELD="count(DISTINCT b.bed_id) FILTER (WHERE b.status='IN_SERVICE' AND x.assignment_id IS NULL AND EXISTS "+
  "(SELECT 1 FROM encounter_worklist_index i WHERE i.tenant_id=b.tenant_id AND i.facility_id=b.facility_id AND i.proposed_bed_id=b.bed_id AND "+HOLDS_BED+"))";

 /**
  * Current markers and last round of every bed of a ward, keyed by bed id; added to the bed board read. A written note without any check is not a round;
  * a check nursing recorded for the stay is one. lastNews2 is the last warning score somebody recorded for this visit, in whichever bed, with its time:
  * it is never worked out here, so it stays empty until a complete set of vital signs was scored.
  */
 public Map<String,Map<String,Object>> boardExtras(TrustedAccessContext a,UUID ward){
  need(a,"bed:read");
  return tx(c->{
   Map<String,Map<String,Object>> out=new LinkedHashMap<>();
   Map<UUID,Map<String,Object>> stays=new HashMap<>();
   try(PreparedStatement s=prepare(c,"SELECT b.bed_id,m.revision,m.cleaning,m.isolation,m.cohort,m.acuity,m.expected_discharge,"+
     "(SELECT max(r.recorded_at) FROM ward_rounds r WHERE r.tenant_id=b.tenant_id AND r.facility_id=b.facility_id AND r.bed_id=b.bed_id AND r.assignment_id=x.assignment_id AND (r.round_type<>'MULTIDISCIPLINARY' OR r.check_pain OR r.check_position OR r.check_toileting OR r.check_possessions OR r.check_iv_site OR r.check_skin_falls OR r.pain_score IS NOT NULL OR r.news2_score IS NOT NULL)),h.encounter_id,h.patient_id,x.encounter_id,n.news2_score,n.recorded_at "+
     "FROM ward_beds b LEFT JOIN bed_assignments x ON x.tenant_id=b.tenant_id AND x.facility_id=b.facility_id AND x.bed_id=b.bed_id AND x.released_at IS NULL "+
     "LEFT JOIN LATERAL (SELECT * FROM ward_bed_markers k WHERE k.tenant_id=b.tenant_id AND k.facility_id=b.facility_id AND k.bed_id=b.bed_id ORDER BY k.revision DESC LIMIT 1) m ON true "+
     "LEFT JOIN LATERAL (SELECT r.news2_score,r.recorded_at FROM ward_rounds r WHERE r.tenant_id=x.tenant_id AND r.facility_id=x.facility_id AND r.encounter_id=x.encounter_id AND r.news2_score IS NOT NULL ORDER BY r.recorded_at DESC,r.round_id LIMIT 1) n ON true "+
     // V1176: who a free bed is held for (HOLDS_BED); the oldest reservation when two visits name the same bed
     "LEFT JOIN LATERAL (SELECT i.encounter_id,i.patient_id FROM encounter_worklist_index i WHERE x.assignment_id IS NULL AND i.tenant_id=b.tenant_id AND i.facility_id=b.facility_id AND i.proposed_bed_id=b.bed_id AND "+HOLDS_BED+
     "ORDER BY i.updated_at,i.encounter_id LIMIT 1) h ON true WHERE b.ward_id=?",ward);ResultSet r=s.executeQuery()){
    while(r.next()){
     Map<String,Object> e=new LinkedHashMap<>();
     long rev=r.getLong(2);boolean has=!r.wasNull();
     e.put("metaRevision",has?rev:0L);
     if(has){
      Map<String,Object> meta=new LinkedHashMap<>();
      meta.put("evs",r.getString(3));meta.put("iso",r.getString(4));meta.put("cohort",r.getString(5));meta.put("acuity",r.getString(6));
      Object d=r.getObject(7,LocalDate.class);meta.put("expectedDischarge",d==null?"":d.toString());
      e.put("meta",meta);
     }else e.put("meta",null);
     Timestamp last=r.getTimestamp(8);e.put("lastRoundAt",last==null?null:last.toInstant().toString());
     String held=r.getString(9);Map<String,Object> reservation=null;
     if(held!=null){reservation=new LinkedHashMap<>();reservation.put("encounterId",held);reservation.put("patientId",r.getString(10));}
     e.put("reservation",reservation);
     Object score=r.getObject(12);e.put("lastNews2",score==null?null:((Number)score).intValue());
     Timestamp scored=r.getTimestamp(13);e.put("lastNews2At",scored==null?null:scored.toInstant().toString());
     UUID stay=r.getObject(11,UUID.class);if(stay!=null)stays.put(stay,e);
     out.put(r.getString(1),e);
    }
   }
   for(var last:checks.last(c,a,stays.keySet()).entrySet()){
    var e=stays.get(last.getKey());
    if(e!=null&&(e.get("lastRoundAt")==null||last.getValue().isAfter(Instant.parse((String)e.get("lastRoundAt")))))e.put("lastRoundAt",last.getValue().toString());
   }
   return out;
  });
 }

 /** Parses an ISO date (yyyy-mm-dd) or empty string as "none". */
 public static LocalDate date(Object v){
  if(v==null||"".equals(v))return null;
  if(!(v instanceof String s)||!s.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}"))throw new BedOccupancyJdbc.Refused("invalid_input");
  try{return LocalDate.parse(s);}catch(DateTimeParseException e){throw new BedOccupancyJdbc.Refused("invalid_input");}
 }
}
