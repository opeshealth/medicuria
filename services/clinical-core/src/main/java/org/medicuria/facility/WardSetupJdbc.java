package org.medicuria.facility;

import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M04 ward setup on PostgreSQL (V482, R482): the ward number, floor and wing (plain administrative fields, {@code bed:manage}) and the
 * nursing round frequency, which is clinical and therefore maker-checker, like the encounter outcomes of V041.
 * <ul>
 *  <li>A person holding {@code bed:manage} proposes a frequency (1 to 24 hours) with a reason. One open proposal per ward.</li>
 *  <li>A DIFFERENT person holding {@link #APPROVE} confirms it; only then is it written to the ward. The proposer can never confirm their own
 *  proposal: refused here ({@code second_person_required}) and by the database, unless the hospital switched {@code ward.round_hours_second_person} off (V1571).</li>
 *  <li>The proposer or an approver may withdraw an open proposal.</li>
 * </ul>
 * Nothing has a default: a ward with no confirmed frequency has none, and no round is shown as due. Scope comes only from the bound connection.
 */
public final class WardSetupJdbc {
 /** Capability that confirms a proposed round frequency (the second person). */
 public static final String APPROVE="bed:round_frequency:approve";
 /** The control panel's right: a ward's floor, wing, number and proposed round frequency. It opens no bed, no isolation and no ward to a colleague (bed:manage). */
 public static final String SETTINGS="bed:settings_manage";
 public static final int MIN_HOURS=1,MAX_HOURS=24;
 private static final Pattern NUMBER=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,15}$");

 public record Details(String floor,String wing,String wardNumber){}
 public record Setup(UUID wardId,long revision,String floor,String wing,String wardNumber,Integer roundFrequencyHours){}
 public record Proposal(UUID proposalId,UUID wardId,int hours,String reason,String status,UUID proposedBy,Instant proposedAt,UUID confirmedBy,Instant confirmedAt,boolean replayed){}

 private final BedOccupancyJdbc.Connections connections;
 public WardSetupJdbc(BedOccupancyJdbc.Connections connections){this.connections=Objects.requireNonNull(connections);}

 // ------------------------------------------------------------------ pure rules (unit tested)
 /**
  * When the next nursing round of an occupied bed is due: the last round of the current stay plus the approved frequency, or the start of
  * the stay plus the frequency when there has been no round yet. Null when the ward has no approved frequency or the bed is not occupied.
  */
 public static Instant nextRoundDue(Instant assignedAt,Instant lastRoundAt,Integer frequencyHours){
  if(frequencyHours==null||frequencyHours<MIN_HOURS||frequencyHours>MAX_HOURS||assignedAt==null)return null;
  Instant from=lastRoundAt!=null&&lastRoundAt.isAfter(assignedAt)?lastRoundAt:assignedAt;
  return from.plus(Duration.ofHours(frequencyHours));
 }
 /** The second-person rule: the person confirming a proposal may not be the person who proposed it. */
 public static void requireSecondPerson(UUID proposedBy,UUID approver){
  if(proposedBy==null||approver==null||proposedBy.equals(approver))throw new BedOccupancyJdbc.Refused("second_person_required");
 }
 /** Trimmed optional text; blank means "not set up" (null). Longer than {@code max} is refused. */
 public static String label(Object v,int max){
  if(v==null)return null;
  if(!(v instanceof String s))throw new BedOccupancyJdbc.Refused("invalid_input");
  String t=s.strip();
  if(t.isEmpty())return null;
  if(t.length()>max||t.chars().anyMatch(Character::isISOControl))throw new BedOccupancyJdbc.Refused("invalid_input");
  return t;
 }
 public static Details details(Object floor,Object wing,Object number){
  String n=label(number,16);
  if(n!=null&&!NUMBER.matcher(n).matches())throw new BedOccupancyJdbc.Refused("invalid_input");
  return new Details(label(floor,40),label(wing,60),n);
 }
 public static int hours(Object v){
  if(!(v instanceof Long l)||l<MIN_HOURS||l>MAX_HOURS)throw new BedOccupancyJdbc.Refused("invalid_input");
  return l.intValue();
 }

 // ------------------------------------------------------------------ persistence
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
  String msg=String.valueOf(e.getMessage());
  if(state.equals("23505"))return msg.contains("ward_round_frequency_one_open")?"proposal_open":"conflict";
  return switch(state){case "42501"->"permission_denied";case "23514","23503","23502"->"invalid_input";default->"unavailable";};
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
   else if(b==null)s.setNull(i+1,Types.NULL);
   else s.setObject(i+1,b);}
  return s;
 }
 private static int exec(Connection c,String sql,Object... binds) throws SQLException {
  try(PreparedStatement s=prepare(c,sql,binds)){return s.executeUpdate();}
 }
 private static Instant at(Timestamp t){return t==null?null:t.toInstant();}
 private static UUID id(Object o){return o==null?null:(UUID)o;}

 private static final String SETUP="SELECT ward_id,revision,floor_label,wing_label,ward_number,round_frequency_hours FROM ward_units WHERE ward_id=?";
 private static Setup setupRow(Connection c,UUID ward,boolean lock) throws SQLException {
  try(PreparedStatement s=prepare(c,SETUP+(lock?" FOR UPDATE":""),ward);ResultSet r=s.executeQuery()){
   if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");
   int h=r.getInt(6);boolean none=r.wasNull();
   return new Setup(id(r.getObject(1)),r.getLong(2),r.getString(3),r.getString(4),r.getString(5),none?null:h);
  }
 }
 /** The setup of one ward. Read inside another service's transaction (board and occupancy reads). */
 static Setup setupOf(Connection c,UUID ward) throws SQLException {return setupRow(c,ward,false);}

 /** The setup of one ward in its own read transaction. */
 public Setup setup(TrustedAccessContext a,UUID ward){
  need(a,"bed:read");
  return tx(c->setupRow(c,ward,false));
 }

 /** Edits the floor, wing and number of a ward; the caller states the revision it saw. Returns the new revision. */
 public long updateDetails(TrustedAccessContext a,UUID ward,long expectedRevision,Details d){
  need(a,"bed:manage",SETTINGS);
  if(ward==null||expectedRevision<1||d==null)throw new BedOccupancyJdbc.Refused("invalid_input");
  return tx(c->{
   Setup now=setupRow(c,ward,true);
   if(now.revision()!=expectedRevision)throw new BedOccupancyJdbc.Refused("stale_revision");
   exec(c,"UPDATE ward_units SET floor_label=?,wing_label=?,ward_number=?,revision=revision+1 WHERE ward_id=?",d.floor(),d.wing(),d.wardNumber(),ward);
   FacilityAudit.done(c,a,null,"M04","ward.details_changed",ward);
   return expectedRevision+1;
  });
 }

 private static final String PROPOSAL="SELECT proposal_id,ward_id,hours,reason,status,proposed_by,proposed_at,confirmed_by,confirmed_at FROM ward_round_frequency_proposals ";
 private static Proposal proposal(ResultSet r,boolean replayed) throws SQLException {
  return new Proposal(id(r.getObject(1)),id(r.getObject(2)),r.getInt(3),r.getString(4),r.getString(5),id(r.getObject(6)),at(r.getTimestamp(7)),id(r.getObject(8)),at(r.getTimestamp(9)),replayed);
 }

 /** Proposes a round frequency for a ward. Idempotent by command id: the same id with other values is refused. */
 public Proposal propose(TrustedAccessContext a,UUID command,UUID ward,int hours,String reason,Instant now){
  need(a,"bed:manage",SETTINGS);
  String why=reason==null?"":reason.strip();
  if(command==null||ward==null||hours<MIN_HOURS||hours>MAX_HOURS||why.length()<3||why.length()>500)throw new BedOccupancyJdbc.Refused("invalid_input");
  return tx(c->{
   try(PreparedStatement s=prepare(c,PROPOSAL+"WHERE propose_command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next()){
     Proposal p=proposal(r,true);
     if(!p.wardId().equals(ward)||p.hours()!=hours||!p.reason().equals(why)||!a.actorId().equals(p.proposedBy()))throw new BedOccupancyJdbc.Refused("command_id_reused");
     return p;
    }
   }
   setupRow(c,ward,true);
   UUID pid=UUID.randomUUID();
   exec(c,"INSERT INTO ward_round_frequency_proposals (tenant_id,facility_id,proposal_id,ward_id,hours,reason,status,propose_command_id,proposed_by,proposed_at) VALUES (?,?,?,?,?,?,'PROPOSED',?,?,?)",
    a.tenantId(),a.facilityId(),pid,ward,(short)hours,why,command,a.actorId(),now);
   return new Proposal(pid,ward,hours,why,"PROPOSED",a.actorId(),now,null,null,false);
  });
 }

 /** A different person with {@link #APPROVE} confirms an open proposal; the ward's frequency then becomes the proposed value. */
 public Proposal confirm(TrustedAccessContext a,UUID command,UUID proposalId,Instant now){
  need(a,APPROVE);
  if(command==null||proposalId==null)throw new BedOccupancyJdbc.Refused("invalid_input");
  return tx(c->{
   try(PreparedStatement s=prepare(c,PROPOSAL+"WHERE confirm_command_id=?",command);ResultSet r=s.executeQuery()){
    if(r.next()){
     Proposal p=proposal(r,true);
     if(!p.proposalId().equals(proposalId)||!a.actorId().equals(p.confirmedBy()))throw new BedOccupancyJdbc.Refused("command_id_reused");
     return p;
    }
   }
   Proposal p;
   try(PreparedStatement s=prepare(c,PROPOSAL+"WHERE proposal_id=? FOR UPDATE",proposalId);ResultSet r=s.executeQuery()){
    if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");
    p=proposal(r,false);
   }
   if(!"PROPOSED".equals(p.status()))throw new BedOccupancyJdbc.Refused("already_decided");
   boolean alone=a.actorId().equals(p.proposedBy())&&!WorkflowRules.on(c,a,WorkflowRule.WARD_ROUND_HOURS_SECOND_PERSON);   // the hospital may let one person do both (V1571)
   if(!alone)requireSecondPerson(p.proposedBy(),a.actorId());
   setupRow(c,p.wardId(),true);
   exec(c,"UPDATE ward_round_frequency_proposals SET status='CONFIRMED',confirm_command_id=?,confirmed_by=?,confirmed_at=? WHERE proposal_id=?",command,a.actorId(),now,proposalId);
   exec(c,"UPDATE ward_units SET round_frequency_hours=?,round_frequency_proposal_id=?,revision=revision+1 WHERE ward_id=?",(short)p.hours(),proposalId,p.wardId());
   if(alone)FacilityAudit.done(c,a,null,"M04","settings.round_hours_one_person",command);
   return new Proposal(p.proposalId(),p.wardId(),p.hours(),p.reason(),"CONFIRMED",p.proposedBy(),p.proposedAt(),a.actorId(),now,false);
  });
 }

 /** The proposer, or a person who may approve, withdraws an open proposal. The ward keeps its current frequency. */
 public boolean withdraw(TrustedAccessContext a,UUID proposalId,Instant now){
  need(a,"bed:manage",SETTINGS,APPROVE);
  if(proposalId==null)throw new BedOccupancyJdbc.Refused("invalid_input");
  return tx(c->{
   Proposal p;
   try(PreparedStatement s=prepare(c,PROPOSAL+"WHERE proposal_id=? FOR UPDATE",proposalId);ResultSet r=s.executeQuery()){
    if(!r.next())throw new BedOccupancyJdbc.Refused("not_found");
    p=proposal(r,false);
   }
   if("WITHDRAWN".equals(p.status()))return false;
   if(!"PROPOSED".equals(p.status()))throw new BedOccupancyJdbc.Refused("already_decided");
   if(!a.actorId().equals(p.proposedBy())&&!a.capabilities().contains(APPROVE))throw new BedOccupancyJdbc.Refused("permission_denied");
   exec(c,"UPDATE ward_round_frequency_proposals SET status='WITHDRAWN',withdrawn_by=?,withdrawn_at=? WHERE proposal_id=?",a.actorId(),now,proposalId);
   return true;
  });
 }

 /** The ward's setup and its round-frequency proposals, newest first (at most 20). */
 public Map<String,Object> view(TrustedAccessContext a,UUID ward){
  need(a,"bed:read",SETTINGS);
  return tx(c->{
   Setup s=setupRow(c,ward,false);
   List<Map<String,Object>> list=new ArrayList<>();
   try(PreparedStatement q=prepare(c,PROPOSAL+"WHERE ward_id=? ORDER BY proposed_at DESC LIMIT 20",ward);ResultSet r=q.executeQuery()){
    while(r.next())list.add(render(proposal(r,false)));
   }
   Map<String,Object> m=fields(s);
   m.put("proposals",list);
   m.put("canPropose",a.capabilities().contains("bed:manage")||a.capabilities().contains(SETTINGS));
   m.put("canApprove",a.capabilities().contains(APPROVE));
   return m;
  });
 }
 /** The four setup fields as the reads return them; null when not set up. */
 static Map<String,Object> fields(Setup s){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("wardId",s.wardId()==null?null:s.wardId().toString());m.put("revision",s.revision());
  m.put("wardNumber",s.wardNumber());m.put("floor",s.floor());m.put("wing",s.wing());m.put("roundingHours",s.roundFrequencyHours());
  return m;
 }
 public static Map<String,Object> render(Proposal p){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("proposalId",p.proposalId().toString());m.put("wardId",p.wardId().toString());m.put("hours",p.hours());m.put("reason",p.reason());m.put("status",p.status());
  m.put("proposedBy",p.proposedBy()==null?null:p.proposedBy().toString());m.put("proposedAt",p.proposedAt()==null?null:p.proposedAt().toString());
  m.put("confirmedBy",p.confirmedBy()==null?null:p.confirmedBy().toString());m.put("confirmedAt",p.confirmedAt()==null?null:p.confirmedAt().toString());
  return m;
 }
}
