package org.medicuria.privacy;

import java.time.Clock;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.privacy.Rules.*;

/**
 * Where the privacy office asks for a second person (V013, V014). Each rule ships 1: another person decides. With 0 the same person may, when they hold the right.
 * Switching a rule off takes a reason and a second person; switching it on takes one. PostgreSQL reads the same rules and refuses the same things.
 * Never here, because no hospital may choose it: consent itself, the review of emergency access, complaints and incidents, one's own record, and erasure.
 */
@RestController
@RequestMapping("/api/v1/privacy/facility-settings")
public class PersonRules {
 static final String CASES="case_closing_needs_second_person",HOLDS="hold_release_needs_second_person",CONSENTS="consent_steps_need_second_person",
  EVIDENCE="evidence_issue_needs_second_person",EVIDENCE_RULES="evidence_settings_need_second_person",
  SHARING="disclosure_review_needs_second_person",KEEPING="retention_policy_needs_second_person";
 /** The rules in the order of the page, with their words in English and French. */
 private static final Map<String,String[]> WORDS=new LinkedHashMap<>();
 static{
  WORDS.put(CASES,new String[]{"A patient's privacy request is answered by another person than the one who opened it (if not, the same person may)",
   "La demande d'un patient sur ses données est traitée par une autre personne que celle qui l'a ouverte (sinon, la même personne peut le faire)"});
  WORDS.put(HOLDS,new String[]{"A legal hold is ended by another person than the one who placed it (if not, the same person may)",
   "Une conservation légale est levée par une autre personne que celle qui l'a posée (sinon, la même personne peut le faire)"});
  WORDS.put(CONSENTS,new String[]{"A consent taken outside the desk is verified and activated by other people than the one who recorded it (if not, the same person may)",
   "Un consentement pris hors de l'accueil est vérifié et activé par d'autres personnes que celle qui l'a enregistré (sinon, la même personne peut le faire)"});
  WORDS.put(EVIDENCE,new String[]{"A proof for somebody outside is issued by another person than the one who asked for it (if not, the same person may)",
   "Une attestation destinée à l'extérieur est délivrée par une autre personne que celle qui l'a demandée (sinon, la même personne peut le faire)"});
  WORDS.put(EVIDENCE_RULES,new String[]{"The rules for issuing proofs are approved by another person than the one who proposed them (if not, the same person may)",
   "Les règles de délivrance des attestations sont approuvées par une autre personne que celle qui les a proposées (sinon, la même personne peut le faire)"});
  WORDS.put(SHARING,new String[]{"A request to share a patient's data is decided by another person than the one who asked (if not, the same person may)",
   "Une demande de communication des données d'un patient est décidée par une autre personne que celle qui l'a faite (sinon, la même personne peut le faire)"});
  WORDS.put(KEEPING,new String[]{"A keeping period is put in force by another person than the one who wrote it (if not, the same person may)",
   "Une durée de conservation est mise en vigueur par une autre personne que celle qui l'a rédigée (sinon, la même personne peut le faire)"});
 }
 public record Change(Object value,Long expectedVersion,String reason){}
 public record Answer(UUID proposalId,String decision,String note){}
 private final PrivacyStore store;private final Clock clock;
 public PersonRules(PrivacyStore store,Clock clock){this.store=store;this.clock=clock;}

 /** True when the hospital lets one person do both steps of this rule. Call inside the transaction of the step. */
 static boolean oneMay(JdbcTemplate jdbc,UUID cell,UUID facility,String key){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_privacy.person_rule_off(?,?,?)",Boolean.class,cell,facility,key));
 }
 private record InForce(int value,long version){}
 private InForce inForce(Actor a,String key){
  var r=store.jdbc().queryForList("SELECT value,version FROM medicuria_privacy.person_rule_changes WHERE cell_id=? AND facility_id=? AND setting_key=? AND state='IN_FORCE' "+
   "ORDER BY version DESC LIMIT 1",a.cell(),a.facility(),key);
  return r.isEmpty()?new InForce(1,0):new InForce(((Number)r.getFirst().get("value")).intValue(),((Number)r.getFirst().get("version")).longValue());
 }
 private static boolean mayEdit(Actor a){return a.permissions().contains("m32:case_review")||a.permissions().contains(SETTINGS);}
 /** Every rule with its value and version, and the change that waits for a second person. */
 private Map<String,Object> view(Actor a){
  List<Map<String,Object>> out=new ArrayList<>();
  for(var w:WORDS.entrySet()){
   var now=inForce(a,w.getKey());
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("key",w.getKey());m.put("type","INTEGER");m.put("labelEn",w.getValue()[0]);m.put("labelFr",w.getValue()[1]);m.put("value",now.value());m.put("default",1);
   m.put("min",0);m.put("max",1);m.put("locked",List.of());m.put("version",now.version());m.put("proposal",null);
   for(var p:store.jdbc().queryForList("SELECT change_id,value,base_version,reason,asked_by,asked_at FROM medicuria_privacy.person_rule_changes "+
     "WHERE cell_id=? AND facility_id=? AND setting_key=? AND state='ASKED'",a.cell(),a.facility(),w.getKey())){
    Map<String,Object> q=new LinkedHashMap<>();
    q.put("proposalId",p.get("change_id").toString());q.put("value",p.get("value"));q.put("baseVersion",p.get("base_version"));q.put("reason",p.get("reason"));
    q.put("proposedBy",p.get("asked_by").toString());q.put("proposedAt",((java.sql.Timestamp)p.get("asked_at")).toInstant().toString());
    q.put("canDecide",mayEdit(a)&&!a.id().equals(p.get("asked_by")));
    m.put("proposal",q);
   }
   out.add(m);
  }
  return new LinkedHashMap<>(Map.of("settings",out,"canEdit",mayEdit(a)));
 }
 /** For those who change the rules, and for the privacy office, whose steps they govern. */
 public Map<String,Object> settings(Actor a){
  if(!mayEdit(a))a.require("m32:read");
  return store.scoped(a,()->view(a));
 }
 private void lock(Actor a){store.jdbc().queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,32))::text","m32|person-rules|"+a.cell()+"|"+a.facility());}
 private static String text(String raw){
  String t=raw==null?"":raw.strip();
  if(t.length()<5||t.length()>300||t.chars().anyMatch(c->c<32))throw new Problem("invalid_setting");
  return t;
 }
 /** Switches a rule on at once (200), or asks to switch it off (202): that counts only when another person agrees ({@link #decide}). */
 public PrivacyStore.Reply change(Actor a,UUID key,String rule,Change c){
  a.requireSetting("m32:case_review");
  if(!WORDS.containsKey(rule))throw new Problem("not_found");
  if(c==null||c.expectedVersion()==null||!(c.value() instanceof Number n)||n.doubleValue()!=0&&n.doubleValue()!=1)throw new Problem("invalid_setting");
  int value=n.intValue();String reason=text(c.reason());
  return store.command(a,key,"SET_PERSON_RULE|"+rule,c,()->{
   lock(a);
   var now=inForce(a,rule);
   if(now.version()!=c.expectedVersion())throw new Problem("stale_version");
   UUID id=UUID.randomUUID();
   if(value==0&&now.value()==1){
    Integer open=store.jdbc().queryForObject("SELECT count(*) FROM medicuria_privacy.person_rule_changes WHERE cell_id=? AND facility_id=? AND setting_key=? AND state='ASKED'",
     Integer.class,a.cell(),a.facility(),rule);
    if(open!=null&&open>0)throw new Problem("setting_proposal_open");
    store.jdbc().update("INSERT INTO medicuria_privacy.person_rule_changes(change_id,cell_id,facility_id,setting_key,value,base_version,reason,asked_by) VALUES(?,?,?,?,0,?,?,?)",
     id,a.cell(),a.facility(),rule,now.version(),reason,a.id());
    store.event(a,key,"person_rule",id,"ASK_TO_SWITCH_OFF",now.version()+1);
    return new PrivacyStore.Reply(202,view(a));
   }
   // Already as asked: nothing is written, so an "off" that is in force is never repeated by one person.
   if(value==now.value())return new PrivacyStore.Reply(200,view(a));
   store.jdbc().update("INSERT INTO medicuria_privacy.person_rule_changes(change_id,cell_id,facility_id,setting_key,value,base_version,reason,asked_by,state,version,decided_by,decided_at) "+
    "VALUES(?,?,?,?,1,?,?,?,'IN_FORCE',?,?,clock_timestamp())",id,a.cell(),a.facility(),rule,now.version(),reason,a.id(),now.version()+1,a.id());
   store.event(a,key,"person_rule",id,"SWITCH_ON",now.version()+1);
   return new PrivacyStore.Reply(200,view(a));
  });
 }
 /** Another person agrees to switch the rule off, or refuses with a reason. The person who asked never decides. */
 public PrivacyStore.Reply decide(Actor a,UUID key,String rule,Answer d){
  a.requireSetting("m32:case_review");
  if(!WORDS.containsKey(rule))throw new Problem("not_found");
  boolean approve=d!=null&&"APPROVE".equals(d.decision());
  if(d==null||d.proposalId()==null||!approve&&!"REJECT".equals(d.decision()))throw new Problem("invalid_setting");
  String note=approve&&(d.note()==null||d.note().isBlank())?null:text(d.note());
  return store.command(a,key,"DECIDE_PERSON_RULE|"+rule,d,()->{
   lock(a);
   var rows=store.jdbc().queryForList("SELECT asked_by,base_version,state FROM medicuria_privacy.person_rule_changes WHERE cell_id=? AND facility_id=? AND setting_key=? AND change_id=? FOR UPDATE",
    a.cell(),a.facility(),rule,d.proposalId());
   if(rows.isEmpty())throw new Problem("not_found");
   var p=rows.getFirst();
   if(!"ASKED".equals(p.get("state")))throw new Problem("setting_already_decided");
   if(a.id().equals(p.get("asked_by")))throw new Problem("independent_checker_required");
   long base=((Number)p.get("base_version")).longValue();
   if(approve&&inForce(a,rule).version()!=base)throw new Problem("stale_version");
   store.jdbc().update("UPDATE medicuria_privacy.person_rule_changes SET state=?,version=?,decided_by=?,decided_at=clock_timestamp(),decision_note=? WHERE change_id=? AND cell_id=? AND facility_id=?",
    approve?"IN_FORCE":"REFUSED",approve?base+1:null,a.id(),note,d.proposalId(),a.cell(),a.facility());
   store.event(a,key,"person_rule",d.proposalId(),approve?"SWITCH_OFF":"REFUSE_SWITCH_OFF",base+1);
   return new PrivacyStore.Reply(200,view(a));
  });
 }

 private Actor actor(Jwt jwt){return PrivacyPlatform.actor(jwt,clock.instant());}
 private static UUID key(String header){
  try{return UUID.fromString(Objects.requireNonNull(header));}
  catch(IllegalArgumentException|NullPointerException e){throw new Problem("idempotency_key_required");}
 }
 private static ResponseEntity<Object> answer(int status,Object body){return ResponseEntity.status(status).header("Cache-Control","no-store").body(body);}
 @GetMapping
 public ResponseEntity<Object> read(@AuthenticationPrincipal Jwt jwt){return answer(200,settings(actor(jwt)));}
 @PostMapping("/{settingKey}")
 public ResponseEntity<Object> save(@AuthenticationPrincipal Jwt jwt,@PathVariable String settingKey,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Change change){
  var r=change(actor(jwt),key(key),settingKey,change);return answer(r.status(),r.body());
 }
 @PostMapping("/{settingKey}/decision")
 public ResponseEntity<Object> decision(@AuthenticationPrincipal Jwt jwt,@PathVariable String settingKey,
       @RequestHeader(value="Idempotency-Key",required=false)String key,@RequestBody Answer body){
  var r=decide(actor(jwt),key(key),settingKey,body);return answer(r.status(),r.body());
 }
}
