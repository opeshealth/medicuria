package org.medicuria.medication;

import java.sql.*;
import java.text.Normalizer;
import java.time.Instant;
import java.util.*;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Medicines the hospital adds to those that always need a witness (V1507): append-only versions with author, time and reason; without a row the default of
 * the database applies, an empty list. The fixed list of controlled medicines (V1390) is not here and cannot be changed or shortened by it. The database decides for every
 * dose; {@link MedicationDoses} only shows the same answer before the check.
 */
public final class MedicationWitnessList extends MedicationSupport {
 /** Works on the connections and the module gate of another medicine service. */
 public MedicationWitnessList(MedicationDoses doses){super(doses.connections,doses.gate);}
 private record Row(List<String> words,long version,Instant changedAt){}
 private static List<String> words(ResultSet r,int column) throws SQLException{return List.of((String[])r.getArray(column).getArray());}
 private static Row row(Connection c,TrustedAccessContext a) throws SQLException{
  var chosen=SafetySql.one(c,"SELECT words,version,changed_at FROM medication_witness_lists WHERE tenant_id=? AND facility_id=? ORDER BY version DESC LIMIT 1",
   r->new Row(words(r,1),r.getLong(2),r.getTimestamp(3).toInstant()),a.tenantId(),a.facilityId());
  return chosen.isPresent()?chosen.get():new Row(SafetySql.one(c,"SELECT medication_witness_words_default()",r->words(r,1)).orElseThrow(),0,null);
 }
 private static Map<String,Object> view(Row x){
  return map("words",new ArrayList<Object>(x.words()),"version",x.version(),"changedAt",x.changedAt()==null?null:x.changedAt().toString());
 }
 /** One name on each line, written as people write it; kept without accents and capitals, each once. A strength or a second word is refused, not dropped. */
 static List<String> parse(String text){
  var out=new TreeSet<String>();
  for(String line:(text==null?"":text).split("\\R")){
   String word=Normalizer.normalize(line.strip(),Normalizer.Form.NFD).replaceAll("\\p{M}+","").toLowerCase(Locale.ROOT);
   if(word.isEmpty())continue;
   if(!word.matches("[a-z]{4,40}"))throw new SafetyRefused("invalid_settings");
   out.add(word);
  }
  if(out.size()>60)throw new SafetyRefused("invalid_settings");
  return List.copyOf(out);
 }
 public Map<String,Object> settings(TrustedAccessContext a){
  gate.authorizationRef();
  if(!a.capabilities().contains("clinical:workflow_rules"))need(a,"medication:read");
  return tx(c->view(row(c,a)));
 }
 /** A new version (clinical:workflow_rules). It applies to every dose checked from now on; a dose already checked keeps the answer it got. */
 public Map<String,Object> change(TrustedAccessContext a,UUID command,Long seenVersion,String text,String reasonCode,Instant now){
  gate.authorizationRef();need(a,"clinical:workflow_rules");
  if(command==null||reasonCode==null||!reasonCode.matches("[A-Z][A-Z0-9_]{2,63}")||(seenVersion!=null&&seenVersion<0))throw new SafetyRefused("invalid_settings");
  List<String> asked=parse(text);
  return tx(c->{
   SafetySql.query(c,"SELECT pg_advisory_xact_lock(hashtextextended(?,0))",r->r.getObject(1),"medication-witness-list|"+a.tenantId()+"|"+a.facilityId());
   var prior=SafetySql.one(c,"SELECT words,changed_by,reason_code FROM medication_witness_lists WHERE tenant_id=? AND facility_id=? AND command_id=?",
    r->words(r,1).equals(asked)&&a.actorId().equals(r.getObject(2,UUID.class))&&reasonCode.equals(r.getString(3)),a.tenantId(),a.facilityId(),command);
   if(prior.isPresent()){
    if(!prior.get())throw new SafetyRefused("command_id_reused");
    var m=view(row(c,a));m.put("replay",true);return m;
   }
   long inForce=row(c,a).version();
   if(seenVersion!=null&&inForce!=seenVersion)throw new SafetyRefused("stale_version");
   SafetySql.exec(c,"INSERT INTO medication_witness_lists(tenant_id,facility_id,version,command_id,words,reason_code,changed_by,changed_at) VALUES(?,?,?,?,string_to_array(?,','),?,?,?)",
    a.tenantId(),a.facilityId(),inForce+1,command,String.join(",",asked),reasonCode,a.actorId(),now);
   event(c,a,"medication_witness_list",a.facilityId(),inForce+1,"medication.witness_list.changed",command,map("facilityId",a.facilityId().toString(),"version",inForce+1));
   var m=view(row(c,a));m.put("replay",false);return m;
  });
 }
}
