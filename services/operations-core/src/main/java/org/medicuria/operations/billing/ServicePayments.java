package org.medicuria.operations.billing;

import java.sql.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.api.ServicePaymentGate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Has the patient paid for this ordered service? One answer for the laboratory, imaging and the pharmacy (payment before service). The state only,
 * never an amount. Read-only. The part an insurer, a credit or an exemption covers counts as settled, by the same rule as {@link PaymentClearance}.
 */
@Service
public class ServicePayments implements ServicePaymentGate {
 private static final String T="medicuria_operations.";
 /** What a department asks about, the billed kind behind it, and the narrow right that reads it beside m19:clearance_read and m19:read. */
 private static final Map<String,String[]> KINDS=Map.of("MEDICINE",new String[]{"DISPENSE","m19:medicine_price_read"},"LAB_TEST",new String[]{"LAB_TEST","m19:lab_price_read"},"IMAGING",new String[]{"IMAGING",null},
  // Care that is charged before it takes place: a planned antenatal visit or birth (clinical V1396), a booked clinic session (specialty V111).
  "ANTENATAL",new String[]{"ANTENATAL",null},"BIRTH",new String[]{"BIRTH",null},"SPECIALTY",new String[]{"SPECIALTY","m19:session_capture"},
  PROCEDURE,new String[]{PROCEDURE,null},TRANSFUSION,new String[]{TRANSFUSION,null},AMBULANCE,new String[]{AMBULANCE,null});
 private static final String SPECIALTY="SPECIALTY";
 /** Off as shipped: whether a clinic session waits for its payment. The specialty service asks here and stamps the answer on the booking. */
 static final String SESSIONS_WAIT="specialty_sessions_wait_for_payment";
 /** The M19 settings that make a service of this database wait for its payment (V1336 reads the same ones). */
 private static final Map<String,String> WAITS=Map.of(PROCEDURE,"procedures_wait_for_payment",TRANSFUSION,"transfusions_wait_for_payment",AMBULANCE,"trips_wait_for_payment");
 /** 1 (as shipped): a transfer or mobile payment the cashier recorded lets the service go on, and is checked afterwards. 0: the service waits for that check. */
 static final String TRANSFER_SETTING="services_accept_unverified_transfer";
 static final int MOST=100;
 private final BillingCore core;
 private final PaymentClearance clearance;
 public ServicePayments(BillingCore core,PaymentClearance clearance){this.core=core;this.clearance=clearance;}

 /**
  * {@code refs}: laboratory order items, imaging requests, prescription lines (a supply's own reference also answers), theatre cases, reserved units, transport requests, planned maternity care or booked clinic sessions. For clinic sessions the answer also says {@code waits}: whether the hospital holds them for the payment. {@code patients}: who is
  * asked about, to say who never waits: admitted now, or an emergency. A service ordered during an emergency carries paysLater itself, also after the emergency has
  * ended. paysLaterKnown false: the clinical database did not answer who that is. The money side still counts; the laboratory and imaging know it themselves.
  * States: PAID, PART_PAID, NOT_PAID, INSURED, EXEMPT, NO_PRICE (on the cashier's list of services without a price) and NOT_CHARGED (billing does not hold it).
  */
 public Map<String,Object> states(OperationWorkflow.Actor a,String kind,List<UUID> refs,List<UUID> patients){
  String[] k=kind==null?null:KINDS.get(kind);
  if(k==null)throw BillingException.bad("invalid_kind");
  if(refs.isEmpty()||refs.size()>MOST||patients.size()>MOST)throw BillingException.bad("invalid_request");
  if(!a.permissions().contains("m19:clearance_read")&&(k[1]==null||!a.permissions().contains(k[1])))a.require("m19:read");
  Map<String,Object> out=read(a,kind,refs,patients);
  if(!SPECIALTY.equals(kind))return out;
  out=new LinkedHashMap<>(out);
  out.put("waits",inUse.getAsBoolean()&&core.scoped(a,()->FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",SESSIONS_WAIT))==1);
  return out;
 }
 /**
  * One ordered laboratory test for the laboratory's Accept panel (drawing 6: "Payment: cleared"), by the same rule as {@link #states}: insurance, credit and exemption count.
  * In the words this address has always used; INSURED and EXEMPT are new. The money side only: nobody is asked who may pay later.
  */
 public Map<String,Object> labTest(OperationWorkflow.Actor a,UUID item){
  if(!a.permissions().contains("m19:lab_price_read"))a.require("m19:read");
  String state=core.scoped(a,()->find(a,"LAB_TEST",List.of(item))).getFirst().state();
  return Map.of("paymentState",switch(state){case "NOT_PAID"->"UNPAID";case "NO_PRICE"->"UNPRICED";case "NOT_CHARGED"->"NOT_CAPTURED";default->state;});
 }
 /** One ordered service and what billing holds of it. {@code open}: its patient and the time it was ordered, while it is not settled; null when billing does not hold it. */
 private record Found(UUID ref,String state,Asked open){}
 private record Asked(UUID patient,Timestamp ordered){}
 private static final Set<String> SETTLED=Set.of("PAID","INSURED","EXEMPT");
 /**
  * The payment state of each service, and which patients or services may be treated first and pay later. paysLaterKnown is false when the
  * clinical database could not be asked: the caller must not read that as "nobody".
  */
 private Map<String,Object> read(OperationWorkflow.Actor a,String kind,List<UUID> refs,List<UUID> patients){
  List<Found> found=core.scoped(a,()->find(a,kind,refs));
  List<Asked> questions=new ArrayList<>();
  for(UUID p:new LinkedHashSet<>(patients))questions.add(new Asked(p,null));
  int first=questions.size();
  List<Found> open=found.stream().filter(f->f.open()!=null).toList();
  open.forEach(f->questions.add(f.open()));
  // Asked after the transaction above has ended.
  Set<Integer> later=later(a,questions);
  boolean known=later!=null;
  if(!known)later=Set.of();
  Set<UUID> during=new HashSet<>();
  for(int i=0;i<open.size();i++)if(later.contains(first+i))during.add(open.get(i).ref());
  List<Map<String,Object>> items=new ArrayList<>();
  for(Found f:found)items.add(during.contains(f.ref())?Map.of("ref",f.ref().toString(),"paymentState",f.state(),"paysLater",true):Map.of("ref",f.ref().toString(),"paymentState",f.state()));
  List<String> who=new ArrayList<>();
  for(int i=0;i<first;i++)if(later.contains(i))who.add(questions.get(i).patient().toString());
  return Map.of("items",items,"paysLater",who.stream().sorted().toList(),"paysLaterKnown",known);
 }
 /** The money side alone, inside the scoped transaction. */
 private List<Found> find(OperationWorkflow.Actor a,String kind,List<UUID> refs){
  String[] ids=refs.stream().map(UUID::toString).toArray(String[]::new);
  List<Map<String,Object>> rows=core.jdbc.queryForList("SELECT b.source_ref,b.prescription_ref,b.patient_ref,b.occurred_at,b.status AS item_status,c.account_id,c.status AS charge_status,c.net_minor+c.tax_minor AS amount,"+
    "i.invoice_id,i.status AS invoice_status,i.paid_minor,(i.total_minor>0 AND i.paid_minor=0 AND i.payer_settled_minor=0) AS given_back "+
    "FROM "+T+"m19_billable_items b LEFT JOIN "+T+"m19_charges c ON c.cell_id=b.cell_id AND c.facility_id=b.facility_id AND c.charge_id=b.charge_id "+
    "LEFT JOIN "+T+"m19_invoices i ON i.cell_id=c.cell_id AND i.facility_id=c.facility_id AND i.invoice_id=c.invoice_id "+
    "WHERE b.cell_id=? AND b.facility_id=? AND b.source_kind=? AND b.status<>'VOID' AND b.cancel_outcome IS DISTINCT FROM 'REMOVED' AND (b.source_ref=ANY(?::uuid[]) OR b.prescription_ref=ANY(?::uuid[]))",
    a.cell(),a.facility(),KINDS.get(kind)[0],ids,ids);
  Map<UUID,String> accounts=new HashMap<>();
  boolean strict=!rows.isEmpty()&&FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",TRANSFER_SETTING)==0;
  Map<UUID,Boolean> unchecked=new HashMap<>();
  List<Found> out=new ArrayList<>();
  for(UUID ref:new LinkedHashSet<>(refs)){
   List<String> states=new ArrayList<>();Asked first=null;
   for(var r:rows)if(ref.equals(r.get("source_ref"))||ref.equals(r.get("prescription_ref"))){
    states.add(state(a,r,accounts,strict?unchecked:null));
    Timestamp at=(Timestamp)r.get("occurred_at");
    if(first==null||at.before(first.ordered()))first=new Asked((UUID)r.get("patient_ref"),at);
   }
   String state=together(states);
   out.add(new Found(ref,state,SETTLED.contains(state)?null:first));
  }
  return out;
 }

 private static final Logger LOG=LoggerFactory.getLogger(ServicePayments.class);
 /** The longest wait for the clinical database, shorter than the time a department waits for billing (2 seconds). Not a hospital choice. */
 private static final long PATIENCE_MILLIS=1500;
 /** One rule for every service: patient_pays_later of the clinical database (V1249, V1388), which the laboratory and imaging read too. Nothing is copied here. */
 private static final String LATER="SELECT q.n FROM unnest(?::uuid[],?::timestamptz[]) WITH ORDINALITY AS q(patient,ordered,n) WHERE patient_pays_later(?,?,q.patient,q.ordered)";
 /** The scope and the read-only login of the charge capture; null while the capture is not set up. */
 Supplier<ChargeCaptureWorker.Settings> scope=()->ChargeCaptureWorker.Settings.of(System.getenv());
 ReceptionArrivalCharges.Opener clinical;
 @Autowired(required=false) void clinical(ChargeCaptureWorker worker){clinical=()->worker.source(scope.get(),false);}
 /**
  * One line in the log at start: whether the clinical database says who pays later. The other departments ask this service; theatre, blood and the
  * ambulance are answered here. Asked about nobody. Repeated while there is no answer: that database may get its rule or its rights later in a release.
  */
 @EventListener(ApplicationReadyEvent.class) void checkAtStart(){
  ChargeCaptureWorker.Settings s=scope.get();
  if(!inUse.getAsBoolean()||s==null||clinical==null){LOG.warn("payment question: not connected (MEDICURIA_M19_CAPTURE_* or M19 is off), nobody waits for a payment");return;}
  Thread.ofVirtual().name("payment-question").start(()->{
   String before=null;
   try{
    for(int i=0;i<60;i++){
     String said;
     try{rule(s,List.of(new Asked(UUID.randomUUID(),null)),"");LOG.info("payment question: answered");return;}
     catch(SQLException e){said=String.valueOf(e.getSQLState());}
     catch(RuntimeException e){said=e.getClass().getSimpleName();}
     if(!said.equals(before))LOG.error("payment question: refused ({}), who is admitted or an emergency is not known; asked again",said);
     before=said;
     Thread.sleep(10_000);
    }
   }catch(InterruptedException e){Thread.currentThread().interrupt();}
  });
 }
 /** Which questions concern a patient who is treated before paying; null when the clinical database does not answer in time. */
 private Set<Integer> later(OperationWorkflow.Actor a,List<Asked> questions){
  if(questions.isEmpty())return Set.of();
  ChargeCaptureWorker.Settings s=scope.get();
  if(s==null||clinical==null||!s.cell().equals(a.cell())||!s.facility().equals(a.facility()))return null;
  // The hospital's time zone, as every transaction of this service carries it: the rule compares days of the hospital (clinical V1388).
  String zone=core.scoped(a,()->core.jdbc.queryForObject("SELECT COALESCE(current_setting('medicuria.zone',true),'')",String.class));
  FutureTask<Set<Integer>> answer=new FutureTask<>(()->rule(s,questions,zone));
  Thread.ofVirtual().name("m19-pays-later").start(answer);
  try{return answer.get(PATIENCE_MILLIS,TimeUnit.MILLISECONDS);}
  catch(InterruptedException e){Thread.currentThread().interrupt();return null;}
  catch(ExecutionException|TimeoutException e){LOG.warn("m19 who pays later is not known: {}",(e.getCause()==null?e:e.getCause()).getClass().getSimpleName());return null;}
 }
 /**
  * Positions of the questions whose patient pays later (emergency or admitted), answered by the clinical database. Two-second limits, because
  * a person is waiting at a counter.
  */
 private Set<Integer> rule(ChargeCaptureWorker.Settings s,List<Asked> questions,String zone)throws SQLException{
  try(Connection c=clinical.open();PreparedStatement day=c.prepareStatement("SELECT set_config('medicuria.zone',?,true)");PreparedStatement p=c.prepareStatement(LATER)){
   day.setQueryTimeout(2);day.setString(1,zone);day.execute();
   p.setQueryTimeout(2);
   p.setArray(1,c.createArrayOf("uuid",questions.stream().map(Asked::patient).toArray()));
   p.setArray(2,c.createArrayOf("timestamptz",questions.stream().map(q->q.ordered()==null?null:q.ordered().toInstant().toString()).toArray()));
   p.setObject(3,s.tenant());p.setObject(4,s.facility());
   Set<Integer> out=new HashSet<>();
   try(ResultSet r=p.executeQuery()){while(r.next())out.add(r.getInt(1)-1);}
   return out;
  }
 }
 /** Charges reach billing on their own only when M19 is on and its capture is set up; otherwise nobody could ever pay for the service, and nothing waits. */
 BooleanSupplier inUse=ChargeCaptureWorker::inUse;
 @Override public Ground ask(OperationWorkflow.Actor a,String kind,UUID ref,UUID patient,boolean urgent,String reason){
  String why=reason==null||reason.isBlank()?null:reason.strip();
  if(why!=null&&(why.length()<3||why.length()>500||why.chars().anyMatch(c->c<32&&c!='\n')))throw new WorkflowViolation("invalid_payment_reason");
  if(core.scoped(a,()->FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",WAITS.get(kind)))!=1)return new Ground("NOT_ASKED",null,null);
  if(ref==null||patient==null)return new Ground("NOBODY_TO_BILL",null,null);
  if(urgent)return new Ground("PAYS_LATER",null,null);
  if(!inUse.getAsBoolean())return new Ground("BILLING_SILENT",null,null);
  Found found=core.scoped(a,()->find(a,kind,List.of(ref))).getFirst();
  String state=found.state();
  if(SETTLED.contains(state))return new Ground("SETTLED",state,null);
  List<Asked> questions=new ArrayList<>(List.of(new Asked(patient,null)));
  if(found.open()!=null)questions.add(found.open());
  Set<Integer> later=later(a,questions);
  if(later==null)return new Ground("BILLING_SILENT",state,null);
  if(!later.isEmpty())return new Ground("PAYS_LATER",state,null);
  if(why!=null)return new Ground("OVERRIDE",state,why);
  throw new WorkflowViolation(Set.of("NO_PRICE","NOT_CHARGED").contains(state)?"payment_price_missing":"payment_required");
 }
 @Override public Map<UUID,String> waiting(OperationWorkflow.Actor a,String kind,Map<UUID,UUID> services){
  if(services.isEmpty()||!inUse.getAsBoolean())return Map.of();
  if(core.scoped(a,()->FacilitySettingValues.number(core.jdbc,a.cell(),a.facility(),"M19",WAITS.get(kind)))!=1)return Map.of();
  List<Found> open=core.scoped(a,()->find(a,kind,List.copyOf(services.keySet()))).stream().filter(f->!SETTLED.contains(f.state())).toList();
  // The same two questions as ask(): the patient now, and the patient at the time of the order.
  List<Asked> questions=new ArrayList<>();List<UUID> of=new ArrayList<>();
  for(Found f:open){
   questions.add(new Asked(services.get(f.ref()),null));of.add(f.ref());
   if(f.open()!=null){questions.add(f.open());of.add(f.ref());}
  }
  Set<Integer> later=later(a,questions);
  if(later==null)return Map.of(); // Not known who is an emergency: nothing is refused, so nothing is shown as waiting.
  Map<UUID,String> out=new HashMap<>();
  for(Found f:open)out.put(f.ref(),f.state());
  for(int i:later)out.remove(of.get(i));
  return out;
 }
 /**
  * One charge. The bill it is on answers first; an open bill asks what covers the whole account. {@code unchecked}: only when the hospital makes services wait
  * for the check of a transfer, the bills already asked about; a bill with such money is not paid yet.
  */
 private String state(OperationWorkflow.Actor a,Map<String,Object> r,Map<UUID,String> accounts,Map<UUID,Boolean> unchecked){
  if(!"CHARGED".equals(r.get("item_status")))return "NO_PRICE";
  // Taken off the bill by a person, while the service itself still stands.
  if("REVERSED".equals(r.get("charge_status")))return "NOT_CHARGED";
  Supplier<String> account=()->accounts.computeIfAbsent((UUID)r.get("account_id"),x->clearance.derive(a,x).state());
  if("SETTLED".equals(r.get("invoice_status"))){
   // Closed by a credit note alone (money given back, or a bill taken back): nobody paid for the service. A gift is an exemption.
   if(!Boolean.TRUE.equals(r.get("given_back")))
    return unchecked!=null&&unchecked.computeIfAbsent((UUID)r.get("invoice_id"),x->clearance.uncheckedMoney(a,x))&&!Set.of("CREDIT","EXEMPT").contains(account.get())?"NOT_PAID":"PAID";
   return "EXEMPT".equals(account.get())?"EXEMPT":"NOT_PAID";
  }
  if(r.get("amount") instanceof Number n&&n.longValue()==0)return "EXEMPT";
  // The patient's own part of this bill is paid: another unpaid service of the visit does not hold this one.
  if("ISSUED".equals(r.get("invoice_status"))&&clearance.patientOwesNothing(a,(UUID)r.get("invoice_id")))return "INSURED";
  return switch(account.get()){
   case "PAID"->"PAID";
   case "INSURED"->"INSURED";
   case "CREDIT","EXEMPT"->"EXEMPT";
   default->"ISSUED".equals(r.get("invoice_status"))&&r.get("paid_minor") instanceof Number p&&p.longValue()>0?"PART_PAID":"NOT_PAID";
  };
 }
 /** The charges of one service together: settled only when each of them is. */
 static String together(List<String> found){
  if(found.isEmpty())return "NOT_CHARGED";
  Set<String> s=new TreeSet<>(found);
  if(s.size()==1)return s.iterator().next();
  Set<String> open=new TreeSet<>(s);open.removeAll(SETTLED);
  if(open.isEmpty())return s.contains("PAID")?"PAID":"INSURED";
  if(s.size()>open.size()||open.contains("PART_PAID"))return "PART_PAID";
  return "NOT_PAID";
 }
}
