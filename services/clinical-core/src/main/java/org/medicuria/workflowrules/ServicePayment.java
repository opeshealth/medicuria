package org.medicuria.workflowrules;

import java.sql.*;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.medicuria.safety.HospitalDay;
import org.medicuria.safety.SafetyAudit;
import org.medicuria.safety.SafetyRefused;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;

/**
 * Payment before service (V1249), one rule for the laboratory and imaging. Billing (M19) alone says whether an ordered service is settled. An admitted
 * patient, an emergency and an urgent order never wait, and nobody waits when billing does not answer. Billing is asked outside any transaction; the
 * ground is stored with the service (service_payment_checks) and the database refuses a service without it.
 */
public final class ServicePayment {
 private ServicePayment(){}
 public static final String LAB="LAB_TEST",IMAGING="IMAGING",MEDICINE="MEDICINE";
 /** Billing's own words, and {@link #UNKNOWN} for "billing did not answer". */
 private static final Set<String> SETTLED=Set.of("PAID","INSURED","EXEMPT"),STATES=Set.of("PAID","PART_PAID","NOT_PAID","INSURED","EXEMPT","NO_PRICE","NOT_CHARGED");
 public static final String UNKNOWN="UNKNOWN";
 /** Orders the doctor marked urgent. */
 public static boolean urgent(String priority){return Set.of("URGENT","ASAP","STAT").contains(String.valueOf(priority));}

 /** {@code paysLater}: the patients billing calls admitted or an emergency, and the services ordered during an emergency (by their reference). */
 public record Answer(Map<UUID,String> states,Set<UUID> paysLater){
  /** Whether these services of this patient are given before the payment. */
  public boolean later(UUID patient,Collection<UUID> refs){return paysLater.contains(patient)||refs.stream().anyMatch(paysLater::contains);}
  /** The services of one order together: settled only when each of them is; one that has no price yet is said first. */
  public String together(Collection<UUID> refs){
   Set<String> s=new TreeSet<>();
   for(UUID r:refs)s.add(states.getOrDefault(r,"NOT_CHARGED"));
   if(s.isEmpty())return "NOT_CHARGED";
   if(s.size()==1)return s.iterator().next();
   if(SETTLED.containsAll(s))return s.contains("PAID")?"PAID":"INSURED";
   if(s.contains("NOT_CHARGED")||s.contains("NO_PRICE"))return "NO_PRICE";
   return s.contains("PART_PAID")||s.stream().anyMatch(SETTLED::contains)?"PART_PAID":"NOT_PAID";
  }
 }
 /** Billing's answer for these services and patients, or null when it is down. A service without a state in it is not charged yet. Never throws. */
 @FunctionalInterface public interface Billing{Answer read(TrustedAccessContext a,String kind,Collection<UUID> refs,Collection<UUID> patients);}
 /** Not connected: nothing waits for a payment that nobody can confirm. */
 public static final Billing UNCONFIGURED=(a,kind,refs,patients)->null;
 /** The identity that may only read clearances at billing (m19:clearance_read); the discharge uses the same one. */
 private static final String PREFIX="MEDICURIA_M03_CLEARANCE_";
 public static Billing configured(Map<String,String> env,UUID cell,UUID tenant,Clock clock){
  String origin=env.get(PREFIX+"ORIGIN");
  if(origin==null||origin.isBlank())return UNCONFIGURED;
  return over(reader(env,cell,tenant,clock));
 }
 private static ServiceReader reader(Map<String,String> env,UUID cell,UUID tenant,Clock clock){return new ServiceReader.Https(env,PREFIX,Set.of("m19:clearance_read"),cell,tenant,clock);}
 /** How often a billing service that starts later is asked again. Not a hospital choice. */
 private static final int TRIES=60;private static final long PAUSE_MILLIS=10_000;
 /** One line in the log at start: whether billing answers the payment question. It asks about a service nobody ordered, so no patient is read. */
 public static void checkAtStart(Map<String,String> env,UUID cell,UUID tenant,Collection<String> facilities,Clock clock){
  var log=System.getLogger("service.payment");
  String origin=env.get(PREFIX+"ORIGIN");
  if(origin==null||origin.isBlank()){log.log(System.Logger.Level.WARNING,"payment question: not connected ("+PREFIX+"ORIGIN is missing), nobody waits for a payment");return;}
  if(facilities.isEmpty()){log.log(System.Logger.Level.WARNING,"payment question: not asked at start, no facility is named");return;}
  ServiceReader m19=reader(env,cell,tenant,clock);
  var asker=new TrustedAccessContext(tenant,UUID.fromString(facilities.iterator().next()),UUID.randomUUID(),Set.of(),Set.of());
  Thread.ofVirtual().name("payment-question").start(()->{
   try{
    for(int i=0;i<TRIES;i++){
     String said=question(m19,asker);
     if(said!=null){log.log("answered".equals(said)?System.Logger.Level.INFO:System.Logger.Level.ERROR,"payment question: "+said);return;}
     if(i==0)log.log(System.Logger.Level.WARNING,"payment question: no answer yet, asked again");
     Thread.sleep(PAUSE_MILLIS);
    }
    log.log(System.Logger.Level.ERROR,"payment question: no answer, services go on without a payment");
   }catch(InterruptedException e){Thread.currentThread().interrupt();}
  });
 }
 /** "answered", "refused (status)", "not understood", or null while billing is down. */
 static String question(ServiceReader m19,TrustedAccessContext a){
  try{ask(m19,a,LAB,List.of(UUID.randomUUID()),List.of(),new HashMap<>(),new HashSet<>());return "answered";}
  catch(ServiceReader.Answered e){return "refused ("+e.status()+")";}
  catch(SafetyRefused e){return null;}
  catch(RuntimeException e){return "not understood";}
 }
 /** References in one question: the address stays well under the 8 KB a server accepts. */
 private static final int MOST=80;
 /**
  * Asks billing (M19) for the payment states of these services. Null means billing is down, and then the service goes on.
  * An answer that cannot be read confirms no payment, so the service waits.
  */
 public static Billing over(ServiceReader m19){
  return (a,kind,refs,patients)->{
   if(refs.isEmpty())return new Answer(Map.of(),Set.of());
   try{
    List<UUID> r=List.copyOf(new LinkedHashSet<>(refs)),p=List.copyOf(new LinkedHashSet<>(patients));
    Map<UUID,String> states=new HashMap<>();Set<UUID> later=new HashSet<>();
    for(int i=0;i<r.size();i+=MOST)ask(m19,a,kind,r.subList(i,Math.min(r.size(),i+MOST)),List.of(),states,later);
    for(int i=0;i<p.size();i+=MOST)ask(m19,a,kind,r.subList(0,1),p.subList(i,Math.min(p.size(),i+MOST)),states,later);
    return new Answer(states,later);
   }catch(RuntimeException e){
    // Only a billing service that is down lets the service go on. One that is up and does not confirm a payment has not confirmed it: the service waits.
    boolean down=e instanceof SafetyRefused&&!(e instanceof ServiceReader.Answered);
    System.getLogger("service.payment").log(System.Logger.Level.WARNING,"payment states not "+(down?"answered, the service goes on: ":"understood, the service waits: ")+e.getClass().getSimpleName()+(e instanceof ServiceReader.Answered x?" "+x.status():""));
    return down?null:new Answer(Map.of(),Set.of());
   }
  };
 }
 /** One question to billing, within its limit per request. An answer of another shape is an error, never "paid". */
 private static void ask(ServiceReader m19,TrustedAccessContext a,String kind,List<UUID> refs,List<UUID> patients,Map<UUID,String> states,Set<UUID> later){
  StringBuilder q=new StringBuilder("/api/v1/operations/M19/billing/payment-states?kind=").append(kind);
  refs.forEach(r->q.append("&ref=").append(r));patients.forEach(p->q.append("&patient=").append(p));
  if(!(m19.get(a,q.toString()).orElse(null) instanceof Map<?,?> m)||!(m.get("items") instanceof List<?> items)||!(m.get("paysLater") instanceof List<?> who))throw new IllegalStateException("shape");
  for(Object x:items){
   if(!(x instanceof Map<?,?> i)||!(i.get("ref") instanceof String ref)||!(i.get("paymentState") instanceof String state)||!STATES.contains(state))throw new IllegalStateException("shape");
   states.put(UUID.fromString(ref),state);
   if(Boolean.TRUE.equals(i.get("paysLater")))later.add(UUID.fromString(ref));
  }
  for(Object x:who)later.add(UUID.fromString(String.valueOf(x)));
 }

 /** Why the service may be given, or {@code refusal}: payment_required, or payment_price_missing. {@code basis} null and no refusal: the hospital does not ask. */
 public record Ground(String basis,String state,String refusal,String reason){}
 public static final Ground NOT_ASKED=new Ground(null,null,null,null);
 /** The ground without a decision of the person who gives the service. */
 static Ground ground(boolean asked,boolean paysLater,Answer answer,UUID patient,Collection<UUID> refs){
  if(!asked)return NOT_ASKED;
  if(paysLater)return new Ground("PAYS_LATER",null,null,null);
  if(answer==null)return new Ground("BILLING_SILENT",null,null,null);
  String state=answer.together(refs);
  if(SETTLED.contains(state))return new Ground("SETTLED",state,null,null);
  if(answer.later(patient,refs))return new Ground("PAYS_LATER",state,null,null);
  return new Ground(null,state,Set.of("NO_PRICE","NOT_CHARGED").contains(state)?"payment_price_missing":"payment_required",null);
 }
 /** Asks billing only when the answer can matter. A reason given by the person lets an unpaid service go on, and is recorded. */
 public static Ground decide(Billing billing,TrustedAccessContext a,String kind,boolean asked,boolean paysLater,UUID patient,Collection<UUID> refs,String reason){
  Ground g=ground(asked,paysLater,asked&&!paysLater?billing.read(a,kind,refs,List.of(patient)):null,patient,refs);
  return g.refusal()!=null&&reason!=null?new Ground("OVERRIDE",g.state(),null,reason):g;
 }
 /** Trimmed; null when nothing was written. Shorter than 3 or longer than 500 characters is refused by the caller. */
 public static String reason(String raw){return raw==null||raw.isBlank()?null:raw.strip();}
 public static boolean validReason(String reason){return reason==null||reason.length()>=3&&reason.length()<=500&&reason.chars().noneMatch(ch->ch<0x20&&ch!='\n');}

 /** Tells patient_pays_later the hospital's time zone for this transaction: an ordinary visit on a later day of the hospital ends an emergency (V1388). */
 public static void inHospitalDay(Connection c,TrustedAccessContext a)throws SQLException{
  String zone=HospitalDay.zone(a).getId();
  try(PreparedStatement s=c.prepareStatement("SELECT set_config('medicuria.zone',?,true)")){s.setQueryTimeout(5);s.setString(1,"Z".equals(zone)?"UTC":zone);s.execute();}
 }
 /** In a bed now, the newborn of a mother in a bed now, or an emergency (V1249, V1388). */
 public static boolean paysLater(Connection c,TrustedAccessContext a,UUID patient)throws SQLException{return paysLater(c,a,List.of(patient)).contains(patient);}
 /** The patients of this list who are treated first and pay later: the database function decides, on the hospital's own day. */
 public static Set<UUID> paysLater(Connection c,TrustedAccessContext a,Collection<UUID> patients)throws SQLException{
  Set<UUID> out=new HashSet<>();
  if(patients.isEmpty())return out;
  inHospitalDay(c,a);
  try(PreparedStatement s=c.prepareStatement("SELECT p FROM unnest(?::uuid[]) p WHERE patient_pays_later(?,?,p)")){
   s.setQueryTimeout(5);s.setArray(1,c.createArrayOf("uuid",new LinkedHashSet<>(patients).toArray()));s.setObject(2,a.tenantId());s.setObject(3,a.facilityId());
   try(ResultSet r=s.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
  }
  return out;
 }
 /** The same for one order: also when it was written during an emergency that has ended since. */
 public static boolean paysLater(Connection c,TrustedAccessContext a,UUID patient,Instant ordered)throws SQLException{
  inHospitalDay(c,a);
  try(PreparedStatement s=c.prepareStatement("SELECT patient_pays_later(?,?,?,?)")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,patient);s.setTimestamp(4,Timestamp.from(ordered));
   try(ResultSet r=s.executeQuery()){return r.next()&&r.getBoolean(1);}
  }
 }
 /** Whether a person already let this order go on without payment: the next sample of the same order does not ask again. */
 public static boolean overridden(Connection c,TrustedAccessContext a,String kind,UUID subject)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM service_payment_checks WHERE tenant_id=? AND facility_id=? AND service=? AND subject_id=? AND basis='OVERRIDE' LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setString(3,kind);s.setObject(4,subject);
   try(ResultSet r=s.executeQuery()){return r.next();}
  }
 }
 /** Stores the ground in the transaction of the service, with its audit record. Nothing is stored when the hospital does not ask. */
 public static void record(Connection c,TrustedAccessContext a,String module,String authorizationRef,String kind,UUID subject,UUID patient,UUID command,Ground g,Instant now)throws SQLException{
  if(g.basis()==null)return;
  try(PreparedStatement s=c.prepareStatement("INSERT INTO service_payment_checks (tenant_id,facility_id,check_id,command_id,service,subject_id,patient_id,basis,billing_state,reason,decided_by,decided_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")){
   s.setQueryTimeout(5);
   s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,UUID.randomUUID());s.setObject(4,command);s.setString(5,kind);s.setObject(6,subject);s.setObject(7,patient);
   s.setString(8,g.basis());s.setString(9,g.state());s.setString(10,g.reason());s.setObject(11,a.actorId());s.setTimestamp(12,Timestamp.from(now));
   s.executeUpdate();
  }
  SafetyAudit.record(c,a,patient,module,"OVERRIDE".equals(g.basis())?"service.without_payment":"service.payment_checked",command,authorizationRef,"OK",null);
 }

 /** The facts a list row carries for the "Paid · not done yet" tag: billing's word, whether the patient pays later, and whether the service still waits. */
 public static void tag(Map<String,Object> row,boolean asked,boolean paysLater,Answer answer,UUID patient,Collection<UUID> refs){
  boolean later=paysLater||answer!=null&&answer.later(patient,refs);
  row.put("paymentState",answer==null?UNKNOWN:answer.together(refs));
  row.put("paysLater",later);
  row.put("paymentHolds",ground(asked,later,answer,patient,refs).refusal()!=null);
 }
}
