package org.medicuria.programmes;

import static org.medicuria.programmes.Db.m;
import static org.medicuria.programmes.Domain.*;

import java.util.*;
import java.util.function.BiFunction;
import java.util.function.Function;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.medicuria.programmes.Db.Reply;

/**
 * Drawn steps on programme pages whose rows are computed or read from an owner module (V103): the malaria monthly breakdown, the commodity list,
 * payer receivables, weekly threshold alerts, preauthorisations (M20), the use and access report, remittances, cost centres and the exchange outbox.
 * The row stays where it is computed. The first step stores the row as a keyed record (programme_keyed_records: screen, key and the row as seen, a
 * snapshot that is never changed) and the drawn state lives in programme_signoffs like the other drawn steps (V100). Only the drawn transitions are
 * taken (the database refuses any other); a second-person step needs the approve permission and another person than the maker unless the hospital
 * set register_single_person_verify; every step writes its audit and outbox event in the same transaction. A step is only taken on a row the page can
 * still read (the view is read again before the step). The access report is made ready to send and is "sent" only when a person writes who sent it, when and how.
 * Outbox "Send again" proposes the redrive of the failed message (two-person: approved on the errors page, then re-queued through the outbox).
 * "Ask the stock office" also writes an audit and outbox event for the stock office (M22), with the commodity code, in the same transaction.
 */
@Service
public class KeyedSteps {
 static final String S="medicuria_programmes.";
 static final UUID NIL=new UUID(0L,0L);
 record K(String screen,String[] perms,String start,Map<String,DrawnSteps.Step> steps,String listKey,Function<Map<String,Object>,String> key,
  Function<Map<String,Object>,String> startOf,BiFunction<KeyedSteps,Actor,Map<String,Object>> view){}

 private static DrawnSteps.Step st(String id,String from,String to,boolean reason,boolean second){return new DrawnSteps.Step(id,Set.of(from.split(",")),to,reason,second);}
 private static Map<String,DrawnSteps.Step> steps(DrawnSteps.Step... s){Map<String,DrawnSteps.Step> o=new LinkedHashMap<>();for(var x:s)o.put(x.id(),x);return Map.copyOf(o);}
 private static String s(Object o){return o==null?"":String.valueOf(o);}
 private static Function<Map<String,Object>,String> fixed(String v){return r->v;}
 static final String[] SUR={Perm.SURVEILLANCE_READ,Perm.SURVEILLANCE_COMMAND,Perm.SURVEILLANCE_APPROVE},COV={Perm.COVERAGE_READ,Perm.COVERAGE_COMMAND,Perm.COVERAGE_APPROVE},
  FIN={Perm.FINANCE_READ,Perm.FINANCE_COMMAND,Perm.FINANCE_APPROVE},OUT={Perm.OUTBOX_READ,Perm.OUTBOX_COMMAND,Perm.EXCEPTIONS_APPROVE};

 /** The keyed screens; step ids, states, reasons and second-person marks are those of lib/programmes/drawn/spec.generated.ts. */
 static final Map<String,K> SCREENS=Map.ofEntries(
  Map.entry("mover",new K("mover",SUR,"OPEN",steps(st("a0","OPEN","CLOSED",false,false)),"items",r->s(r.get("period")),fixed("OPEN"),(k,a)->k.overviews.malBreakdown(a,null))),
  Map.entry("commodity",new K("commodity",SUR,"OK",steps(st("a0","OK,ALERT","SENT",true,false),st("a1","SENT","OK",true,false)),"items",r->s(r.get("code")),
   r->"ALERT".equals(s(r.get("status")))||"LOW".equals(s(r.get("status")))||"OUT".equals(s(r.get("status")))?"ALERT":"OK",(k,a)->k.views.commodities(a))),
  Map.entry("receivables",new K("receivables",FIN,"OPEN",steps(st("a0","OPEN","OPEN",true,false),st("a1","OPEN","DONE",true,false),st("a2","OPEN","PENDING",true,false),st("a3","PENDING","CLOSED",false,true)),
   "payers",r->s(r.get("payerRef"))+"-"+s(r.get("currency")),fixed("OPEN"),(k,a)->k.views.payerAgeing(a))),
  Map.entry("sdash",new K("sdash",SUR,"OK",steps(st("a0","ALERT","PROGRESS",true,false),st("a1","PROGRESS","OK",true,true)),"items",r->s(r.get("weekStart"))+"|"+s(r.get("conditionCode")),
   r->"ALERT".equals(s(r.get("status")))?"ALERT":"OK",(k,a)->k.weekly(a))),
  Map.entry("reserve",new K("reserve",COV,"NEW",steps(st("a0","NEW","SENT",false,false),st("a1","SENT","OK",true,false),st("a2","SENT","REJECTED",true,false),st("a3","OK","CLOSED",true,false)),
   "items",r->s(r.get("id")),fixed("NEW"),(k,a)->k.views.preauthorisations(a))),
  Map.entry("access",new K("access",COV,"NEW",steps(st("a0","NEW","PENDING",false,false),st("a1","PENDING",DrawnSteps.HELD,false,true),st(SentByHand.STEP,DrawnSteps.HELD,"SENT",false,false),st("a2","SENT","DONE",true,false),st("a3","SENT","NEW",true,false)),
   "items",r->s(r.get("period")),fixed("NEW"),(k,a)->k.reg.accessReport(a,12,null))),
  Map.entry("remit",new K("remit",FIN,"NEW",steps(st("a0","NEW","PENDING",false,false),st("a1","PENDING","DONE",false,true)),"items",r->s(r.get("id")),fixed("NEW"),(k,a)->k.cov.remittances(a,null))),
  Map.entry("costs",new K("costs",FIN,"ACTIVE",steps(st("a0","ACTIVE","ACTIVE",true,false)),"items",r->s(r.get("id")),fixed("ACTIVE"),(k,a)->k.cov.costCentres(a))),
  Map.entry("outbox",new K("outbox",OUT,"SENT",steps(st("a0","ALERT","SENT",true,false),st("a1","SENT","DONE",true,false)),"items",r->s(r.get("id")!=null?r.get("id"):r.get("eventId")),
   r->Set.of("failed","quarantined","FAILED","QUARANTINED","HELD").contains(s(r.get("state")))?"ALERT":"SENT",(k,a)->k.x.outbox(a,null,null,null,null,null,0,100))));

 /** sentBy, sentOn (yyyy-mm-dd) and sentWay belong to the step "sent" only. */
 public record KeyedStep(String key,Long expectedVersion,String reason,String sentBy,String sentOn,String sentWay){
  KeyedStep(String key,Long expectedVersion,String reason){this(key,expectedVersion,reason,null,null,null);}
 }

 private final Db db;
 @Autowired @Lazy OwnerViews views;
 @Autowired @Lazy ProgrammeOverviews overviews;
 @Autowired @Lazy Registers reg;
 @Autowired @Lazy Coverage cov;
 @Autowired @Lazy Exchange x;
 public KeyedSteps(Db db){this.db=db;}

 static K screen(String screen){K k=SCREENS.get(screen);if(k==null)throw new Violation("not_found");return k;}
 /** Weekly counts with the week on each row, so a threshold alert is keyed by week and condition. */
 private Map<String,Object> weekly(Actor a){
  var w=overviews.weeklyCounts(a);
  @SuppressWarnings("unchecked") var l=(List<Map<String,Object>>)w.get("items");
  if(l!=null)for(var r:l)r.put("weekStart",w.get("weekStart"));
  return w;
 }
 @SuppressWarnings("unchecked")
 private static List<Map<String,Object>> rows(K k,Map<String,Object> v){
  Object l=v==null?null:v.get(k.listKey());return l instanceof List<?> x?(List<Map<String,Object>>)x:List.of();
 }

 /** The page's own view, each row with its key and drawn state (drawnKey, drawnId, drawnStatus, drawnVersion); the view's other fields as they are. */
 public Map<String,Object> list(Actor a,String screen){
  K k=screen(screen);a.require(k.perms()[0]);
  Map<String,Object> v=new LinkedHashMap<>(k.view().apply(this,a));
  var l=rows(k,v);
  db.scoped(a,()->{
   for(var r:l){
    String key=k.key().apply(r);r.put("drawnKey",key);
    var o=db.rows("SELECT o.id,o.status,o.version,o.sent_by,o.sent_on,o.sent_way,k.id AS record_id FROM "+S+"programme_keyed_records k LEFT JOIN "+S+"programme_signoffs o ON o.screen=k.screen AND o.record_id=k.id WHERE k.screen=? AND k.record_key=?",screen,key);
    if(o.isEmpty()){r.put("drawnStatus",k.startOf().apply(r));r.put("drawnVersion",0L);}
    else{var x=o.getFirst();r.put("drawnId",s(x.get("recordId")));r.put("drawnStatus",x.get("status")==null?k.startOf().apply(r):x.get("status"));r.put("drawnVersion",x.get("version")==null?0L:x.get("version"));
     r.put("drawnSentBy",x.get("sentBy"));r.put("drawnSentOn",x.get("sentOn"));r.put("drawnSentWay",x.get("sentWay"));}
   }
   return Boolean.TRUE;
  });
  return v;
 }

 /** Takes one step on a row that another module owns. The row is read again from its owner first; a row that is gone is refused. */
 public Reply step(Actor a,UUID cmd,String screen,String stepId,KeyedStep q){
  K k=screen(screen);var st=k.steps().get(stepId);
  if(st==null)throw new Violation("not_found");
  a.require(st.second()?k.perms()[2]:k.perms()[1]);
  if(q==null||q.expectedVersion()==null)throw new Violation("invalid_field",List.of("expectedVersion"));
  if(q.key()==null||q.key().isBlank()||q.key().length()>200)throw new Violation("invalid_field",List.of("key"));
  String why=st.reason()?reason(q.reason()):q.reason()==null||q.reason().isBlank()?null:reason(q.reason());
  SentByHand sent=SentByHand.of(stepId,q.sentBy(),q.sentOn(),q.sentWay());
  // The row must still be on the page: read the owner's view again (outside the command transaction, as the page does).
  var row=rows(k,k.view().apply(this,a)).stream().filter(r->q.key().equals(k.key().apply(r))).findFirst().orElseThrow(()->new Violation("not_found"));
  String start=k.startOf().apply(row);
  return db.command(a,cmd,"KEYED_STEP|"+screen+"|"+q.key()+"|"+stepId,q,()->{
   db.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,43))::text",a.facility()+"|"+screen+"|"+q.key());
   var rec=db.rows("SELECT id FROM "+S+"programme_keyed_records WHERE screen=? AND record_key=?",screen,q.key());
   UUID id;
   if(rec.isEmpty()){
    id=UUID.randomUUID();
    db.jdbc.update("INSERT INTO "+S+"programme_keyed_records(id,cell_id,facility_id,screen,record_key,snapshot,created_by) VALUES(?,?,?,?,?,?::jsonb,?)",
     id,a.cell(),a.facility(),screen,q.key(),db.encode(new TreeMap<>(row)),a.id());
   }else id=UUID.fromString(s(rec.getFirst().get("id")));
   var cur=db.rows("SELECT * FROM "+S+"programme_signoffs WHERE screen=? AND record_id=? FOR UPDATE",screen,id);
   long version=cur.isEmpty()?0L:((Number)cur.getFirst().get("version")).longValue();
   if(q.expectedVersion()!=version)throw new Violation("stale_version");
   String from=cur.isEmpty()?start:(String)cur.getFirst().get("status");
   if(!st.from().contains(from))throw new Violation("invalid_transition");
   UUID signoff;
   if(cur.isEmpty()){
    if(st.second())throw new Violation("invalid_transition");
    boolean single=FacilitySettings.current(db).getOrDefault("register_single_person_verify",0L)==1L;
    signoff=UUID.randomUUID();
    db.jdbc.update("INSERT INTO "+S+"programme_signoffs(id,cell_id,facility_id,screen,record_id,source_author,status,start_status,single_person_allowed,maker_by,last_step,last_reason,last_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
     signoff,a.cell(),a.facility(),screen,id,NIL,st.to(),start,single,a.id(),stepId,why,a.id());
   }else{
    var o=cur.getFirst();signoff=UUID.fromString(s(o.get("id")));
    boolean single=Boolean.TRUE.equals(o.get("singlePersonAllowed"));
    if(st.second()&&!single&&a.id().toString().equals(s(o.get("makerBy"))))throw new Violation("second_person_required");
    db.jdbc.update("UPDATE "+S+"programme_signoffs SET status=?,verified_by=COALESCE(?,verified_by),last_step=?,last_reason=?,last_by=?,last_at=clock_timestamp(),version=version+1"+SentByHand.COLUMNS+" WHERE id=?",
     DrawnSteps.args(Arrays.asList(st.to(),st.second()?a.id():null,stepId,why,a.id()),SentByHand.columns(sent,st.to()),signoff));
   }
   db.jdbc.update("INSERT INTO "+S+"programme_register_steps(id,cell_id,facility_id,register,record_id,step,from_status,to_status,reason,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),screen,id,stepId,from,st.to(),why,a.id(),cmd);
   db.audit(a,cmd,"DRAWN_SIGNOFF",id,"STEP_"+stepId.toUpperCase(Locale.ROOT),from,st.to(),version+1,SentByHand.details(sent,m("screen",screen)));
   if("outbox".equals(screen)&&"a0".equals(stepId)){
    // "Send again" proposes the redrive of the failed message on its open exchange exception (Exchange.resolve PROPOSE REDRIVE). A second person
    // approves it on the errors page, which re-queues the message through the outbox; a payload is never edited.
    UUID msg;try{msg=UUID.fromString(q.key());}catch(IllegalArgumentException e){throw new Violation("not_found");}
    var ex=db.rows("SELECT * FROM "+S+"exchange_exceptions WHERE message_ref=? AND status='OPEN' FOR UPDATE",msg);
    if(ex.isEmpty())throw new Violation("invalid_transition");
    var e=ex.getFirst();x.redriveable(e);UUID eid=UUID.fromString(s(e.get("id")));long ev=((Number)e.get("version")).longValue();
    db.jdbc.update("UPDATE "+S+"exchange_exceptions SET status='PROPOSED',resolution='REDRIVE',corrected_source_ref=NULL,reason=?,proposed_by=?,version=version+1 WHERE id=?",why,a.id(),eid);
    db.audit(a,cmd,"EXCEPTION",eid,"PROPOSED","OPEN","PROPOSED",ev+1,m("resolution","REDRIVE","reason",why));
   }
   if("commodity".equals(screen)&&"a0".equals(stepId))
    // Hand-off to the stock office (M22): its own audit event and outbox event (programmes.commodity_request.restock_requested) in this transaction;
    // the audit details carry the commodity code, M22 decides what to supply.
    db.audit(a,cmd,"COMMODITY_REQUEST",id,"RESTOCK_REQUESTED",null,"SENT",1,m("target","M22","commodityCode",q.key()));
   var out=new LinkedHashMap<>(db.one("SELECT * FROM "+S+"programme_signoffs WHERE id=?",signoff));out.put("drawnKey",q.key());
   return new Reply(200,out);
  });
 }
}
