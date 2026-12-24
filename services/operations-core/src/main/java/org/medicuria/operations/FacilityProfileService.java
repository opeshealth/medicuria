package org.medicuria.operations;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Shared facility profile: hospital name, print identity, default currency and language, date and time display.
 * Read from the database on every call, so a change takes effect without a restart.
 * The time zone belongs to M02 (medicuria_schedule.facility_settings) and is deliberately absent.
 */
@Service
public final class FacilityProfileService {
 /** openingHours, confidentialityLine and sealWatermark (V1395) are read by the letterhead; sealWatermark null counts as shown. */
 public record Values(String hospitalName,String defaultCurrency,String defaultLanguage,String dateFormat,String timeFormat,
  String address,String phone,String email,String logoMediaType,String logoBase64,
  String city,String sealMediaType,String sealBase64,String taxNumber,String authorisationNumber,
  String openingHours,String confidentialityLine,Boolean sealWatermark){
  public Values(String hospitalName,String defaultCurrency,String defaultLanguage,String dateFormat,String timeFormat,
   String address,String phone,String email,String logoMediaType,String logoBase64,
   String city,String sealMediaType,String sealBase64){this(hospitalName,defaultCurrency,defaultLanguage,dateFormat,timeFormat,address,phone,email,logoMediaType,logoBase64,city,sealMediaType,sealBase64,null,null);}
  public Values(String hospitalName,String defaultCurrency,String defaultLanguage,String dateFormat,String timeFormat,
   String address,String phone,String email,String logoMediaType,String logoBase64,
   String city,String sealMediaType,String sealBase64,String taxNumber,String authorisationNumber){this(hospitalName,defaultCurrency,defaultLanguage,dateFormat,timeFormat,address,phone,email,logoMediaType,logoBase64,city,sealMediaType,sealBase64,taxNumber,authorisationNumber,null,null,true);}
 }
 /** version 0 and configured=false until an administrator saves the first version; name and currency are then null, never guessed. */
 public record Profile(boolean configured,long version,Values values,String changedBy,String changedAt){}
 public record Change(long version,List<String> changedFields,String reason,String changedBy,String changedAt){}
 public record ChangeRequest(Long expectedVersion,UUID commandId,String reason,Values values){}

 static final Values DEFAULTS=new Values(null,null,"en","DD/MM/YYYY","24H",null,null,null,null,null,null,null,null,null,null,null,null,true);
 static final int MAX_LOGO_BASE64=24000;
 /** A seal of the hospital's own: PNG only (it must be able to carry a transparent background), 64 KB at most. */
 static final int MAX_SEAL_BASE64=88000;
 private static final Set<String> DATES=Set.of("DD/MM/YYYY","MM/DD/YYYY","YYYY-MM-DD");

 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 public FacilityProfileService(OperationsStore store,JdbcTemplate jdbc){this.store=store;this.jdbc=jdbc;}

 /**
  * Any member of the facility: every screen and print needs these non-sensitive values. No permission is checked here on purpose.
  * The caller is either an admitted grant (FacilityProfileApi) or a signed-in member without one (FacilityDisplayApi); rows are scoped by RLS to its cell and facility.
  */
 public Profile current(OperationWorkflow.Actor actor){return store.scoped(actor,()->load(actor));}

 public List<Change> history(OperationWorkflow.Actor actor,int limit){
  actor.require("m29:read");
  if(limit<1||limit>100)throw new WorkflowViolation("invalid_limit");
  return store.scoped(actor,()->jdbc.query("SELECT version,changed_fields,change_reason,changed_by,changed_at FROM "+
   "medicuria_operations.facility_profile_versions WHERE cell_id=? AND facility_id=? ORDER BY version DESC LIMIT ?",
   (rs,i)->new Change(rs.getLong(1),List.of((String[])rs.getArray(2).getArray()),rs.getString(3),rs.getString(4),
    rs.getTimestamp(5).toInstant().toString()),actor.cell(),actor.facility(),limit));
 }

 public Profile change(OperationWorkflow.Actor actor,ChangeRequest request){
  // The administrator saves the profile. An approver (the director) may save it too where the hospital chose so; the setting is read below.
  boolean administers=actor.permissions().contains("m29:settings_manage");
  if(!administers&&!actor.permissions().contains("m29:publish"))actor.require("m29:settings_manage");
  if(request==null||request.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  if(request.expectedVersion()==null||request.expectedVersion()<0)throw new WorkflowViolation("invalid_facility_profile");
  String reason=text(request.reason(),3,200,true);
  Values next=validate(request.values());
  String digest=store.sha(store.encode(List.of(request.expectedVersion(),reason,next)));
  return store.scoped(actor,()->{
   lock(actor);
   if(!administers&&M29Approvals.directorMayChangeProfile(jdbc,actor)!=M29Approvals.DIRECTOR_SAVES)throw new WorkflowViolation("permission_denied");
   var replay=jdbc.queryForList("SELECT version,request_digest FROM medicuria_operations.facility_profile_versions "+
    "WHERE cell_id=? AND facility_id=? AND changed_by=? AND command_id=?",actor.cell(),actor.facility(),actor.actor(),request.commandId());
   Profile before=load(actor);
   if(!replay.isEmpty()){
    if(!digest.equals(replay.getFirst().get("request_digest")))throw new WorkflowViolation("idempotency_collision");
    if(before.version()!=((Number)replay.getFirst().get("version")).longValue())throw new WorkflowViolation("idempotency_result_superseded");
    return before;
   }
   if(M29Approvals.profileNeedsSecondPerson(jdbc,actor))throw new WorkflowViolation("second_person_required");
   List<String> changed=changedSince(before,request.expectedVersion(),next);
   insert(actor,new Accepted(before.version()+1,next,changed,reason,request.commandId(),digest,actor.actor(),null,null));
   return load(actor);
  });
 }

 /** One change of the profile at a time in a facility: saving, proposing and deciding all wait for this lock. */
 void lock(OperationWorkflow.Actor actor){
  jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,0))::text","m29profile|"+actor.cell()+"|"+actor.facility());
 }
 /** The fields a change touches. Refuses a change made on an older version and one that changes nothing. */
 static List<String> changedSince(Profile before,long expectedVersion,Values next){
  if(before.version()!=expectedVersion)throw new WorkflowViolation("stale_version");
  List<String> changed=changedFields(inForce(before),next);
  if(changed.isEmpty())throw new WorkflowViolation("facility_profile_unchanged");
  return changed;
 }
 /** The values to compare with: before the first save nothing is in force, so the defaults are not taken for the hospital's own values. */
 static Values inForce(Profile p){
  return p.configured()?p.values():new Values(null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,true);
 }
 /** A change ready to become a version. proposal and approvedBy are set when it waited for another person, null when it was saved at once. */
 record Accepted(long version,Values values,List<String> changed,String reason,UUID commandId,String digest,UUID changedBy,UUID proposal,UUID approvedBy){}
 /** Writes the next version inside the caller's transaction. The audit row is written by a trigger; the database checks the second person (V1421). */
 void insert(OperationWorkflow.Actor actor,Accepted a){
   Values next=a.values();
   jdbc.update(c->{
    var s=c.prepareStatement("INSERT INTO medicuria_operations.facility_profile_versions(cell_id,facility_id,version,hospital_name,default_currency,"+
     "default_language,date_format,time_format,address,phone,email,logo_media_type,logo_base64,city,seal_media_type,seal_base64,tax_number,authorisation_number,opening_hours,confidentiality_line,seal_watermark,"+
     "change_reason,command_id,request_digest,changed_by,proposal_id,approved_by,changed_fields) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    Object[] v={actor.cell(),actor.facility(),a.version(),next.hospitalName(),next.defaultCurrency(),next.defaultLanguage(),next.dateFormat(),
     next.timeFormat(),next.address(),next.phone(),next.email(),next.logoMediaType(),next.logoBase64(),
     next.city(),next.sealMediaType(),next.sealBase64(),next.taxNumber(),next.authorisationNumber(),
     next.openingHours(),next.confidentialityLine(),next.sealWatermark(),a.reason(),a.commandId(),a.digest(),a.changedBy(),a.proposal(),a.approvedBy()};
    for(int i=0;i<v.length;i++)s.setObject(i+1,v[i]);
    s.setArray(v.length+1,c.createArrayOf("text",a.changed().toArray()));
    return s;
   });
 }

 Profile load(OperationWorkflow.Actor actor){
  var rows=jdbc.query("SELECT * FROM medicuria_operations.facility_profile_versions WHERE cell_id=? AND facility_id=? ORDER BY version DESC LIMIT 1",
   (rs,i)->row(rs),actor.cell(),actor.facility());
  return rows.isEmpty()?new Profile(false,0,DEFAULTS,null,null):rows.getFirst();
 }
 private static Profile row(ResultSet rs)throws SQLException{
  return new Profile(true,rs.getLong("version"),new Values(rs.getString("hospital_name"),rs.getString("default_currency"),rs.getString("default_language"),
   rs.getString("date_format"),rs.getString("time_format"),rs.getString("address"),rs.getString("phone"),rs.getString("email"),
   rs.getString("logo_media_type"),rs.getString("logo_base64"),rs.getString("city"),rs.getString("seal_media_type"),rs.getString("seal_base64"),rs.getString("tax_number"),rs.getString("authorisation_number"),
   rs.getString("opening_hours"),rs.getString("confidentiality_line"),rs.getBoolean("seal_watermark")),
   rs.getString("changed_by"),rs.getTimestamp("changed_at").toInstant().toString());
 }
 static List<String> changedFields(Values was,Values now){
  List<String> out=new ArrayList<>();
  Object[][] pairs={{"hospitalName",was.hospitalName(),now.hospitalName()},{"defaultCurrency",was.defaultCurrency(),now.defaultCurrency()},
   {"defaultLanguage",was.defaultLanguage(),now.defaultLanguage()},{"dateFormat",was.dateFormat(),now.dateFormat()},{"timeFormat",was.timeFormat(),now.timeFormat()},
   {"address",was.address(),now.address()},{"phone",was.phone(),now.phone()},{"email",was.email(),now.email()},
   {"logo",was.logoMediaType()+"|"+was.logoBase64(),now.logoMediaType()+"|"+now.logoBase64()},{"city",was.city(),now.city()},
   {"seal",was.sealMediaType()+"|"+was.sealBase64(),now.sealMediaType()+"|"+now.sealBase64()},{"taxNumber",was.taxNumber(),now.taxNumber()},{"authorisationNumber",was.authorisationNumber(),now.authorisationNumber()},
   {"openingHours",was.openingHours(),now.openingHours()},{"confidentialityLine",was.confidentialityLine(),now.confidentialityLine()},{"sealWatermark",was.sealWatermark(),now.sealWatermark()}};
  for(Object[] p:pairs)if(!Objects.equals(p[1],p[2]))out.add((String)p[0]);
  return out;
 }
 private static WorkflowViolation invalid(){return new WorkflowViolation("invalid_facility_profile");}
 static String text(String value,int min,int max,boolean required){
  if(value==null||value.isBlank()){if(required)throw invalid();return null;}
  String clean=value.strip();
  if(clean.length()<min||clean.length()>max||clean.chars().anyMatch(ch->ch<32&&ch!='\n'))throw invalid();
  return clean;
 }
 private static String matching(String value,int max,String pattern){
  String clean=text(value,1,max,false);
  if(clean!=null&&!clean.matches(pattern))throw invalid();
  return clean;
 }
 static Values validate(Values v){
  if(v==null)throw invalid();
  String currency=text(v.defaultCurrency(),3,3,true);
  // ISO 4217 only; X** codes without minor units (metals, test) are not money
  try{if(Currency.getInstance(currency).getDefaultFractionDigits()<0)throw invalid();}catch(IllegalArgumentException e){throw invalid();}
  if(!Set.of("en","fr").contains(String.valueOf(v.defaultLanguage()))||!DATES.contains(String.valueOf(v.dateFormat()))||
     !Set.of("24H","12H").contains(String.valueOf(v.timeFormat())))throw invalid();
  String media=text(v.logoMediaType(),1,10,false),logo=text(v.logoBase64(),1,MAX_LOGO_BASE64,false);
  if((media==null)!=(logo==null))throw invalid();
  if(logo!=null){
   byte[] b;
   try{b=Base64.getDecoder().decode(logo);}catch(IllegalArgumentException e){throw invalid();}
   boolean png=b.length>8&&(b[0]&255)==0x89&&b[1]=='P'&&b[2]=='N'&&b[3]=='G',jpeg=b.length>3&&(b[0]&255)==0xFF&&(b[1]&255)==0xD8&&(b[2]&255)==0xFF;
   if(!("image/png".equals(media)&&png)&&!("image/jpeg".equals(media)&&jpeg))throw invalid();
  }
  String sealMedia=text(v.sealMediaType(),1,10,false),seal=text(v.sealBase64(),1,MAX_SEAL_BASE64,false);
  if((sealMedia==null)!=(seal==null))throw invalid();
  if(seal!=null){
   byte[] b;
   try{b=Base64.getDecoder().decode(seal);}catch(IllegalArgumentException e){throw invalid();}
   // PNG signature, then the IHDR colour type: 3 (palette), 4 or 6 (alpha) can be transparent; 0 and 2 are opaque and are refused
   boolean png=b.length>33&&(b[0]&255)==0x89&&b[1]=='P'&&b[2]=='N'&&b[3]=='G'&&(b[25]==3||b[25]==4||b[25]==6);
   if(!"image/png".equals(sealMedia)||!png)throw invalid();
  }
  return new Values(text(v.hospitalName(),2,160,true),currency,v.defaultLanguage(),v.dateFormat(),v.timeFormat(),text(v.address(),3,400,false),
   matching(v.phone(),40,"[+0-9][0-9 ().-]{4,39}"),matching(v.email(),160,"[^@\\s]+@[^@\\s]+[.][^@\\s]+"),media,logo,
   text(v.city(),2,60,false),sealMedia,seal,text(v.taxNumber(),1,120,false),text(v.authorisationNumber(),1,120,false),
   text(v.openingHours(),1,120,false),text(v.confidentialityLine(),1,240,false),!Boolean.FALSE.equals(v.sealWatermark()));
 }
}
