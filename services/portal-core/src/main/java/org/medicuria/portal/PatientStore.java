package org.medicuria.portal;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.medicuria.portal.PatientPorts.*;
import org.medicuria.portal.PortalStore.Reply;
import org.medicuria.portal.Rules.*;
import static org.medicuria.portal.Rules.*;

/** Patient-facing operations. Every call runs as a PatientSession (never a staff actor), and every data
 * access goes through PortalStore.decide (own/proxy account, live grant, configured scope, released result)
 * plus the M32 consent port. Defaults of all ports refuse, so nothing is reachable until owners wire them. */
@Component
public class PatientStore {
 public static final String SCOPE_RECORD="VIEW_RECORD",SCOPE_APPOINTMENTS="MANAGE_APPOINTMENTS",
  SCOPE_MESSAGES="SEND_MESSAGES",SCOPE_BILLING="VIEW_BILLING",SCOPE_PREFERENCES="MANAGE_PREFERENCES",
  SCOPE_CORRECTIONS="REQUEST_CORRECTION";
 public record Appointment(UUID subject,String serviceCode,String locationRef,Instant windowStart,Instant windowEnd,
   String contactChannel){
  public Appointment{
   serviceCode=code(serviceCode);
   if(locationRef!=null)locationRef=ref(locationRef);
   if(contactChannel!=null)contactChannel=code(contactChannel);
   Objects.requireNonNull(windowStart);Objects.requireNonNull(windowEnd);
   if(!windowEnd.isAfter(windowStart))throw new Problem("invalid_window");
  }
 }
 public record Decision(long expectedVersion,boolean confirm,String appointmentRef,Instant startsAt,
   Instant checkinOpensAt,Instant checkinClosesAt,String preparationRef,String cancellationPolicyRef,String reason){
  public Decision{
   if(expectedVersion<1)throw new Problem("invalid_version");
   if(confirm){
    appointmentRef=ref(appointmentRef);Objects.requireNonNull(startsAt);
    if(preparationRef!=null)preparationRef=ref(preparationRef);
    if(cancellationPolicyRef!=null)cancellationPolicyRef=ref(cancellationPolicyRef);
    if(checkinOpensAt!=null&&checkinClosesAt!=null&&!checkinClosesAt.isAfter(checkinOpensAt))
     throw new Problem("invalid_window");
   }else reason=code(reason);
  }
 }
 public record Cancel(long expectedVersion,String reason){
  public Cancel{if(expectedVersion<1)throw new Problem("invalid_version");reason=code(reason);}
 }
 public record NewThread(UUID subject,String teamCode,String subjectLine,String body,List<String> attachmentRefs){
  public NewThread{
   teamCode=code(teamCode);subjectLine=text(subjectLine,120);body=text(body,4000);attachmentRefs=refs(attachmentRefs);
  }
 }
 public record Post(String body,List<String> attachmentRefs){
  public Post{body=text(body,4000);attachmentRefs=refs(attachmentRefs);}
 }
 /** A patient reply names the care team shown with the thread, so a reply written for another thread is refused. */
 public record PatientPost(String teamCode,String body,List<String> attachmentRefs){
  public PatientPost{teamCode=code(teamCode);body=text(body,4000);attachmentRefs=refs(attachmentRefs);}
 }
 public record Preferences(UUID subject,long expectedVersion,String languageCode,List<String> channels,
   List<String> privacyFlags){
  public Preferences{
   if(expectedVersion<0)throw new Problem("invalid_version");
   if(languageCode==null||!languageCode.matches("[a-z]{2,3}(-[A-Za-z0-9]{2,8})*"))throw new Problem("invalid_language");
   channels=codes(channels);privacyFlags=codes(privacyFlags);
  }
 }
 /** A patient correction names a record item they were shown (a released resource) and says, in their own words, what is wrong. */
 public record Correction(UUID subject,String targetRef,String statementText){
  public Correction{
   targetRef=ref(targetRef);
   if(statementText==null||statementText.strip().length()<3||statementText.length()>2000)throw new Problem("invalid_text");
  }
 }
 /** Null when the reference is not a scheduling booking (an older entry typed by hand). */
 private static UUID uuid(Object ref){try{return ref==null?null:UUID.fromString(ref.toString());}catch(IllegalArgumentException e){return null;}}
 static String text(String s,int max){
  if(s==null||s.strip().isEmpty()||s.length()>max)throw new Problem("invalid_text");
  return s;
 }
 static List<String> refs(List<String> in){
  if(in==null)return List.of();
  if(in.size()>5)throw new Problem("too_many_attachments");
  return in.stream().map(Rules::ref).distinct().toList();
 }
 static List<String> codes(List<String> in){
  if(in==null)return List.of();
  if(in.size()>16)throw new Problem("invalid_codes");
  return in.stream().map(Rules::code).distinct().sorted().toList();
 }

 private final PortalStore store;private final JdbcTemplate jdbc;private final Clock clock;
 private final ConsentPort consent;private final SlotCatalog slots;private final BillingSource billing;
 private final CurrencyNamesSource currencyNames;
 public PatientStore(PortalStore store,JdbcTemplate jdbc,Clock clock,ConsentPort consent,SlotCatalog slots,
   BillingSource billing){
  this(store,jdbc,clock,consent,slots,billing,(c,f)->List.of());
 }
 @org.springframework.beans.factory.annotation.Autowired
 public PatientStore(PortalStore store,JdbcTemplate jdbc,Clock clock,ConsentPort consent,SlotCatalog slots,
   BillingSource billing,CurrencyNamesSource currencyNames){
  this.store=store;this.jdbc=jdbc;this.clock=clock;this.consent=consent;this.slots=slots;this.billing=billing;
  this.currencyNames=currencyNames;
 }
 private static Actor actor(PatientSession s){return new Actor(s.accountId(),s.cell(),s.facility(),Set.of());}

 /** Resolve acting-for subject (null = own) and enforce account, grant, scope, release and consent. */
 private UUID authorize(PatientSession s,Actor a,UUID requested,String scope,String resource,boolean consentNeeded){
  var rows=jdbc.queryForList("SELECT subject_ref FROM medicuria_portal.accounts WHERE cell_id=? AND facility_id=? AND id=?",
   a.cell(),a.facility(),s.accountId());
  if(rows.isEmpty())throw new Problem("account_not_found");
  UUID own=(UUID)rows.get(0).get("subject_ref");
  UUID subject=requested==null?own:requested;
  String reason=store.decide(a,s.accountId(),subject,scope,resource);
  if(!"ALLOWED".equals(reason))throw new Problem(reason.toLowerCase(Locale.ROOT));
  // Drawing 20 "Consents and family" (V330): acting for another patient is refused when that patient's newest FAMILY_SHARING choice
  // is a withdrawal. No choice recorded leaves the proxy grant in charge (a guardian of a child or of a patient who cannot choose).
  if(!subject.equals(own)&&familySharingWithdrawn(a,subject))throw new Problem("consent_withdrawn");
  if(consentNeeded||!subject.equals(own)){
   boolean ok;
   try{ok=consent.permits(a.cell(),a.facility(),subject,s.accountId(),scope);}
   catch(RuntimeException e){ok=false;}
   if(!ok)throw new Problem("consent_unverified");
  }
  return subject;
 }
 /** True when the subject's newest FAMILY_SHARING portal consent choice is a withdrawal (append-only rows, newest in force). */
 boolean familySharingWithdrawn(Actor a,UUID subject){
  var r=jdbc.queryForList("SELECT given FROM medicuria_portal.consent_choices WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
   "AND consent_code='FAMILY_SHARING' ORDER BY created_at DESC,id DESC LIMIT 1",Boolean.class,a.cell(),a.facility(),subject);
  return !r.isEmpty()&&Boolean.FALSE.equals(r.getFirst());
 }
 private List<Object> jsonRows(String sql,Object... args){
  List<Object> out=new ArrayList<>();
  for(String r:jdbc.queryForList(sql,String.class,args))out.add(store.decode(r));
  return out;
 }
 private static final String APPT_COLS="jsonb_build_object('id',id,'status',status,'serviceCode',service_code,"+
  "'locationRef',location_ref,'windowStart',window_start,'windowEnd',window_end,'startsAt',starts_at,"+
  "'appointmentRef',appointment_ref,'checkinOpensAt',checkin_opens_at,'checkinClosesAt',checkin_closes_at,"+
  "'preparationRef',preparation_ref,'cancellationPolicyRef',cancellation_policy_ref,'declineReason',decline_reason,"+
  "'version',version,'createdAt',created_at,'updatedAt',updated_at)::text";

 // ---- S01 home: only sections the caller may see are populated
 public Map<String,Object> home(PatientSession s,UUID requested){
  Actor a=actor(s);
  return store.scoped(a,()->{
   Map<String,Object> out=new LinkedHashMap<>();
   Map<String,Object> sections=new LinkedHashMap<>();
   UUID subject=null;
   for(String scope:List.of(SCOPE_APPOINTMENTS,SCOPE_MESSAGES,SCOPE_RECORD,SCOPE_PREFERENCES)){
    Map<String,Object> sec=new LinkedHashMap<>();
    try{
     UUID sub=authorize(s,a,requested,scope,null,SCOPE_RECORD.equals(scope));
     subject=sub;
     long n=switch(scope){
      case SCOPE_APPOINTMENTS->count("SELECT count(*) FROM medicuria_portal.appointment_requests WHERE cell_id=? AND facility_id=? "+
        "AND subject_ref=? AND status IN ('REQUESTED','CONFIRMED')",a,sub);
      case SCOPE_MESSAGES->count("SELECT count(*) FROM medicuria_portal.messages m JOIN medicuria_portal.message_threads t ON "+
        "t.id=m.thread_id AND t.cell_id=m.cell_id AND t.facility_id=m.facility_id WHERE m.cell_id=? AND m.facility_id=? "+
        "AND t.subject_ref=? AND m.sender_kind='STAFF' AND m.read_at IS NULL",a,sub);
      case SCOPE_RECORD->jdbc.queryForObject("SELECT count(*) FROM medicuria_portal.result_releases WHERE cell_id=? AND facility_id=? "+
        "AND subject_ref=? AND status='RELEASED' AND updated_at<=?",Long.class,a.cell(),a.facility(),sub,store.shownUntil(a));
      default->count("SELECT count(*) FROM medicuria_portal.correction_requests WHERE cell_id=? AND facility_id=? "+
        "AND subject_ref=? AND status='OPEN'",a,sub);
     };
     sec.put("allowed",true);sec.put("count",n);
    }catch(Problem p){sec.put("allowed",false);sec.put("reason",p.code());}
    sections.put(scope,sec);
   }
   out.put("subject",subject==null?null:subject.toString());
   out.put("sections",sections);
   // The people this account may act for: live, unrevoked grants only. Names belong to M01 and are not held here.
   Timestamp now=Timestamp.from(clock.instant());
   Map<String,Map<String,Object>> dependants=new LinkedHashMap<>();
   for(var g:jdbc.queryForList("SELECT subject_ref,relationship_code FROM medicuria_portal.proxy_grants WHERE cell_id=? AND facility_id=? "+
     "AND proxy_account_id=? AND status='ACTIVE' AND effective_at<=? AND expires_at>? ORDER BY effective_at,subject_ref",
     a.cell(),a.facility(),s.accountId(),now,now)){
    if(store.closedByDeath(a,(UUID)g.get("subject_ref")))continue; // a person who died is no longer offered to act for
    String id=String.valueOf(g.get("subject_ref"));
    dependants.computeIfAbsent(id,k->{Map<String,Object> m=new LinkedHashMap<>();m.put("patientId",k);m.put("relationship",g.get("relationship_code"));return m;});
   }
   out.put("proxySubjects",new ArrayList<>(dependants.values()));
   return out;
  });
 }
 private long count(String sql,Actor a,UUID subject){
  Long n=jdbc.queryForObject(sql,Long.class,a.cell(),a.facility(),subject);
  return n==null?0:n;
 }

 // ---- S02 health record: what staff released. Titles and pages come from the document archive, always after the portal's own access check.
 private static final String DOCUMENT="m31-document:";
 public Map<String,Object> record(PatientSession s,UUID requested){
  Actor a=actor(s);
  Map<String,Object> out=store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_RECORD,null,true);
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("subject",sub.toString());
   m.put("items",jsonRows("SELECT jsonb_build_object('releaseId',id,'resourceRef',resource_ref,'releasedAt',updated_at)::text "+
    "FROM medicuria_portal.result_releases WHERE cell_id=? AND facility_id=? AND subject_ref=? AND status='RELEASED' "+
    "AND updated_at<=? ORDER BY updated_at DESC,id LIMIT 100",a.cell(),a.facility(),sub,store.shownUntil(a)));
   m.put("contentSource","not_connected");
   return m;
  });
  title(a,out);
  return out;
 }
 /** Adds the documents' titles. When the archive does not answer, the list is still shown and says that the titles are missing. */
 private void title(Actor a,Map<String,Object> out){
  @SuppressWarnings("unchecked") var items=(List<Map<String,Object>>)(List<?>)out.get("items");
  if(items.stream().noneMatch(i->String.valueOf(i.get("resourceRef")).startsWith(DOCUMENT)))return;
  try{
   Map<String,Object> titles=new HashMap<>();
   for(var d:documents.signed(a.cell(),a.facility(),UUID.fromString((String)out.get("subject"))))titles.put(DOCUMENT+d.get("itemId"),d.get("title"));
   for(var i:items){Object t=titles.get(String.valueOf(i.get("resourceRef")));if(t!=null)i.put("title",t);}
   out.put("contentSource","documents");
  }catch(Problem p){if(!"document_store_not_configured".equals(p.code()))out.put("contentSource","unavailable");}
 }
 /**
  * Opens one released item. The page is fetched outside the transaction, then the access is checked again and the opening recorded before anything is
  * handed over: a consent or release withdrawn in between still stops it, and no page is shown without its audit record.
  */
 public Map<String,Object> openRecord(PatientSession s,UUID requested,String resource){
  Actor a=actor(s);
  ref(resource);
  UUID sub=store.scoped(a,()->authorize(s,a,requested,SCOPE_RECORD,resource,true));
  Map<String,Object> page=page(a,sub,resource);
  return store.scoped(a,()->{
   authorize(s,a,requested,SCOPE_RECORD,resource,true);
   var release=jdbc.queryForMap("SELECT id,version FROM medicuria_portal.result_releases WHERE cell_id=? AND facility_id=? AND subject_ref=? AND resource_ref=? AND status='RELEASED'",
    a.cell(),a.facility(),sub,resource);
   store.event(a,UUID.randomUUID(),"release",(UUID)release.get("id"),"OPENED",((Number)release.get("version")).longValue(),Map.of("subjectRef",sub.toString(),"contentShown",!page.isEmpty()));
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("subject",sub.toString());out.put("resourceRef",resource);out.put("released",true);
   out.put("contentSource",page.isEmpty()?"not_connected":"documents");
   for(String k:List.of("title","language","signedAt","html"))if(page.get(k)!=null)out.put(k,page.get(k));
   return out;
  });
 }
 /** Empty when this hospital has no link to the archive, or the item is not an archived document. An archive that does not answer is a Problem. */
 private Map<String,Object> page(Actor a,UUID subject,String resource){
  if(!resource.startsWith(DOCUMENT))return Map.of();
  UUID id=uuid(resource.substring(DOCUMENT.length()));
  if(id==null)return Map.of();
  try{return documents.signed(a.cell(),a.facility(),subject,id);}
  catch(Problem p){if("document_store_not_configured".equals(p.code()))return Map.of();throw p;}
 }

 // ---- S03 / S04 appointments
 public List<Map<String,Object>> freeSlots(PatientSession s,UUID requested,String service,Instant from,Instant to){
  Actor a=actor(s);code(service);
  return store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_APPOINTMENTS,null,false);
   if(!store.configured(a,"SERVICE",service))throw new Problem("service_not_configured");
   return slots.slots(a.cell(),a.facility(),service,from,to);
  });
 }
 // ---- configured choices for the patient forms: the same access check as the screen that uses them
 /** Empty while the hospital takes no requests from patients: the form then has nothing to choose. */
 public List<String> services(PatientSession s,UUID requested){
  List<String> open=choices(s,requested,SCOPE_APPOINTMENTS,"SERVICE");
  return store.scoped(actor(s),()->requestsOpen(actor(s)))?open:List.of();
 }
 private boolean requestsOpen(Actor a){return Boolean.TRUE.equals(store.setting(a,"m18.patientAppointmentRequests"));}
 public List<String> teams(PatientSession s,UUID requested){return choices(s,requested,SCOPE_MESSAGES,"TEAM");}
 private List<String> choices(PatientSession s,UUID requested,String scope,String kind){
  Actor a=actor(s);
  return store.scoped(a,()->{
   authorize(s,a,requested,scope,null,false);
   return jdbc.queryForList("SELECT code FROM medicuria_portal.config_values WHERE cell_id=? AND facility_id=? "+
    "AND kind=? AND active ORDER BY code LIMIT 200",String.class,a.cell(),a.facility(),kind);
  });
 }
 /**
  * The patient asks for an appointment in a time window. Refused for a service the hospital has not opened to the portal, or a window already past.
  * Staff confirm or decline it later.
  */
 public Reply requestAppointment(PatientSession s,UUID key,Appointment r){
  Actor a=actor(s);
  if(r==null)throw new Problem("invalid_appointment");
  return store.command(a,key,"PATIENT_APPOINTMENT",r,()->{
   UUID sub=authorize(s,a,r.subject(),SCOPE_APPOINTMENTS,null,false);
   if(!requestsOpen(a))throw new Problem("appointment_requests_off");
   if(!store.configured(a,"SERVICE",r.serviceCode()))throw new Problem("service_not_configured");
   if(!r.windowEnd().isAfter(clock.instant()))throw new Problem("window_in_past");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_portal.appointment_requests(id,cell_id,facility_id,subject_ref,requested_by,service_code,"+
    "location_ref,window_start,window_end,contact_channel) VALUES(?,?,?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),sub,
    s.accountId(),r.serviceCode(),r.locationRef(),Timestamp.from(r.windowStart()),Timestamp.from(r.windowEnd()),r.contactChannel());
   store.event(a,key,"appointment",id,"REQUEST",1);
   return new Reply(201,store.result("appointment_requests",a,id));
  });
 }
 public List<Object> appointments(PatientSession s,UUID requested){
  Actor a=actor(s);
  return store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_APPOINTMENTS,null,false);
   return jsonRows("SELECT "+APPT_COLS+" FROM medicuria_portal.appointment_requests WHERE cell_id=? AND facility_id=? "+
    "AND subject_ref=? ORDER BY created_at DESC,id LIMIT 100",a.cell(),a.facility(),sub);
  });
 }
 /** One request of this patient, with whether check-in is open now. Another person's request answers "not found". */
 public Map<String,Object> appointment(PatientSession s,UUID requested,UUID id){
  Actor a=actor(s);
  return store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_APPOINTMENTS,null,false);
   var rows=jsonRows("SELECT "+APPT_COLS+" FROM medicuria_portal.appointment_requests WHERE cell_id=? AND facility_id=? "+
    "AND subject_ref=? AND id=?",a.cell(),a.facility(),sub,id);
   if(rows.isEmpty())throw new Problem("not_found");
   @SuppressWarnings("unchecked") Map<String,Object> m=new LinkedHashMap<>((Map<String,Object>)rows.get(0));
   m.put("checkinEligible",eligible(m));
   return m;
  });
 }
 private boolean eligible(Map<String,Object> m){
  if(!"CONFIRMED".equals(m.get("status"))||m.get("checkinOpensAt")==null||m.get("checkinClosesAt")==null)return false;
  Instant now=clock.instant();
  Instant open=java.time.OffsetDateTime.parse(String.valueOf(m.get("checkinOpensAt"))).toInstant();
  Instant close=java.time.OffsetDateTime.parse(String.valueOf(m.get("checkinClosesAt"))).toInstant();
  return !now.isBefore(open)&&now.isBefore(close);
 }
 private volatile BookingCancelSource bookings=BookingCancelSource.NOT_CONNECTED;
 @org.springframework.beans.factory.annotation.Autowired(required=false)
 public void bookingCancelSource(BookingCancelSource source){if(source!=null)this.bookings=source;}
 /**
  * The patient cancels a request or a confirmed appointment, with a reason. The booking behind a confirmed one is cancelled at scheduling first: the
  * patient is told "cancelled" only when the place is really free. If the portal's own step is lost after that, a retry finds the booking cancelled.
  */
 public Reply cancelAppointment(PatientSession s,UUID key,UUID requested,UUID id,Cancel c){
  Actor a=actor(s);
  if(c==null)throw new Problem("invalid_reason");
  UUID[] booked=store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_APPOINTMENTS,null,false);
   var r=owned("appointment_requests",a,id,sub);
   if(!"CONFIRMED".equals(r.get("status"))||((Number)r.get("version")).longValue()!=c.expectedVersion())return new UUID[0];
   UUID ref=uuid(r.get("appointment_ref"));
   return ref==null?new UUID[0]:new UUID[]{sub,ref};
  });
  if(booked.length==2)bookings.cancel(a.cell(),a.facility(),booked[0],booked[1]);
  return store.command(a,key,"PATIENT_CANCEL_APPOINTMENT",List.of(id,c),()->{
   UUID sub=authorize(s,a,requested,SCOPE_APPOINTMENTS,null,false);
   var r=owned("appointment_requests",a,id,sub);
   PortalStore.version(r,c.expectedVersion());
   String st=(String)r.get("status");
   if(!st.equals("REQUESTED")&&!st.equals("CONFIRMED"))throw new Problem("invalid_transition");
   return store.step(a,key,"appointment_requests","appointment",id,c.expectedVersion(),"CANCEL",
    "status='CANCELLED',cancelled_by=?,cancel_reason=?",s.accountId(),c.reason());
  });
 }
 /** The patient says they have arrived. Only for a confirmed appointment and only inside the check-in window, read from the server's clock. */
 public Reply checkIn(PatientSession s,UUID key,UUID requested,UUID id,Version v){
  Actor a=actor(s);
  if(v==null)throw new Problem("invalid_version");
  return store.command(a,key,"PATIENT_CHECKIN",List.of(id,v),()->{
   UUID sub=authorize(s,a,requested,SCOPE_APPOINTMENTS,null,false);
   var r=owned("appointment_requests",a,id,sub);
   PortalStore.version(r,v.expectedVersion());
   if(!"CONFIRMED".equals(r.get("status")))throw new Problem("invalid_transition");
   Timestamp open=(Timestamp)r.get("checkin_opens_at"),close=(Timestamp)r.get("checkin_closes_at");
   Instant now=clock.instant();
   if(open==null||close==null||now.isBefore(open.toInstant())||!now.isBefore(close.toInstant()))
    throw new Problem("checkin_not_eligible");
   return store.step(a,key,"appointment_requests","appointment",id,v.expectedVersion(),"CHECK_IN",
    "status='CHECKED_IN',checked_in_at=clock_timestamp()");
  });
 }
 private Map<String,Object> owned(String table,Actor a,UUID id,UUID subject){
  var r=store.row(table,a,id);
  if(!subject.equals(r.get("subject_ref")))throw new Problem("not_found");
  return r;
 }
 /** Staff side: confirm (with M02 appointment reference) or decline a request. */
 public Reply decide(Actor staff,UUID key,UUID id,Decision d){
  staff.require("m18:appointment_decide");
  if(d==null)throw new Problem("invalid_decision");
  return store.command(staff,key,"DECIDE_APPOINTMENT",List.of(id,d),()->{
   var r=store.row("appointment_requests",staff,id);PortalStore.version(r,d.expectedVersion());
   if(!"REQUESTED".equals(r.get("status")))throw new Problem("invalid_transition");
   if(d.confirm()){
    return store.step(staff,key,"appointment_requests","appointment",id,d.expectedVersion(),"CONFIRM",
     "status='CONFIRMED',decided_by=?,appointment_ref=?,starts_at=?,checkin_opens_at=?,checkin_closes_at=?,"+
     "preparation_ref=?,cancellation_policy_ref=?",staff.id(),d.appointmentRef(),Timestamp.from(d.startsAt()),
     d.checkinOpensAt()==null?null:Timestamp.from(d.checkinOpensAt()),
     d.checkinClosesAt()==null?null:Timestamp.from(d.checkinClosesAt()),d.preparationRef(),d.cancellationPolicyRef());
   }
   return store.step(staff,key,"appointment_requests","appointment",id,d.expectedVersion(),"DECLINE",
    "status='DECLINED',decided_by=?,decline_reason=?",staff.id(),d.reason());
  });
 }

 // ---- S05 / S06 secure messages
 public List<Object> threads(PatientSession s,UUID requested){
  Actor a=actor(s);
  return store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_MESSAGES,null,false);
   return jsonRows("SELECT jsonb_build_object('id',t.id,'teamCode',t.team_code,'subjectLine',t.subject_line,'status',t.status,"+
    "'lastMessageAt',t.last_message_at,'version',t.version,'unread',(SELECT count(*) FROM medicuria_portal.messages m WHERE "+
    "m.cell_id=t.cell_id AND m.facility_id=t.facility_id AND m.thread_id=t.id AND m.sender_kind='STAFF' AND m.read_at IS NULL))::text "+
    "FROM medicuria_portal.message_threads t WHERE t.cell_id=? AND t.facility_id=? AND t.subject_ref=? "+
    "ORDER BY t.last_message_at DESC,t.id LIMIT 100",a.cell(),a.facility(),sub);
  });
 }
 /** One conversation with a care team and its messages, oldest first. */
 public Map<String,Object> thread(PatientSession s,UUID requested,UUID id){
  Actor a=actor(s);
  return store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_MESSAGES,null,false);
   var t=owned("message_threads",a,id,sub);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("id",id.toString());out.put("teamCode",t.get("team_code"));out.put("subjectLine",t.get("subject_line"));
   out.put("status",t.get("status"));out.put("version",t.get("version"));
   out.put("messages",jsonRows("SELECT jsonb_build_object('id',id,'senderKind',sender_kind,'body',body,"+
    "'attachmentRefs',attachment_refs,'readAt',read_at,'createdAt',created_at)::text FROM medicuria_portal.messages "+
    "WHERE cell_id=? AND facility_id=? AND thread_id=? ORDER BY created_at,id",a.cell(),a.facility(),id));
   return out;
  });
 }
 /** Starts a conversation with a care team that the hospital has opened to the portal; the first message is saved with it. */
 public Reply openThread(PatientSession s,UUID key,NewThread n){
  Actor a=actor(s);
  if(n==null)throw new Problem("invalid_thread");
  return store.command(a,key,"PATIENT_OPEN_THREAD",n,()->{
   UUID sub=authorize(s,a,n.subject(),SCOPE_MESSAGES,null,false);
   if(!store.configured(a,"TEAM",n.teamCode()))throw new Problem("team_not_configured");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_portal.message_threads(id,cell_id,facility_id,subject_ref,opened_by,team_code,subject_line) "+
    "VALUES(?,?,?,?,?,?,?)",id,a.cell(),a.facility(),sub,s.accountId(),n.teamCode(),n.subjectLine());
   insertMessage(a,id,"PATIENT",s.accountId(),n.body(),n.attachmentRefs());
   store.event(a,key,"thread",id,"OPEN",1);
   return new Reply(201,store.result("message_threads",a,id));
  });
 }
 /** Adds a message. The list of attachment references is escaped by hand because it is written as a PostgreSQL array. */
 private void insertMessage(Actor a,UUID thread,String kind,UUID sender,String body,List<String> refs){
  jdbc.update("INSERT INTO medicuria_portal.messages(id,cell_id,facility_id,thread_id,sender_kind,sender_id,body,attachment_refs) "+
   "VALUES(?,?,?,?,?,?,?,?::text[])",UUID.randomUUID(),a.cell(),a.facility(),thread,kind,sender,body,
   "{"+String.join(",",refs.stream().map(x->"\""+x.replace("\\","\\\\").replace("\"","\\\"")+"\"").toList())+"}");
 }
 /**
  * The patient answers in an open conversation. The team named by the screen must be the conversation's own team, so a message never goes to the wrong
  * team.
  */
 public Reply post(PatientSession s,UUID key,UUID requested,UUID thread,PatientPost p){
  Actor a=actor(s);
  if(p==null)throw new Problem("invalid_message");
  return store.command(a,key,"PATIENT_POST",List.of(thread,p),()->{
   UUID sub=authorize(s,a,requested,SCOPE_MESSAGES,null,false);
   var t=owned("message_threads",a,thread,sub);
   if(!p.teamCode().equals(t.get("team_code")))throw new Problem("thread_team_mismatch");
   if(!"OPEN".equals(t.get("status")))throw new Problem("thread_closed");
   insertMessage(a,thread,"PATIENT",s.accountId(),p.body(),p.attachmentRefs());
   long v=((Number)t.get("version")).longValue();
   return store.stepNoUpdatedAt(a,key,"message_threads","thread",thread,v,"POST","last_message_at=clock_timestamp()");
  });
 }
 /** Marks the staff's messages in this conversation as read. */
 public Reply markRead(PatientSession s,UUID key,UUID requested,UUID thread){
  Actor a=actor(s);
  return store.command(a,key,"PATIENT_READ",thread,()->{
   UUID sub=authorize(s,a,requested,SCOPE_MESSAGES,null,false);
   owned("message_threads",a,thread,sub);
   jdbc.update("UPDATE medicuria_portal.messages SET read_at=clock_timestamp() WHERE cell_id=? AND facility_id=? "+
    "AND thread_id=? AND sender_kind='STAFF' AND read_at IS NULL",a.cell(),a.facility(),thread);
   Map<String,Object> out=new LinkedHashMap<>();out.put("id",thread.toString());out.put("status","READ");
   return new Reply(200,out);
  });
 }
 /** Drawing 20 "Close": the patient (or a proxy with the messages scope) closes their own conversation. The messages
  * stay (append-only); only the thread status moves OPEN -> CLOSED, with its audit record and outbox event in the same
  * transaction (stepNoUpdatedAt). A closed thread takes no more messages from either side (thread_closed). */
 public Reply closeThread(PatientSession s,UUID key,UUID requested,UUID thread,long expectedVersion){
  Actor a=actor(s);
  return store.command(a,key,"PATIENT_CLOSE_THREAD",List.of(thread,expectedVersion),()->{
   UUID sub=authorize(s,a,requested,SCOPE_MESSAGES,null,false);
   var t=owned("message_threads",a,thread,sub);
   if(!"OPEN".equals(t.get("status")))throw new Problem("thread_closed");
   return store.stepNoUpdatedAt(a,key,"message_threads","thread",thread,expectedVersion,"CLOSE","status='CLOSED'");
  });
 }
 /** Staff side: one conversation with its messages, for the care team that answers it. Reading message text needs
  * both m18:read and m18:message_reply, so a role that only verifies accounts never reads patient messages. */
 public Map<String,Object> staffThread(Actor staff,UUID id){
  staff.require("m18:read");staff.require("m18:message_reply");
  return store.scoped(staff,()->{
   var rows=jdbc.queryForList("SELECT subject_ref,team_code,subject_line,status,version,last_message_at,created_at "+
    "FROM medicuria_portal.message_threads WHERE cell_id=? AND facility_id=? AND id=?",staff.cell(),staff.facility(),id);
   if(rows.isEmpty())throw new Problem("not_found");
   var t=rows.get(0);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("id",id.toString());out.put("subjectRef",String.valueOf(t.get("subject_ref")));
   out.put("teamCode",t.get("team_code"));out.put("subjectLine",t.get("subject_line"));
   out.put("status",t.get("status"));out.put("version",t.get("version"));
   out.put("messages",jsonRows("SELECT jsonb_build_object('id',id,'senderKind',sender_kind,'body',body,"+
    "'attachmentRefs',attachment_refs,'readAt',read_at,'createdAt',created_at)::text FROM medicuria_portal.messages "+
    "WHERE cell_id=? AND facility_id=? AND thread_id=? ORDER BY created_at,id",staff.cell(),staff.facility(),id));
   return out;
  });
 }
 /** Staff side reply by the care team. */
 public Reply reply(Actor staff,UUID key,UUID thread,Post p){
  staff.require("m18:message_reply");
  if(p==null)throw new Problem("invalid_message");
  return store.command(staff,key,"STAFF_REPLY",List.of(thread,p),()->{
   var t=store.row("message_threads",staff,thread);
   if(!"OPEN".equals(t.get("status")))throw new Problem("thread_closed");
   insertMessage(staff,thread,"STAFF",staff.id(),p.body(),p.attachmentRefs());
   long v=((Number)t.get("version")).longValue();
   return store.stepNoUpdatedAt(staff,key,"message_threads","thread",thread,v,"REPLY","last_message_at=clock_timestamp()");
  });
 }

 // ---- S08 bills: external authority, fail closed
 /** Hospital setting m18.phonePayments (registers/facility-settings.d/portal-admin.json). The drawing's rule is
  * "Payment is made at the cashier. The phone never takes money", so the default is off: the portal then refuses
  * to start a payment, whatever the screen sends. Only an installation value of true turns phone payment on. */
 private volatile boolean phonePayments=false;
 @org.springframework.beans.factory.annotation.Value("${medicuria.portal.settings.phone-payments:false}")
 public void phonePayments(boolean on){this.phonePayments=on;}
 public Map<String,Object> bills(PatientSession s,UUID requested){
  Actor a=actor(s);
  return store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_BILLING,null,false);
   // The statement is copied so the screen also learns whether it may offer a payment button.
   Map<String,Object> out=new LinkedHashMap<>(billing.statement(a.cell(),a.facility(),sub));
   out.put("phonePayments",phonePayments);
   return out;
  });
 }
 /** Currency display names for the patient's bills (I18N-10). Same billing authorization as the bills; read-only; only well-formed entries
  * (ISO 4217 code, labels of at most 80 characters) are returned, and a failing source yields an empty list so the portal shows codes. */
 private volatile QueueStatusSource queueStatus=QueueStatusSource.UNAVAILABLE;
 /** The M03 queue-call source (PatientPorts.Defaults refuses until an adapter is configured). */
 @org.springframework.beans.factory.annotation.Autowired(required=false)
 public void queueStatusSource(QueueStatusSource source){if(source!=null)this.queueStatus=source;}
 /** The patient's queue number today and the call to act on now. Same account, grant and scope checks as appointments. */
 public Map<String,Object> queueStatus(PatientSession s,UUID requested){
  Actor a=actor(s);
  return store.scoped(a,()->{
   UUID subject=authorize(s,a,requested,SCOPE_APPOINTMENTS,null,false);
   Map<String,Object> raw;
   try{raw=queueStatus.status(a.cell(),a.facility(),subject);}
   catch(Problem p){throw p;}
   catch(RuntimeException e){throw new Problem("queue_status_unavailable");}
   return cleanQueueStatus(raw);
  });
 }
 /** Only a number, a door, an outcome and a time leave: anything else an adapter returns is dropped. */
 static Map<String,Object> cleanQueueStatus(Map<String,Object> raw){
  var out=new LinkedHashMap<String,Object>();
  Object n=raw==null?null:raw.get("queueNumber");
  out.put("queueNumber",n instanceof Number num&&num.longValue()>=1&&num.longValue()<=99999?num.intValue():null);
  Object call=raw==null?null:raw.get("call");
  if(call instanceof Map<?,?> m&&m.get("outcome") instanceof String o&&Set.of("CALLED","RECALLED").contains(o)&&m.get("calledAt") instanceof String at){
   var c=new LinkedHashMap<String,Object>();
   c.put("stage",m.get("stage") instanceof String st&&Set.of("TRIAGE","CONSULTATION","LABORATORY").contains(st)?st:null);
   c.put("queueNumber",m.get("queueNumber") instanceof Number q&&q.longValue()>=1&&q.longValue()<=99999?q.intValue():null);
   c.put("door",m.get("door") instanceof String d&&d.matches("[^\\p{Cntrl}<>]{1,24}")?d:null);
   c.put("outcome",o);
   try{c.put("calledAt",java.time.Instant.parse(at).toString());}catch(RuntimeException e){c=null;}
   out.put("call",c);
  }else out.put("call",null);
  return out;
 }
 public Map<String,Object> currencyDisplayNames(PatientSession s,UUID requested){
  Actor a=actor(s);
  return store.scoped(a,()->{
   authorize(s,a,requested,SCOPE_BILLING,null,false);
   List<Map<String,String>> raw;
   try{raw=currencyNames.names(a.cell(),a.facility());}catch(RuntimeException e){raw=List.of();}
   return Map.<String,Object>of("currencyDisplayNames",cleanCurrencyNames(raw));
  });
 }
 /** Keeps the usable currency names from the settings: a three-letter code once, at most 64 of them, with short names in English and French. */
 static List<Map<String,String>> cleanCurrencyNames(List<Map<String,String>> raw){
  List<Map<String,String>> out=new ArrayList<>();Set<String> seen=new HashSet<>();
  if(raw==null)return out;
  for(Map<String,String> e:raw){
   if(e==null||out.size()>=64)continue;
   String code=e.get("code");
   if(code==null||!code.matches("[A-Z]{3}")||!seen.add(code))continue;
   Map<String,String> m=new LinkedHashMap<>();m.put("code",code);
   for(String lang:List.of("en","fr")){String v=e.get(lang);if(v!=null&&!v.isBlank()&&v.strip().length()<=80)m.put(lang,v.strip());}
   out.add(m);
  }
  return out;
 }
 /** Starts a phone payment of an invoice through billing. The payment key makes a retry the same payment, never a second one. */
 public Map<String,Object> startPayment(PatientSession s,UUID paymentKey,UUID requested,String invoiceRef){
  if(paymentKey==null)throw new Problem("idempotency_key_required");
  Actor a=actor(s);ref(invoiceRef);
  return store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_BILLING,null,false);
   // Refused on the server while the hospital keeps payment at the cashier (default), so no screen can bypass it.
   if(!phonePayments)throw new Problem("phone_payments_off");
   return billing.startPayment(a.cell(),a.facility(),sub,invoiceRef,paymentKey);
  });
 }

 // ---- S09 preferences and correction requests
 public Map<String,Object> preferences(PatientSession s,UUID requested){
  Actor a=actor(s);
  return store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_PREFERENCES,null,false);
   var rows=jsonRows("SELECT jsonb_build_object('languageCode',language_code,'channels',channels,'privacyFlags',privacy_flags,"+
    "'version',version)::text FROM medicuria_portal.patient_preferences WHERE cell_id=? AND facility_id=? AND subject_ref=?",
    a.cell(),a.facility(),sub);
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("subject",sub.toString());out.put("preferences",rows.isEmpty()?null:rows.get(0));
   return out;
  });
 }
 /**
  * Saves language, contact channels and privacy choices. Expected version 0 means "none saved yet"; the row is locked, so an older screen never
  * overwrites a newer choice.
  */
 public Reply savePreferences(PatientSession s,UUID key,Preferences p){
  Actor a=actor(s);
  if(p==null)throw new Problem("invalid_preferences");
  return store.command(a,key,"PATIENT_PREFERENCES",p,()->{
   UUID sub=authorize(s,a,p.subject(),SCOPE_PREFERENCES,null,false);
   var existing=jdbc.queryForList("SELECT id,version FROM medicuria_portal.patient_preferences WHERE cell_id=? AND facility_id=? "+
    "AND subject_ref=? FOR UPDATE",a.cell(),a.facility(),sub);
   String ch=pgArray(p.channels()),pf=pgArray(p.privacyFlags());
   if(existing.isEmpty()){
    if(p.expectedVersion()!=0)throw new Problem("stale_version");
    UUID id=UUID.randomUUID();
    jdbc.update("INSERT INTO medicuria_portal.patient_preferences(id,cell_id,facility_id,subject_ref,language_code,channels,"+
     "privacy_flags,updated_by) VALUES(?,?,?,?,?,?::text[],?::text[],?)",id,a.cell(),a.facility(),sub,p.languageCode(),ch,pf,
     s.accountId());
    store.event(a,key,"preference",id,"CREATE",1);
    return new Reply(201,store.result("patient_preferences",a,id));
   }
   UUID id=(UUID)existing.get(0).get("id");
   return store.step(a,key,"patient_preferences","preference",id,p.expectedVersion(),"UPDATE",
    "language_code=?,channels=?::text[],privacy_flags=?::text[],updated_by=?",p.languageCode(),ch,pf,s.accountId());
  });
 }
 private static String pgArray(List<String> v){return "{"+String.join(",",v)+"}";}
 /** The patient says that something in their record is wrong. Nothing in the record changes; staff decide on the request. */
 public Reply requestCorrection(PatientSession s,UUID key,Correction c){
  Actor a=actor(s);
  if(c==null)throw new Problem("invalid_correction");
  return store.command(a,key,"PATIENT_CORRECTION",c,()->{
   UUID sub=authorize(s,a,c.subject(),SCOPE_CORRECTIONS,null,false);
   // The item must be one this person was shown: a result released for this subject.
   String shown=store.decide(a,s.accountId(),sub,SCOPE_CORRECTIONS,c.targetRef());
   if(!"ALLOWED".equals(shown))throw new Problem(shown.toLowerCase(Locale.ROOT));
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_portal.correction_requests(id,cell_id,facility_id,subject_ref,target_ref,statement_text,opened_by) "+
    "VALUES(?,?,?,?,?,?,?)",id,a.cell(),a.facility(),sub,c.targetRef(),c.statementText().strip(),s.accountId());
   store.event(a,key,"correction",id,"OPEN",1);
   return new Reply(201,store.result("correction_requests",a,id));
  });
 }
 /** A copy of the record (V561, RecordCopyRequests): one request at a time; a second press while the first waits gives the same one. */
 Reply requestRecordCopy(PatientSession s,UUID key,UUID requested){
  Actor a=actor(s);
  Map<String,Object> input=new LinkedHashMap<>();input.put("subject",requested);
  return store.command(a,key,"PATIENT_RECORD_COPY",input,()->{
   UUID sub=authorize(s,a,requested,SCOPE_RECORD,null,false);
   UUID id=UUID.randomUUID();
   int made=jdbc.update("INSERT INTO medicuria_portal.record_copy_requests(id,cell_id,facility_id,account_id,subject_ref) VALUES(?,?,?,?,?) "+
    "ON CONFLICT(cell_id,facility_id,account_id,subject_ref) WHERE status='WAITING' DO NOTHING",id,a.cell(),a.facility(),s.accountId(),sub);
   if(made==0){
    var open=jdbc.queryForList("SELECT id FROM medicuria_portal.record_copy_requests WHERE cell_id=? AND facility_id=? AND account_id=? AND subject_ref=? "+
     "AND status='WAITING'",UUID.class,a.cell(),a.facility(),s.accountId(),sub);
    if(open.isEmpty())throw new Problem("stale_version");
    return new Reply(200,store.result("record_copy_requests",a,open.getFirst()));
   }
   store.event(a,key,"record_copy",id,"REQUESTED",1);
   return new Reply(201,store.result("record_copy_requests",a,id));
  });
 }
 /** The patient's requests for a copy of their record, newest first. */
 List<Object> recordCopies(PatientSession s,UUID requested){
  Actor a=actor(s);
  return store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_RECORD,null,false);
   return jsonRows("SELECT jsonb_build_object('id',id,'status',status,'createdAt',created_at,'openedAt',opened_at)::text "+
    "FROM medicuria_portal.record_copy_requests WHERE cell_id=? AND facility_id=? AND subject_ref=? ORDER BY created_at DESC,id LIMIT 100",a.cell(),a.facility(),sub);
  });
 }
 /** The patient's correction requests and what was decided. */
 public List<Object> corrections(PatientSession s,UUID requested){
  Actor a=actor(s);
  return store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_CORRECTIONS,null,false);
   return jsonRows("SELECT jsonb_build_object('id',id,'targetRef',target_ref,'statementText',statement_text,'status',status,"+
    "'resolutionCode',resolution_code,'createdAt',created_at,'resolvedAt',resolved_at)::text FROM medicuria_portal.correction_requests WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
    "ORDER BY created_at DESC,id LIMIT 100",a.cell(),a.facility(),sub);
  });
 }

 // ---- S11 notifications, S10 my care, S12 family access: read-only views over the registers above.
 // Each section passes the same account, grant, scope and consent check as its own screen; a section the
 // caller may not see is left out, never estimated. No new tables: nothing here is stored twice.
 private interface Section{List<Object> rows(UUID subject);}
 /**
  * Joins the parts of a combined list. A part the caller has no right to see is left out silently, so one missing right does not hide the whole list.
  * Newest first, at most 100.
  */
 private List<Object> sections(PatientSession s,Actor a,UUID requested,Map<String,Section> parts){
  List<Object> out=new ArrayList<>();
  for(var e:parts.entrySet()){
   UUID sub;
   try{sub=authorize(s,a,requested,e.getKey(),null,SCOPE_RECORD.equals(e.getKey()));}catch(Problem p){continue;}
   out.addAll(e.getValue().rows(sub));
  }
  out.sort(Comparator.comparing((Object o)->String.valueOf(((Map<?,?>)o).get("at"))).reversed());
  return out.size()>100?new ArrayList<>(out.subList(0,100)):out;
 }
 /** What is new for the patient: replies, appointment answers, bookings the desk cancelled, released results and decided corrections. */
 public List<Object> notices(PatientSession s,UUID requested){
  Actor a=actor(s);
  return store.scoped(a,()->{
   Map<String,Section> parts=new LinkedHashMap<>();
   parts.put(SCOPE_MESSAGES,sub->jsonRows("SELECT jsonb_build_object('id','MSG-'||t.id,'kind','NEW_REPLY','targetId',t.id,'text',t.subject_line,"+
    "'priority','ROUTINE','count',count(*),'at',max(m.created_at))::text FROM medicuria_portal.messages m JOIN medicuria_portal.message_threads t "+
    "ON t.id=m.thread_id AND t.cell_id=m.cell_id AND t.facility_id=m.facility_id WHERE m.cell_id=? AND m.facility_id=? AND t.subject_ref=? "+
    "AND m.sender_kind='STAFF' AND m.read_at IS NULL GROUP BY t.id,t.subject_line",a.cell(),a.facility(),sub));
   parts.put(SCOPE_APPOINTMENTS,sub->jsonRows("SELECT jsonb_build_object('id','APPT-'||id||'-'||version,'kind','APPOINTMENT_'||status,'targetId',id,"+
    "'text',service_code,'priority',CASE WHEN status IN ('DECLINED','CANCELLED') THEN 'URGENT' ELSE 'ROUTINE' END,'startsAt',starts_at,'at',updated_at)::text "+
    "FROM medicuria_portal.appointment_requests WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
    // BookingChanges: cancelled at the desk, so the patient must hear of it. Their own cancellation is no news to them.
    "AND (status IN ('CONFIRMED','DECLINED') OR status='CANCELLED' AND cancel_reason='BOOKING_CANCELLED') "+
    "ORDER BY updated_at DESC LIMIT 50",a.cell(),a.facility(),sub));
   parts.put(SCOPE_RECORD,sub->jsonRows("SELECT jsonb_build_object('id','REL-'||id,'kind','RESULT_RELEASED','targetId',id,'text',resource_ref,"+
    "'priority','ROUTINE','at',updated_at)::text FROM medicuria_portal.result_releases WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
    "AND status='RELEASED' AND updated_at<=? ORDER BY updated_at DESC LIMIT 50",a.cell(),a.facility(),sub,store.shownUntil(a)));
   parts.put(SCOPE_CORRECTIONS,sub->jsonRows("SELECT jsonb_build_object('id','COR-'||id,'kind','CORRECTION_'||status,'targetId',id,'text',target_ref,"+
    "'priority','ROUTINE','at',resolved_at)::text FROM medicuria_portal.correction_requests WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
    "AND resolved_at IS NOT NULL ORDER BY resolved_at DESC LIMIT 50",a.cell(),a.facility(),sub));
   return sections(s,a,requested,parts);
  });
 }
 /** What the patient still has to do or wait for. Items already marked as seen are left out, except unread replies. */
 public List<Object> care(PatientSession s,UUID requested){
  Actor a=actor(s);
  Timestamp now=Timestamp.from(clock.instant());
  return store.scoped(a,()->{
   Map<String,Section> parts=new LinkedHashMap<>();
   parts.put(SCOPE_APPOINTMENTS,sub->jsonRows("SELECT jsonb_build_object('id',id,'kind','APPOINTMENT','text',service_code,"+
    "'action',CASE WHEN status='REQUESTED' THEN 'AWAIT_CONFIRMATION' WHEN checkin_opens_at<=?::timestamptz AND checkin_closes_at>?::timestamptz "+
    "THEN 'CHECK_IN' ELSE 'ATTEND' END,'state',status,'at',coalesce(starts_at,window_start))::text "+
    "FROM medicuria_portal.appointment_requests WHERE cell_id=? AND facility_id=? AND subject_ref=? AND status IN ('REQUESTED','CONFIRMED') "+
    "AND coalesce(starts_at,window_end)>?::timestamptz AND NOT EXISTS(SELECT 1 FROM medicuria_portal.care_seen cs WHERE cs.cell_id=appointment_requests.cell_id "+
    "AND cs.facility_id=appointment_requests.facility_id AND cs.account_id=? AND cs.item_kind='APPOINTMENT' AND cs.item_id=appointment_requests.id) "+
    "ORDER BY coalesce(starts_at,window_start) LIMIT 50",now,now,a.cell(),a.facility(),sub,now,s.accountId()));
   parts.put(SCOPE_MESSAGES,sub->jsonRows("SELECT jsonb_build_object('id',t.id,'kind','MESSAGE','text',t.subject_line,'action','READ_REPLY',"+
    "'state','UNREAD','at',max(m.created_at))::text FROM medicuria_portal.messages m JOIN medicuria_portal.message_threads t "+
    "ON t.id=m.thread_id AND t.cell_id=m.cell_id AND t.facility_id=m.facility_id WHERE m.cell_id=? AND m.facility_id=? AND t.subject_ref=? "+
    "AND m.sender_kind='STAFF' AND m.read_at IS NULL GROUP BY t.id,t.subject_line",a.cell(),a.facility(),sub));
   parts.put(SCOPE_CORRECTIONS,sub->jsonRows("SELECT jsonb_build_object('id',id,'kind','CORRECTION','text',target_ref,'action','AWAIT_REVIEW',"+
    "'state',status,'at',created_at)::text FROM medicuria_portal.correction_requests WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
    "AND status='OPEN' AND NOT EXISTS(SELECT 1 FROM medicuria_portal.care_seen cs WHERE cs.cell_id=correction_requests.cell_id "+
    "AND cs.facility_id=correction_requests.facility_id AND cs.account_id=? AND cs.item_kind='CORRECTION' AND cs.item_id=correction_requests.id) "+
    "ORDER BY created_at DESC LIMIT 50",a.cell(),a.facility(),sub,s.accountId()));
   return sections(s,a,requested,parts);
  });
 }
 /** The people who may act for the signed-in patient. Only the patient themself sees this: a proxy never lists
  * who else holds access to the person they act for. Evidence is shown as present, never its reference text. */
 public List<Object> family(PatientSession s,UUID requested){
  Actor a=actor(s);
  return store.scoped(a,()->{
   var rows=jdbc.queryForList("SELECT subject_ref FROM medicuria_portal.accounts WHERE cell_id=? AND facility_id=? AND id=? AND status='ACTIVE'",
    a.cell(),a.facility(),s.accountId());
   if(rows.isEmpty())throw new Problem("account_not_found");
   UUID own=(UUID)rows.get(0).get("subject_ref");
   if(store.closedByDeath(a,own))throw new Problem("subject_deceased");
   if(requested!=null&&!requested.equals(own))throw new Problem("scope_not_granted");
   return jsonRows("SELECT jsonb_build_object('id',id,'proxyAccountId',proxy_account_id,'relationship',relationship_code,'scopes',to_jsonb(scopes),"+
    "'evidenceOnFile',verification_ref IS NOT NULL,'version',version,'state',CASE WHEN status='ACTIVE' AND expires_at<=clock_timestamp() THEN 'EXPIRED' ELSE status END,"+
    "'effectiveAt',effective_at,'expiresAt',expires_at)::text FROM medicuria_portal.proxy_grants WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
    "ORDER BY created_at DESC,id LIMIT 100",a.cell(),a.facility(),own);
  });
 }

 // ---- Drawing 20: My care "Mark as seen", the patient's own family-access request, appointment history.
 /** Marks one "My care" item seen. Only appointments and corrections: an unread reply is marked read on its thread. */
 public record CareSeen(UUID subject,String kind,UUID itemId){
  public CareSeen{
   if(!"APPOINTMENT".equals(kind)&&!"CORRECTION".equals(kind))throw new Problem("invalid_kind");
   if(itemId==null)throw new Problem("invalid_reference");
  }
 }
 /** Hides an appointment or a correction from the "to do" list of this account. Marking the same item again changes nothing. */
 public Reply markSeen(PatientSession s,UUID key,CareSeen c){
  Actor a=actor(s);
  if(c==null)throw new Problem("invalid_kind");
  return store.command(a,key,"PATIENT_CARE_SEEN",c,()->{
   String scope="APPOINTMENT".equals(c.kind())?SCOPE_APPOINTMENTS:SCOPE_CORRECTIONS;
   UUID sub=authorize(s,a,c.subject(),scope,null,false);
   String table="APPOINTMENT".equals(c.kind())?"appointment_requests":"correction_requests";
   Long mine=jdbc.queryForObject("SELECT count(*) FROM medicuria_portal."+table+" WHERE cell_id=? AND facility_id=? AND id=? AND subject_ref=?",
    Long.class,a.cell(),a.facility(),c.itemId(),sub);
   if(mine==null||mine==0)throw new Problem("not_found");
   UUID id=UUID.randomUUID();
   int n=jdbc.update("INSERT INTO medicuria_portal.care_seen(id,cell_id,facility_id,account_id,subject_ref,item_kind,item_id) "+
    "VALUES(?,?,?,?,?,?,?) ON CONFLICT (cell_id,facility_id,account_id,item_kind,item_id) DO NOTHING",
    id,a.cell(),a.facility(),s.accountId(),sub,c.kind(),c.itemId());
   if(n==1)store.event(a,key,"care_seen",id,"SEEN",1);
   return new Reply(200,Map.of("kind",c.kind(),"itemId",c.itemId().toString(),"status","SEEN"));
  });
 }
 /** The patient (never a proxy) names a person and asks that they may see part of the record. Staff decide. */
 public record ProxyRequest(String personName,String relationshipCode,String evidenceText,List<String> scopes,java.time.LocalDate until){
  public ProxyRequest{
   personName=text(personName,160).strip();
   if(personName.length()<2)throw new Problem("invalid_text");
   relationshipCode=code(relationshipCode);
   evidenceText=text(evidenceText,160).strip();
   if(evidenceText.length()<3)throw new Problem("invalid_text");
   scopes=codes(scopes);
   if(scopes.isEmpty())throw new Problem("invalid_codes");
   if(until==null)throw new Problem("invalid_date");
  }
 }
 /**
  * The patient this account belongs to. Used where only the patient may act, never a person acting for them. Refused for an account that is not active,
  * has no patient linked, or whose holder has died.
  */
 private UUID ownSubject(PatientSession s,Actor a){
  var rows=jdbc.queryForList("SELECT subject_ref FROM medicuria_portal.accounts WHERE cell_id=? AND facility_id=? AND id=? AND status='ACTIVE'",
   a.cell(),a.facility(),s.accountId());
  if(rows.isEmpty())throw new Problem("account_not_found");
  Object sub=rows.get(0).get("subject_ref");
  if(sub==null)throw new Problem("scope_not_granted");
  if(store.closedByDeath(a,(UUID)sub))throw new Problem("subject_deceased");
  return (UUID)sub;
 }
 /** The hospital's time zone; UTC while none is installed. */
 private FacilityZones zones=FacilityZones.fixed("");
 @org.springframework.beans.factory.annotation.Autowired(required=false)
 void zones(FacilityZones z){if(z!=null)zones=z;}
 java.time.LocalDate today(Actor a,Instant now){return java.time.LocalDate.ofInstant(now,zones.read(a.cell(),a.facility()).orElse(java.time.ZoneId.of("UTC")));}
 /** The patient asks that another person may act for them until a date. This gives no access: staff must check it and create the grant. */
 public Reply requestProxy(PatientSession s,UUID key,ProxyRequest r){
  Actor a=actor(s);
  if(r==null)throw new Problem("invalid_text");
  java.time.LocalDate today=today(a,clock.instant());   // before the transaction: the zone may come from another service
  return store.command(a,key,"PATIENT_PROXY_REQUEST",r,()->{
   UUID own=ownSubject(s,a);
   if(!r.until().isAfter(today))throw new Problem("invalid_date");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_portal.proxy_requests(id,cell_id,facility_id,subject_ref,requested_by,person_name,relationship_code,"+
    "evidence_text,scopes,until_date) VALUES(?,?,?,?,?,?,?,?,?::text[],?)",id,a.cell(),a.facility(),own,s.accountId(),r.personName(),
    r.relationshipCode(),r.evidenceText(),"{"+String.join(",",r.scopes())+"}",java.sql.Date.valueOf(r.until()));
   store.event(a,key,"proxy_request",id,"REQUESTED",1);
   return new Reply(201,store.result("proxy_requests",a,id));
  });
 }
 /** The patient's own requests to let another person act for them. */
 public List<Object> proxyRequests(PatientSession s){
  Actor a=actor(s);
  return store.scoped(a,()->{
   UUID own=ownSubject(s,a);
   return jsonRows("SELECT jsonb_build_object('id',id,'personName',person_name,'relationship',relationship_code,'scopes',to_jsonb(scopes),"+
    "'until',until_date,'state',status,'version',version,'createdAt',created_at)::text FROM medicuria_portal.proxy_requests "+
    "WHERE cell_id=? AND facility_id=? AND subject_ref=? ORDER BY created_at DESC,id LIMIT 100",a.cell(),a.facility(),own);
  });
 }
 /** Takes back a request that staff have not decided yet. */
 public Reply withdrawProxy(PatientSession s,UUID key,UUID id,long expectedVersion){
  Actor a=actor(s);
  return store.command(a,key,"PATIENT_PROXY_WITHDRAW",List.of(id,expectedVersion),()->{
   UUID own=ownSubject(s,a);
   var r=store.row("proxy_requests",a,id);
   if(!own.equals(r.get("subject_ref")))throw new Problem("not_found");
   if(!"PENDING".equals(r.get("status")))throw new Problem("invalid_transition");
   return store.step(a,key,"proxy_requests","proxy_request",id,expectedVersion,"WITHDRAW","status='WITHDRAWN'");
  });
 }
 public record ProxyDecision(long expectedVersion,boolean accept,String reason){}
 /** Staff decide a request. Accepting records the decision; the grant itself is made in the two-person proxy grant flow. */
 public Reply decideProxy(Actor staff,UUID key,UUID id,ProxyDecision d){
  staff.require("m18:proxy_create");
  if(d==null)throw new Problem("invalid_decision");
  return store.command(staff,key,"DECIDE_PROXY_REQUEST",List.of(id,d),()->{
   var r=store.row("proxy_requests",staff,id);
   if(!"PENDING".equals(r.get("status")))throw new Problem("invalid_transition");
   if(staff.id().equals(r.get("requested_by")))throw new Problem("own_request");
   if(!d.accept()&&(d.reason()==null||d.reason().strip().length()<3))throw new Problem("reason_required");
   return store.step(staff,key,"proxy_requests","proxy_request",id,d.expectedVersion(),d.accept()?"ACCEPT":"REFUSE",
    "status=?,decided_by=?,decision_reason=?,decided_at=clock_timestamp()",d.accept()?"ACCEPTED":"REFUSED",staff.id(),
    d.reason()==null?null:d.reason().strip());
  });
 }
 // ---- S06 files of the patient's own thread (V350; the file is kept in the operations document store, V1140)
 public record ThreadFile(String fileName,String mediaType,String contentBase64,String contentSha256){}
 private volatile PortalDocumentPort documents=PortalDocumentPort.UNAVAILABLE;
 @org.springframework.beans.factory.annotation.Autowired(required=false)
 public void documentStore(PortalDocumentPort port){if(port!=null)this.documents=port;}
 /** The thread must be the session's own subject's: checked here before the store is ever asked. */
 private void ownThread(PatientSession s,Actor a,UUID requested,UUID thread,boolean mustBeOpen){
  store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_MESSAGES,null,false);
   var t=owned("message_threads",a,thread,sub);
   if(mustBeOpen&&!"OPEN".equals(t.get("status")))throw new Problem("thread_closed");
   return true; // scoped() refuses an empty answer
  });
 }
 public Map<String,Object> threadFiles(PatientSession s,UUID requested,UUID thread){
  Actor a=actor(s);
  ownThread(s,a,requested,thread,false);
  return documents.list(a.cell(),a.facility(),thread);
 }
 /**
  * Adds a file to a conversation. The file goes to the document store first and is linked here afterwards; the fingerprint sent by the phone must match
  * the bytes received.
  */
 public Reply attachToThread(PatientSession s,UUID key,UUID requested,UUID thread,ThreadFile f){
  Actor a=actor(s);
  if(key==null)throw new Problem("idempotency_key_required");
  if(f==null||f.contentBase64()==null||f.fileName()==null||f.mediaType()==null)throw new Problem("invalid_document");
  ownThread(s,a,requested,thread,true);
  byte[] bytes;
  try{bytes=Base64.getDecoder().decode(f.contentBase64());}catch(IllegalArgumentException e){throw new Problem("invalid_document");}
  if(bytes.length==0)throw new Problem("invalid_document");
  String sha=sha256Hex(bytes);
  if(f.contentSha256()!=null&&!f.contentSha256().equalsIgnoreCase(sha))throw new Problem("content_digest_mismatch");
  // The store is called outside the portal transaction; the same key makes a retry the same stored document (no duplicate).
  Map<String,Object> doc=documents.store(a.cell(),a.facility(),thread,key,f.fileName(),f.mediaType(),f.contentBase64(),sha);
  UUID documentId;
  try{documentId=UUID.fromString(String.valueOf(doc.get("documentId")));}catch(IllegalArgumentException e){throw new Problem("document_store_unavailable");}
  return store.command(a,key,"PATIENT_ATTACH_FILE",List.of(thread,sha,f.fileName(),f.mediaType()),()->{
   UUID sub=authorize(s,a,requested,SCOPE_MESSAGES,null,false);
   owned("message_threads",a,thread,sub);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_portal.thread_documents(id,cell_id,facility_id,thread_id,subject_ref,document_id,sent_by,command_id,sha256) "+
    "VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT (cell_id,facility_id,document_id) DO NOTHING",id,a.cell(),a.facility(),thread,sub,documentId,s.accountId(),key,sha);
   store.event(a,key,"thread",thread,"ATTACH_FILE",1,Map.of("documentId",documentId.toString()));
   Map<String,Object> out=new LinkedHashMap<>(doc);out.remove("uploadedBy");
   return new Reply(201,out);
  });
 }
 /** A file of the patient's own thread: the thread is checked here, the document must be listed under that thread, and the store re-checks the hash. */
 public PortalDocumentStore.FileBytes threadFile(PatientSession s,UUID requested,UUID thread,UUID document){
  Actor a=actor(s);
  ownThread(s,a,requested,thread,false);
  Object list=documents.list(a.cell(),a.facility(),thread).get("documents");
  boolean listed=list instanceof List<?> l&&l.stream().anyMatch(d->d instanceof Map<?,?> m&&document.toString().equalsIgnoreCase(String.valueOf(m.get("documentId"))));
  if(!listed)throw new Problem("not_found");
  return documents.file(a.cell(),a.facility(),document);
 }
 private static String sha256Hex(byte[] b){
  try{return HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(b));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException(e);}
 }
 private volatile AppointmentHistorySource schedulingHistory=AppointmentHistorySource.UNAVAILABLE;
 @org.springframework.beans.factory.annotation.Autowired(required=false)
 public void appointmentHistorySource(AppointmentHistorySource source){if(source!=null)this.schedulingHistory=source;}
 /** Past and closed appointments of this subject, newest first: the portal's own requests merged with scheduling's
  * booked appointments (source "SCHEDULING"). A request already confirmed into a booking shows once, as the booking.
  * If scheduling cannot be read, the portal's rows are returned alone and each row says so (schedulingRead=false). */
 public List<Object> appointmentHistory(PatientSession s,UUID requested){
  Actor a=actor(s);
  UUID[] subject=new UUID[1];
  List<Object> own=portalHistory(s,a,requested,subject);
  List<Map<String,Object>> booked;boolean read=true;
  try{booked=schedulingHistory.history(a.cell(),a.facility(),subject[0]);}
  catch(RuntimeException e){booked=List.of();read=false;}
  Set<String> bookedRefs=new HashSet<>();
  List<Map<String,Object>> out=new ArrayList<>();
  for(var b:booked){
   if(b==null||b.get("id")==null)continue;
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("id",String.valueOf(b.get("id")));m.put("serviceCode",b.get("serviceCode"));m.put("status",b.get("status"));
   m.put("at",b.get("at"));m.put("source","SCHEDULING");bookedRefs.add(String.valueOf(b.get("id")));out.add(m);
  }
  for(Object o:own){
   @SuppressWarnings("unchecked") Map<String,Object> m=new LinkedHashMap<>((Map<String,Object>)o);
   if(m.get("appointmentRef")!=null&&bookedRefs.contains(String.valueOf(m.get("appointmentRef"))))continue;
   m.put("source","PORTAL");out.add(m);
  }
  final boolean schedulingRead=read;
  out.forEach(m->m.put("schedulingRead",schedulingRead));
  out.sort((x,y)->String.valueOf(y.get("at")).compareTo(String.valueOf(x.get("at"))));
  return new ArrayList<>(out.subList(0,Math.min(out.size(),100)));
 }
 /** Past appointments known to the portal. Also hands back the patient it resolved, which the caller needs to ask scheduling. */
 private List<Object> portalHistory(PatientSession s,Actor a,UUID requested,UUID[] subject){
  Timestamp now=Timestamp.from(clock.instant());
  return store.scoped(a,()->{
   UUID sub=authorize(s,a,requested,SCOPE_APPOINTMENTS,null,false);
   subject[0]=sub;
   return jsonRows("SELECT jsonb_build_object('id',id,'serviceCode',service_code,'status',status,'at',coalesce(starts_at,window_start),"+
    "'appointmentRef',appointment_ref,'updatedAt',updated_at)::text FROM medicuria_portal.appointment_requests WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
    "AND (status NOT IN ('REQUESTED','CONFIRMED') OR coalesce(starts_at,window_end)<=?::timestamptz) "+
    "ORDER BY coalesce(starts_at,window_start) DESC,id LIMIT 100",a.cell(),a.facility(),sub,now);
  });
 }
 /** Drawing 20 "Remove access": the patient ends a family member's access at once. Audited like a staff revoke. */
 public Reply removeAccess(PatientSession s,UUID key,UUID grantId,Reasoned r){
  Actor a=actor(s);
  if(r==null)throw new Problem("invalid_reason");
  return store.command(a,key,"PATIENT_REMOVE_ACCESS",List.of(grantId,r),()->{
   UUID own=ownSubject(s,a);
   var g=store.row("proxy_grants",a,grantId);
   if(!own.equals(g.get("subject_ref")))throw new Problem("not_found");
   String st=(String)g.get("status");
   grantTransition(st,"REVOKED");
   return store.step(a,key,"proxy_grants","grant",grantId,r.expectedVersion(),"REVOKE",
    "status='REVOKED',revoked_by=?,revoke_reason=?,revoked_at=clock_timestamp()",s.accountId(),r.reason());
  });
 }
 // ---- Drawing 20 "My profile": the account overview and the patient's requests to the hospital.
 public Map<String,Object> profile(PatientSession s){
  Actor a=actor(s);
  return store.scoped(a,()->{
   var rows=jdbc.queryForList("SELECT id,subject_ref,status,activated_by IS NOT NULL AS active_once,created_at FROM medicuria_portal.accounts "+
    "WHERE cell_id=? AND facility_id=? AND id=? AND status='ACTIVE'",a.cell(),a.facility(),s.accountId());
   if(rows.isEmpty())throw new Problem("account_not_found");
   var r=rows.get(0);
   if(store.closedByDeath(a,(UUID)r.get("subject_ref")))throw new Problem("subject_deceased");
   Long acting=jdbc.queryForObject("SELECT count(*) FROM medicuria_portal.proxy_grants WHERE cell_id=? AND facility_id=? AND proxy_account_id=? "+
    "AND status='ACTIVE' AND expires_at>clock_timestamp()",Long.class,a.cell(),a.facility(),s.accountId());
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("accountId",String.valueOf(r.get("id")));out.put("subjectRef",String.valueOf(r.get("subject_ref")));
   out.put("accessNumber","PP-"+String.valueOf(r.get("id")).substring(0,8).toUpperCase(Locale.ROOT));
   out.put("status",r.get("status"));out.put("since",String.valueOf(r.get("created_at")));
   out.put("actsForOthers",acting!=null&&acting>0);
   return out;
  });
 }
 public record ProfileChange(String fieldCode,String newText,String reason){
  public ProfileChange{
   if(fieldCode==null||!Set.of("IDENTITY","CONTACT","EMERGENCY_CONTACT","INSURANCE","PROXY_END","PIN_CHANGE").contains(fieldCode))throw new Problem("invalid_code");
   newText=text(newText,2000).strip();
   if(newText.length()<2)throw new Problem("invalid_text");
   if(reason!=null){reason=reason.strip();if(reason.length()>500)throw new Problem("invalid_text");if(reason.isEmpty())reason=null;}
  }
 }
 /** The patient asks to change a detail of their file. Only staff change the file itself. */
 public Reply requestProfileChange(PatientSession s,UUID key,ProfileChange c){
  Actor a=actor(s);
  if(c==null)throw new Problem("invalid_text");
  return store.command(a,key,"PATIENT_PROFILE_CHANGE",c,()->{
   UUID own=ownSubject(s,a);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_portal.profile_requests(id,cell_id,facility_id,account_id,subject_ref,field_code,new_text,reason) "+
    "VALUES(?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),s.accountId(),own,c.fieldCode(),c.newText(),c.reason());
   store.event(a,key,"profile_request",id,"REQUESTED",1);
   return new Reply(201,store.result("profile_requests",a,id));
  });
 }
 // ---- Drawing 20 "Consents and family": the patient's own portal consents, append-only; the newest choice per consent is in force.
 static final List<String> CONSENTS=List.of("CARE_TEAM_READ","SMS_MESSAGES","FAMILY_SHARING");
 public record ConsentChoice(String consentCode,Boolean given){
  public ConsentChoice{if(consentCode==null||!CONSENTS.contains(consentCode)||given==null)throw new Problem("invalid_code");}
 }
 /** The patient's latest answer for each consent question; a question never answered counts as "not given". */
 public List<Object> consents(PatientSession s){
  Actor a=actor(s);
  return store.scoped(a,()->{
   UUID own=ownSubject(s,a);
   return jsonRows("SELECT jsonb_build_object('consentCode',c.code,'given',coalesce(x.given,false),'changedAt',x.created_at)::text "+
    "FROM unnest(?::text[]) WITH ORDINALITY AS c(code,n) LEFT JOIN LATERAL (SELECT given,created_at FROM medicuria_portal.consent_choices "+
    "WHERE cell_id=? AND facility_id=? AND subject_ref=? AND consent_code=c.code ORDER BY created_at DESC,id DESC LIMIT 1) x ON true ORDER BY c.n",
    "{"+String.join(",",CONSENTS)+"}",a.cell(),a.facility(),own);
  });
 }
 /** Records one answer to a consent question. Each answer is a new row, so the history stays; the outbox tells the clinical record and the SMS sender. */
 public Reply chooseConsent(PatientSession s,UUID key,ConsentChoice c){
  Actor a=actor(s);
  if(c==null)throw new Problem("invalid_code");
  return store.command(a,key,"PATIENT_CONSENT_CHOICE",c,()->{
   UUID own=ownSubject(s,a);
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_portal.consent_choices(id,cell_id,facility_id,account_id,subject_ref,consent_code,given) VALUES(?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),s.accountId(),own,c.consentCode(),c.given());
   // The consumers (clinical record opening, SMS sender) need whose choice and which one; never read from portal tables.
   store.event(a,key,"consent_choice",id,c.given()?"GIVEN_"+c.consentCode():"WITHDRAWN_"+c.consentCode(),1,
    Map.of("subjectRef",own.toString(),"consentCode",c.consentCode(),"given",c.given()));
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("id",id.toString());out.put("consentCode",c.consentCode());out.put("given",c.given());out.put("version",1);
   return new Reply(201,out);
  });
 }
 // ---- Drawing 20 "Security > Open sessions": the patient sign-in sessions this portal has served (V331).
 /** The session id of a patient token: its sid claim, else its jti, else subject and issue time. Only its SHA-256 is kept. */
 static String sessionHash(org.springframework.security.oauth2.jwt.Jwt jwt){
  String sid=jwt.getClaimAsString("sid");
  if(sid==null||sid.isBlank())sid=jwt.getId();
  if(sid==null||sid.isBlank())sid=jwt.getSubject()+"|"+jwt.getIssuedAt();
  return PortalStore.sha("portal-session|"+sid);
 }
 /** A browser family in plain words, from the User-Agent; never the full string. */
 static String deviceOf(String ua){
  String u=ua==null?"":ua;
  String os=u.contains("Android")?"Android":u.contains("iPhone")||u.contains("iPad")?"iOS":u.contains("Windows")?"Windows":u.contains("Mac OS")?"macOS":u.contains("Linux")?"Linux":"Other";
  String br=u.contains("Edg/")?"Edge":u.contains("OPR/")?"Opera":u.contains("Chrome/")?"Chrome":u.contains("Firefox/")?"Firefox":u.contains("Safari/")?"Safari":"Browser";
  return br+" · "+os;
 }
 private volatile PortalModuleSwitch.Source module=PortalModuleSwitch.Source.NOT_CONNECTED;
 @org.springframework.beans.factory.annotation.Autowired(required=false)
 public void moduleSwitch(PortalModuleSwitch.Source source){if(source!=null)this.module=source;}
 /** Records the session, its last use to the minute, and refuses one the patient signed out, and everybody while the hospital has closed the portal or switched M18
  * off. The switch is asked before the transaction, so no database connection waits for the sign-in service. Runs in its own scoped transaction. */
 public void touchSession(PatientSession s,String hash,String device){
  Actor a=actor(s);
  if(module.off())throw new Problem("portal_closed");
  store.scoped(a,()->{
   if(!Boolean.TRUE.equals(store.setting(a,"m18.portalOpen")))throw new Problem("portal_closed");
   var known=jdbc.queryForList("SELECT ended_at IS NOT NULL AS ended,last_seen>clock_timestamp()-interval '1 minute' AS recent FROM medicuria_portal.patient_sessions "+
    "WHERE cell_id=? AND facility_id=? AND account_id=? AND session_hash=?",a.cell(),a.facility(),s.accountId(),hash);
   if(!known.isEmpty()&&Boolean.TRUE.equals(known.getFirst().get("ended")))throw new Problem("patient_identity_unverified");
   // A page asks for several things at once. Each of them used to write this same row and waited for the one before, holding a database connection.
   if(!known.isEmpty()&&Boolean.TRUE.equals(known.getFirst().get("recent")))return Boolean.TRUE;
   jdbc.update("INSERT INTO medicuria_portal.patient_sessions(id,cell_id,facility_id,account_id,session_hash,device) VALUES(?,?,?,?,?,?) "+
    "ON CONFLICT(cell_id,facility_id,account_id,session_hash) DO UPDATE SET last_seen=clock_timestamp() WHERE medicuria_portal.patient_sessions.ended_at IS NULL",
    UUID.randomUUID(),a.cell(),a.facility(),s.accountId(),hash,device);
   return Boolean.TRUE;
  });
 }
 /** Where this account is signed in now, with the caller's own session marked. */
 public List<Object> sessions(PatientSession s,String currentHash){
  Actor a=actor(s);
  return store.scoped(a,()->jsonRows("SELECT jsonb_build_object('id',id,'device',device,'firstSeen',first_seen,'lastSeen',last_seen,'current',session_hash=?)::text "+
   "FROM medicuria_portal.patient_sessions WHERE cell_id=? AND facility_id=? AND account_id=? AND ended_at IS NULL ORDER BY last_seen DESC LIMIT 20",
   currentHash,a.cell(),a.facility(),s.accountId()));
 }
 /** Sign out one of my other sessions. The current one is signed out by the sign-in page, not here. */
 public Reply endSession(PatientSession s,UUID key,UUID id,String currentHash){
  Actor a=actor(s);
  return store.command(a,key,"PATIENT_SESSION_END",List.of(id),()->{
   var r=jdbc.queryForList("SELECT session_hash,ended_at FROM medicuria_portal.patient_sessions WHERE cell_id=? AND facility_id=? AND account_id=? AND id=? FOR UPDATE",
    a.cell(),a.facility(),s.accountId(),id);
   if(r.isEmpty())throw new Problem("not_found");
   if(r.get(0).get("ended_at")!=null||currentHash.equals(String.valueOf(r.get(0).get("session_hash")).strip()))throw new Problem("invalid_transition");
   jdbc.update("UPDATE medicuria_portal.patient_sessions SET ended_at=clock_timestamp(),ended_by=? WHERE cell_id=? AND facility_id=? AND id=?",s.accountId(),a.cell(),a.facility(),id);
   store.event(a,key,"patient_session",id,"SIGNED_OUT",2);
   Map<String,Object> out=new LinkedHashMap<>();out.put("id",id.toString());out.put("status","ENDED");
   return new Reply(200,out);
  });
 }
 /** The patient's own requests to change their details, with the decision. */
 public List<Object> profileRequests(PatientSession s){
  Actor a=actor(s);
  return store.scoped(a,()->{
   ownSubject(s,a);
   return jsonRows("SELECT jsonb_build_object('id',id,'fieldCode',field_code,'newText',new_text,'state',status,'version',version,"+
    "'decisionReason',decision_reason,'createdAt',created_at)::text FROM medicuria_portal.profile_requests "+
    "WHERE cell_id=? AND facility_id=? AND account_id=? ORDER BY created_at DESC,id LIMIT 100",a.cell(),a.facility(),s.accountId());
  });
 }
 /** Takes back a change request that staff have not decided yet. */
 public Reply cancelProfileChange(PatientSession s,UUID key,UUID id,long expectedVersion){
  Actor a=actor(s);
  return store.command(a,key,"PATIENT_PROFILE_CANCEL",List.of(id,expectedVersion),()->{
   var r=store.row("profile_requests",a,id);
   if(!s.accountId().equals(r.get("account_id")))throw new Problem("not_found");
   if(!"PENDING".equals(r.get("status")))throw new Problem("invalid_transition");
   return store.step(a,key,"profile_requests","profile_request",id,expectedVersion,"CANCEL","status='CANCELLED'");
  });
 }
 /** Staff apply the change in the owning service, then mark it done; or refuse with a reason. Never the requester. */
 public Reply decideProfileChange(Actor staff,UUID key,UUID id,ProxyDecision d){
  staff.require("m18:account_manage");
  if(d==null)throw new Problem("invalid_decision");
  return store.command(staff,key,"DECIDE_PROFILE_CHANGE",List.of(id,d),()->{
   var r=store.row("profile_requests",staff,id);
   if(!"PENDING".equals(r.get("status")))throw new Problem("invalid_transition");
   if(staff.id().equals(r.get("account_id")))throw new Problem("own_request");
   if(!d.accept()&&(d.reason()==null||d.reason().strip().length()<3))throw new Problem("reason_required");
   return store.step(staff,key,"profile_requests","profile_request",id,d.expectedVersion(),d.accept()?"DONE":"REFUSE",
    "status=?,decided_by=?,decision_reason=?,decided_at=clock_timestamp()",d.accept()?"DONE":"REFUSED",staff.id(),
    d.reason()==null?null:d.reason().strip());
  });
 }
}

