package org.medicuria.operations.billing;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * An unpaid inpatient's discharge waits for the cashier (owner decision, 22 December 2026; V1325). The ward service asks {@link #encounter} before it
 * frees the bed; the cashier's and the finance manager's "Discharge clearance" cards read the same answer, so both always say the same thing.
 * Whether the wait applies at all is the ward's rule (clinical-core, discharge.payment_before_bed_release); a death and an urgent transfer never ask.
 *
 * Finished: nothing owed, paid, covered by an insurer's claim, approved credit or exemption, or released by hospital management. A release never
 * touches the ledger: the debt stays owed. Services of the stay without a price are never "nothing owed": the answer is CHARGES_TO_BE_PRICED, and the
 * bed waits for them while the setting {@value #UNPRICED_SETTING} is 1 (the default); at 0 the bed does not wait, and the cashier still sees the stay. A release needs one of the jobs of the M19 setting {@value #JOBS_SETTING}.
 */
@Service
public class DischargeClearance {
 private static final String T="medicuria_operations.";
 static final String JOBS_SETTING="discharge_release_jobs",TRANSFER_SETTING="discharge_accepts_unverified_transfer",UNPRICED_SETTING="discharge_waits_for_unpriced_services";
 private final BillingCore core;
 private final PaymentClearance clearance;
 public DischargeClearance(BillingCore core,PaymentClearance clearance){this.core=core;this.clearance=clearance;}

 /** {@code owedMinor} is what is left to pay, in {@code currency}; null when the open accounts are in several currencies (nothing is converted). */
 record Answer(String state,boolean cleared,String reference,Long owedMinor,String currency,/** Money is still owed, also when credit was approved or a payment is not checked yet. */boolean owes){}
 static final String NIGHT_LIST_SETTING="finance_lists_night_releases",NIGHT_REF="night:";
 private static final int SHOWN=200;

 /** The answer for one admission: every OPEN account of the patient that belongs to it or to no admission, the same accounts the card lists. Call inside the scoped transaction. */
 Answer answer(OperationWorkflow.Actor a,UUID encounter,UUID patient){
  List<UUID> accounts=core.jdbc.queryForList("SELECT account_id FROM "+T+"m19_accounts WHERE cell_id=? AND facility_id=? AND patient_ref=? AND status='OPEN' AND (encounter_ref IS NULL OR encounter_ref=?) ORDER BY created_at,account_id",
   UUID.class,a.cell(),a.facility(),patient,encounter);
  String state="NO_CHARGE",reference="nothing-owed:"+encounter;boolean cleared=true,exempt=false,owes=false;
  long owed=0;Set<String> currencies=new TreeSet<>();
  for(UUID account:accounts){
   PaymentClearance.Decision d=clearance.derive(a,account);
   exempt|="EXEMPT".equals(d.state());
   boolean disputed="DISPUTED".equals(d.state());
   if(d.obligation()==0&&!disputed)continue;
   long left=Math.max(0,d.obligation()-d.confirmed()-d.insured());
   owed+=left;owes|=left>0&&!"EXEMPT".equals(d.state());currencies.add(d.currency().trim());
   boolean ok=d.cleared()||transferCounts(a,account,d);
   // The first account that is not settled gives the reason of the wait.
   if(cleared){state=d.state();reference="account:"+account;cleared=ok;}
  }
  // Nothing else is owed, but services of the stay have no price: say so. An exempted patient owes nothing for them either.
  if(cleared&&!exempt&&unpriced(a,encounter,patient)){state="CHARGES_TO_BE_PRICED";reference="to-be-priced:"+encounter;cleared=FolioService.numberSetting(core,a,UNPRICED_SETTING)!=1;}
  Long amount=currencies.size()>1?null:Long.valueOf(owed);String currency=currencies.size()==1?currencies.iterator().next():null;
  if(!cleared){
   List<UUID> released=core.jdbc.queryForList("SELECT release_id FROM "+T+"m19_discharge_releases WHERE cell_id=? AND facility_id=? AND encounter_ref=? AND patient_ref=?",UUID.class,a.cell(),a.facility(),encounter,patient);
   if(!released.isEmpty())return new Answer("RELEASED",true,"release:"+released.getFirst(),amount,currency,owes);
  }
  return new Answer(state,cleared,reference,amount,currency,owes);
 }
 /** A captured service that no price covers yet: of this admission, or given during it without naming a visit. Another visit's services never hold this bed. */
 private boolean unpriced(OperationWorkflow.Actor a,UUID encounter,UUID patient){
  return Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM "+T+"m19_billable_items i WHERE i.cell_id=? AND i.facility_id=? AND i.patient_ref=? AND i.status='UNPRICED' AND "+EXPECTED+" AND (i.encounter_ref=? OR (i.encounter_ref IS NULL AND "+
   "i.occurred_at>=(SELECT min(s.admitted_at) FROM "+T+"m19_inpatient_stays s WHERE s.cell_id=i.cell_id AND s.facility_id=i.facility_id AND s.encounter_ref=? AND s.patient_ref=i.patient_ref))))",
   Boolean.class,a.cell(),a.facility(),patient,encounter,encounter));
 }
 /**
  * Is a price expected for this unpriced service {@code i}? Tests, imaging, medicines, bed days, doses and procedures: always. A service many hospitals do not
  * bill apart (registration, the bed itself beside the bed day, a ward round, a birth, an antenatal visit, a transfusion, an ambulance trip, the mortuary, a specialty session): only once the hospital
  * has priced one of that kind. A consultation: not when the fee is taken at the arrival. A service whose price is zero is free, not unpriced.
  */
 private static final String MAPPED="EXISTS(SELECT 1 FROM "+T+"m19_service_tariffs st WHERE st.cell_id=i.cell_id AND st.facility_id=i.facility_id AND st.status='ACTIVE' AND st.source_kind=",
  EXPECTED="i.reason IS DISTINCT FROM 'zero_value_charge' AND (i.source_kind NOT IN('REGISTRATION','BED','WARD_ROUND','BIRTH','ANTENATAL','TRANSFUSION','AMBULANCE','MORTUARY','SPECIALTY') OR "+MAPPED+"i.source_kind)) "+
   "AND (i.source_kind<>'CONSULTATION' OR NOT "+MAPPED+"'"+ConsultationFeeService.KIND+"'))";
 /** Setting on (shipped): a transfer or mobile payment the cashier recorded ends the wait at once and is checked by a second person afterwards. Money an operator has not confirmed yet never counts. */
 private boolean transferCounts(OperationWorkflow.Actor a,UUID account,PaymentClearance.Decision d){
  if(!"UNVERIFIED_ELECTRONIC".equals(d.state())||d.confirmed()+d.unverified()+d.insured()<d.obligation())return false;
  if(FolioService.numberSetting(core,a,TRANSFER_SETTING)!=1)return false;
  Long open=core.jdbc.queryForObject("SELECT count(*) FROM "+T+"m19_payments p JOIN "+T+"m19_invoices i ON i.cell_id=p.cell_id AND i.facility_id=p.facility_id AND i.invoice_id=p.invoice_id "+
   "WHERE p.cell_id=? AND p.facility_id=? AND i.account_id=? AND p.status NOT IN('CONFIRMED','FAILED')",Long.class,a.cell(),a.facility(),account);
  return open!=null&&open==0;
 }

 /** For the ward service only: a state and a reference, no amount and no name. */
 public Map<String,Object> encounter(OperationWorkflow.Actor a,UUID encounter,UUID patient){
  a.require("m19:clearance_read");
  return core.scoped(a,()->{
   Answer x=answer(a,encounter,patient);
   return Map.of("encounterRef",encounter.toString(),"state",x.state(),"cleared",x.cleared(),"decisionRef",x.reference());
  });
 }

 /**
  * The ward may let this unpaid patient leave tonight. What they owe now is kept and named in the reference, which the ward stores with its release:
  * finance reads that amount as "owed at leaving". Asked again while nothing changed, the same row is named. Call inside the scoped transaction.
  */
 Map<String,Object> nightAnswer(OperationWorkflow.Actor a,UUID encounter,UUID patient,Map<String,Object> night){
  Answer x=answer(a,encounter,patient);
  if(x.cleared())return Map.of(); // paid meanwhile: the next question says so
  UUID id=core.jdbc.query("SELECT answer_id,billing_state,owed_minor,currency FROM "+T+"m19_night_answers WHERE cell_id=? AND facility_id=? AND encounter_ref=? AND patient_ref=? ORDER BY answered_at DESC,answer_id LIMIT 1",
   (r,i)->x.state().equals(r.getString(2))&&Objects.equals(x.owedMinor(),r.getObject(3,Long.class))&&Objects.equals(x.currency(),r.getString(4))?r.getObject(1,UUID.class):null,
   a.cell(),a.facility(),encounter,patient).stream().filter(Objects::nonNull).findFirst().orElse(null);
  if(id==null){
   id=UUID.randomUUID();
   core.jdbc.update("INSERT INTO "+T+"m19_night_answers(cell_id,facility_id,answer_id,encounter_ref,patient_ref,billing_state,owed_minor,currency) VALUES(?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),id,encounter,patient,x.state(),x.owedMinor(),x.currency());
  }
  return Map.of("state",x.state(),"decisionRef",NIGHT_REF+id,"wardMayRelease",true,"night",night);
 }
 /** One night release of the ward's own record (capture worker). */
 record NightRelease(UUID check,UUID encounter,UUID patient,Instant at,UUID by,String reason,String state,String reference){}
 /** Copies a night release once; the ward's record never changes. */
 void copyNightRelease(UUID cell,UUID facility,NightRelease n){
  UUID answer=null;
  if(n.reference()!=null&&n.reference().startsWith(NIGHT_REF))try{answer=UUID.fromString(n.reference().substring(NIGHT_REF.length()));}catch(IllegalArgumentException unknown){/* the amount at leaving stays unknown */}
  UUID named=answer;
  core.scoped(ChargeCaptureService.principal(cell,facility),()->core.jdbc.update("INSERT INTO "+T+"m19_night_releases(cell_id,facility_id,check_ref,encounter_ref,patient_ref,released_at,released_by,reason,billing_state,answer_id) "+
   "VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(cell_id,facility_id,check_ref) DO NOTHING",cell,facility,n.check(),n.encounter(),n.patient(),Timestamp.from(n.at()),n.by(),n.reason(),n.state(),named));
 }

 /** The caller's job that may release a patient who cannot pay, if there is one. Call inside the scoped transaction. */
 private Optional<String> releaseJob(OperationWorkflow.Actor a){
  for(String job:new TreeSet<>(FolioService.codesSetting(core,a,JOBS_SETTING)))
   if(Boolean.TRUE.equals(core.jdbc.queryForObject("SELECT "+T+"m19_holds_job(?,?,?,?)",Boolean.class,a.cell(),a.facility(),a.actor(),job)))return Optional.of(job);
  return Optional.empty();
 }
 /** Hospital management lets a patient who cannot pay leave. One release per admission; the reason, the person and the job are kept, the debt stays. */
 public Map<String,Object> release(Cmd c,UUID encounter,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();
  Body b=Body.of(raw,"patientRef","reason");
  UUID patient=b.uuid("patientRef");String reason=b.text("reason",500);
  if(reason.length()<3)throw BillingException.bad("invalid_reason");
  return core.command(c,BillingCore.fingerprint("discharge.release","encounter",encounter,"patient",patient,"reason",reason),()->{
   String job=releaseJob(a).orElseThrow(()->BillingException.denied("discharge_release_not_allowed"));
   if(core.jdbc.queryForList("SELECT 1 FROM "+T+"m19_inpatient_stays WHERE cell_id=? AND facility_id=? AND encounter_ref=? AND patient_ref=? AND released_at IS NULL",Integer.class,a.cell(),a.facility(),encounter,patient).isEmpty())
    throw BillingException.conflict("patient_not_in_a_bed");
   Answer now=answer(a,encounter,patient);
   if(now.cleared())throw BillingException.conflict("discharge_already_cleared");
   UUID id=UUID.randomUUID();
   try{core.jdbc.update("INSERT INTO "+T+"m19_discharge_releases(cell_id,facility_id,release_id,encounter_ref,patient_ref,reason,billing_state,released_by,released_job,command_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),id,encounter,patient,reason,now.state(),a.actor(),job,c.id());}
   catch(DuplicateKeyException e){throw BillingException.conflict("discharge_already_cleared");}
   core.event(c,"DISCHARGE_RELEASE",id,"RELEASED",now.state(),"RELEASED","m19.discharge.released",Map.of("encounterRef",encounter.toString(),"patientRef",patient.toString(),"job",job));
   return Map.of("releaseId",id.toString(),"encounterRef",encounter.toString(),"state","RELEASED","cleared",true);
  });
 }

 /**
  * The admitted patients whose bed cannot be freed yet or whose services have no price, those with a signed discharge first (at most 200), and whether the caller may release one.
  * {@code left}: patients who are gone and still owe. {@code ground} says how they left: ABSCONDED, without telling anyone (the latest 200 such stays are
  * read), or NIGHT_RELEASE, let go by the ward at night (setting {@value #NIGHT_LIST_SETTING}), with who allowed it, the reason and what was owed then. Their
  * bed is free already, so nothing waits; the debt stays owed. A line goes when nothing is owed any more; a {@link Period} still shows it.
  * Open to the billing readers and to the jobs that may release: the hospital director has no other billing right.
  */
 public Map<String,Object> waiting(OperationWorkflow.Actor a){
  return waiting(a,null);
 }
 /** Two moments, from and until before; the days are the hospital's ({@link FolioService#hospitalDays}). */
 record Period(Instant from,Instant to){}
 /** With a period: everybody the ward let go unpaid at night in it, also those who paid since, and nobody else. Same readers. */
 public Map<String,Object> waiting(OperationWorkflow.Actor a,Period period){
  return core.scoped(a,()->{
   boolean may=releaseJob(a).isPresent();
   if(!may)a.require("m19:read");
   Left night=nightReleases(a,period);
   List<Map<String,Object>> items=List.of(),left=new ArrayList<>(night.rows());
   if(period==null){
    items=unsettled(a,"s.released_at IS NULL ORDER BY s.discharge_signed_at NULLS LAST,s.admitted_at,s.stay_ref");
    Set<Object> listed=new HashSet<>();for(Map<String,Object> x:night.rows())listed.add(x.get("encounterRef"));
    for(Map<String,Object> x:unsettled(a,"s.release_reason='ABSCONDED' ORDER BY s.released_at DESC,s.stay_ref"))if(!listed.contains(x.get("encounterRef"))){x.put("ground","ABSCONDED");left.add(x);}
   }
   // Reading patient names is a disclosure: recorded with who read the list and the patients shown (same rule as the other cashier lists).
   List<String> named=java.util.stream.Stream.concat(items.stream(),left.stream()).filter(x->x.get("patientName")!=null).map(x->x.get("patientRef").toString()).distinct().sorted().toList();
   if(!named.isEmpty())core.event(new Cmd(a,UUID.randomUUID()),"PATIENT_LABELS",a.facility(),"DISCLOSED",null,null,null,Map.of("list","DISCHARGES_WAITING","patients",named));
   Map<String,Object> out=new LinkedHashMap<>();out.put("mayRelease",may);out.put("items",items);out.put("left",left);out.put("leftMore",night.more());return out;
  });
 }
 private record Left(List<Map<String,Object>> rows,boolean more){}
 /** The ward's night releases, the latest first: those who still owe, or with a period everybody in it. More than the list holds is said, never hidden. */
 private Left nightReleases(OperationWorkflow.Actor a,Period period){
  Instant from=period==null?null:period.from(),to=period==null?null:period.to();
  if(FolioService.numberSetting(core,a,NIGHT_LIST_SETTING)!=1)return new Left(List.of(),false);
  List<Map<String,Object>> out=new ArrayList<>();
  for(int at=0;;at+=SHOWN){
   List<Map<String,Object>> page=core.jdbc.queryForList("SELECT n.encounter_ref,n.patient_ref,n.released_at,n.released_by,n.reason,q.owed_minor,q.currency,l.display_name,s.ward_code,s.ward_name,s.bed_code FROM "+T+"m19_night_releases n "+
    "LEFT JOIN "+T+"m19_night_answers q ON q.cell_id=n.cell_id AND q.facility_id=n.facility_id AND q.answer_id=n.answer_id AND q.encounter_ref=n.encounter_ref "+
    "LEFT JOIN "+T+"m19_patient_labels l ON l.cell_id=n.cell_id AND l.facility_id=n.facility_id AND l.patient_ref=n.patient_ref "+
    // the last bed of the admission is the one the patient left
    "LEFT JOIN LATERAL (SELECT k.ward_code,k.ward_name,k.bed_code FROM "+T+"m19_inpatient_stays k WHERE k.cell_id=n.cell_id AND k.facility_id=n.facility_id AND k.encounter_ref=n.encounter_ref ORDER BY k.admitted_at DESC,k.stay_ref LIMIT 1) s ON true "+
    "WHERE n.cell_id=? AND n.facility_id=? AND n.released_at>=COALESCE(?::timestamptz,'-infinity') AND n.released_at<COALESCE(?::timestamptz,'infinity') ORDER BY n.released_at DESC,n.check_ref LIMIT "+SHOWN+" OFFSET ?",
    a.cell(),a.facility(),from==null?null:Timestamp.from(from),to==null?null:Timestamp.from(to),at);
   for(Map<String,Object> r:page){
    UUID encounter=(UUID)r.get("encounter_ref"),patient=(UUID)r.get("patient_ref");
    Answer x=answer(a,encounter,patient);
    // Approved credit or an unchecked transfer lets a patient go, but the money is still owed: the line stays until it is paid or written off.
    if(from==null&&x.cleared()&&!x.owes()&&!"CHARGES_TO_BE_PRICED".equals(x.state()))continue;
    if(out.size()==SHOWN)return new Left(out,true);
    Map<String,Object> m=new LinkedHashMap<>();
    m.put("ground","NIGHT_RELEASE");m.put("encounterRef",encounter.toString());m.put("patientRef",patient.toString());m.put("patientName",r.get("display_name"));
    m.put("wardCode",r.get("ward_code"));m.put("wardName",r.get("ward_name"));m.put("bedCode",r.get("bed_code"));
    m.put("leftAt",((Timestamp)r.get("released_at")).toInstant().toString());m.put("state",x.state());m.put("cleared",x.cleared());m.put("owedMinor",x.owedMinor());m.put("currency",x.currency());
    m.put("owedAtLeavingMinor",r.get("owed_minor"));m.put("currencyAtLeaving",r.get("currency"));
    m.put("allowedBy",r.get("released_by").toString());m.put("reason",r.get("reason"));
    out.add(m);
   }
   if(page.size()<SHOWN)return new Left(out,false);
  }
 }
 /** The stays chosen by {@code which} (a constant of this class, never a caller's text) whose bill is not settled. Call inside the scoped transaction. */
 private List<Map<String,Object>> unsettled(OperationWorkflow.Actor a,String which){
  List<Map<String,Object>> out=new ArrayList<>();
  for(Map<String,Object> s:core.jdbc.queryForList("SELECT s.encounter_ref,s.patient_ref,s.ward_code,s.ward_name,s.bed_code,s.discharge_signed_at,s.released_at,l.display_name FROM "+T+"m19_inpatient_stays s "+
    "LEFT JOIN "+T+"m19_patient_labels l ON l.cell_id=s.cell_id AND l.facility_id=s.facility_id AND l.patient_ref=s.patient_ref "+
    "WHERE s.cell_id=? AND s.facility_id=? AND "+which+" LIMIT 200",a.cell(),a.facility())){
   UUID encounter=(UUID)s.get("encounter_ref"),patient=(UUID)s.get("patient_ref");
   Answer x=answer(a,encounter,patient);
   if(x.cleared()&&!"CHARGES_TO_BE_PRICED".equals(x.state()))continue; // a missing price is always shown, also where the bed does not wait for it
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("encounterRef",encounter.toString());m.put("patientRef",patient.toString());m.put("patientName",s.get("display_name"));
   m.put("wardCode",s.get("ward_code"));m.put("wardName",s.get("ward_name"));m.put("bedCode",s.get("bed_code"));
   m.put("dischargeSignedAt",s.get("discharge_signed_at") instanceof Timestamp t?t.toInstant().toString():null);
   m.put("leftAt",s.get("released_at") instanceof Timestamp t?t.toInstant().toString():null);
   m.put("state",x.state());m.put("cleared",x.cleared());m.put("owedMinor",x.owedMinor());m.put("currency",x.currency());
   out.add(m);
  }
  return out;
 }

 /** The discharges the ward has signed and not finished (admission and time). An open stay that is not in the list is no longer signed. */
 void markSigned(UUID cell,UUID facility,Map<UUID,Instant> signed){
  OperationWorkflow.Actor a=ChargeCaptureService.principal(cell,facility);
  core.scoped(a,()->{
   for(UUID gone:core.jdbc.queryForList("SELECT encounter_ref FROM "+T+"m19_inpatient_stays WHERE cell_id=? AND facility_id=? AND released_at IS NULL AND discharge_signed_at IS NOT NULL",UUID.class,cell,facility))
    if(!signed.containsKey(gone))core.jdbc.update("UPDATE "+T+"m19_inpatient_stays SET discharge_signed_at=NULL WHERE cell_id=? AND facility_id=? AND encounter_ref=? AND released_at IS NULL",cell,facility,gone);
   signed.forEach((encounter,at)->core.jdbc.update("UPDATE "+T+"m19_inpatient_stays SET discharge_signed_at=? WHERE cell_id=? AND facility_id=? AND encounter_ref=? AND released_at IS NULL AND discharge_signed_at IS DISTINCT FROM ?",
    Timestamp.from(at),cell,facility,encounter,Timestamp.from(at)));
   return Boolean.TRUE;
  });
 }
}
