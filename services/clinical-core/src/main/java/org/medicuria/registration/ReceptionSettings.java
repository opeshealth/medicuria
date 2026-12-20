package org.medicuria.registration;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.registration.PatientIdentityJdbc.*;
import org.medicuria.security.TrustedAccessContext;
import static org.medicuria.registration.PatientIdentityJdbc.*;

/**
 * Facility settings for the reception desk (M01-S01), modelled on {@link IdentityProofSettings}. Every change is a new version with its
 * author, time and reason (table {@code patient_reception_settings}, V1148; menu and wording choices V1150;
 * unsaved-changes warning and the date/number display locales V1151), so the table is its own audit trail.
 * <p>The three lists hold one entry per line, {@code code|English label|French label}; the code is what is stored on a check-in point.
 * Defaults are the registered ones in {@code registers/facility-settings.d/reception.json}: keep both in step.
 */
public record ReceptionSettings(long version,String pointBlocks,String pointFloors,String pointDepartments,String defaultRegistrationLanguage,String stockRequestsScreen,String frenchWording,
  String unsavedChangesWarning,String displayLocaleFr,String displayLocaleEn){
 /** Same administrator capability as the identity proof settings: one "change patient desk settings" permission. */
 public static final String CHANGE=IdentityProofSettings.CHANGE;
 /** The registered setting keys, in the order the GET answer lists them. */
 public static final String BLOCKS="m01.reception.pointBlocks",FLOORS="m01.reception.pointFloors",DEPARTMENTS="m01.reception.pointDepartments",LANGUAGE="m01.reception.defaultRegistrationLanguage",
  STOCK_SCREEN="m01.reception.stockRequestsScreen",FRENCH_WORDING="m01.reception.frenchWording",
  UNSAVED_WARNING="m01.reception.unsavedChangesWarning",LOCALE_FR="m01.facility.displayLocaleFr",LOCALE_EN="m01.facility.displayLocaleEn";
 /** Languages the registration form can open in (the registered options of the choice setting). */
 static final Set<String> LANGUAGES=Set.of("fr","en");
 /** Stock requests item of the reception menu (V1150): the real M22 stock request page, or not shown at all. */
 static final Set<String> STOCK_SCREENS=Set.of("STOCK_REQUESTS","HIDDEN");
 /** French labels of the reception screens (V1150): the corrected French, or the reception drawing's literal words where they differ. */
 static final Set<String> FRENCH_WORDINGS=Set.of("CORRECTED","DRAWING");
 /** V1151: warn before leaving a reception form with unsaved changes (ON) or not (OFF, default: the owner has not asked for it yet). */
 static final Set<String> ON_OFF=Set.of("ON","OFF");
 /** V1151: BCP 47 tag (language-REGION) used to format dates and numbers on screens shown in French / English, e.g. fr-CM, en-CM. */
 static final java.util.regex.Pattern LOCALE_FR_TAG=java.util.regex.Pattern.compile("fr-[A-Z]{2}"),LOCALE_EN_TAG=java.util.regex.Pattern.compile("en-[A-Z]{2}");
 /** Version 0: nothing stored yet for this facility, the registered defaults apply. */
 public static final ReceptionSettings DEFAULT=new ReceptionSettings(0,
  "A|Block A|Bloc A\nB|Block B|Bloc B\nC|Block C|Bloc C\nD|Block D|Bloc D",
  "Ground floor|Ground floor|Rez-de-chaussée\n1st floor|1st floor|1er étage\n2nd floor|2nd floor|2e étage\n3rd floor|3rd floor|3e étage",
  "Outpatients|Outpatients|Consultations externes\nMaternal and child health|Maternal and child health|Santé maternelle et infantile\nSurgery|Surgery|Chirurgie\n"
  +"Emergency|Emergency|Urgences\nLaboratory|Laboratory|Laboratoire\nPharmacy|Pharmacy|Pharmacie",
  "fr","STOCK_REQUESTS","CORRECTED","OFF","fr-CM","en-CM");
 /** The original five-field shape (V1148): the two V1150 settings take their registered defaults. Kept for existing callers and tests. */
 public ReceptionSettings(long version,String pointBlocks,String pointFloors,String pointDepartments,String defaultRegistrationLanguage){
  this(version,pointBlocks,pointFloors,pointDepartments,defaultRegistrationLanguage,"STOCK_REQUESTS","CORRECTED");
 }
 /** The V1150 seven-field shape: the V1151 settings left null, so {@link #withDefaults} keeps the values in force. */
 public ReceptionSettings(long version,String pointBlocks,String pointFloors,String pointDepartments,String defaultRegistrationLanguage,String stockRequestsScreen,String frenchWording){
  this(version,pointBlocks,pointFloors,pointDepartments,defaultRegistrationLanguage,stockRequestsScreen,frenchWording,null,null,null);
 }

 private static Refused no(String c){return new Refused(c);}

 /**
  * Checks one list and returns it normalised (lines stripped, blank lines dropped). Each line must be code|English|French with a non-blank
  * code of at most 60 characters, labels of at most 80, no control characters, no duplicate code, between 1 and 50 lines and 4000 characters.
  */
 static String checkedList(String v){
  if(v==null)throw no("invalid_settings");
  List<String> lines=v.lines().map(String::strip).filter(l->!l.isEmpty()).toList();
  Set<String> seen=new HashSet<>();
  for(String l:lines){
   String[] p=l.split("\\|",-1);
   if(p.length!=3)throw no("invalid_settings");
   String code=p[0].strip(),en=p[1].strip(),fr=p[2].strip();
   if(code.isEmpty()||en.isEmpty()||fr.isEmpty()||code.length()>60||en.length()>80||fr.length()>80||l.chars().anyMatch(Character::isISOControl)||!seen.add(code))throw no("invalid_settings");
  }
  String out=String.join("\n",lines.stream().map(l->{String[] p=l.split("\\|",-1);return p[0].strip()+"|"+p[1].strip()+"|"+p[2].strip();}).toList());
  if(lines.isEmpty()||lines.size()>50||out.length()>4000)throw no("invalid_settings");
  return out;
 }
 /** The same settings, validated and normalised, or {@code invalid_settings}. */
 ReceptionSettings checked(){
  if(defaultRegistrationLanguage==null||!LANGUAGES.contains(defaultRegistrationLanguage))throw no("invalid_settings");
  if(stockRequestsScreen==null||!STOCK_SCREENS.contains(stockRequestsScreen)||frenchWording==null||!FRENCH_WORDINGS.contains(frenchWording))throw no("invalid_settings");
  if(unsavedChangesWarning==null||!ON_OFF.contains(unsavedChangesWarning))throw no("invalid_settings");
  if(displayLocaleFr==null||!LOCALE_FR_TAG.matcher(displayLocaleFr).matches()||displayLocaleEn==null||!LOCALE_EN_TAG.matcher(displayLocaleEn).matches())throw no("invalid_settings");
  return new ReceptionSettings(version,checkedList(pointBlocks),checkedList(pointFloors),checkedList(pointDepartments),defaultRegistrationLanguage,stockRequestsScreen,frenchWording,
   unsavedChangesWarning,displayLocaleFr,displayLocaleEn);
 }
 /** A stored list as [{code,en,fr}], the shape the reception screen reads. */
 static List<Map<String,Object>> entries(String v){
  List<Map<String,Object>> out=new ArrayList<>();
  for(String l:v.lines().toList()){
   String[] p=l.split("\\|",-1);if(p.length!=3)continue;
   Map<String,Object> e=new LinkedHashMap<>();e.put("code",p[0]);e.put("en",p[1]);e.put("fr",p[2]);out.add(e);
  }
  return out;
 }
 private static ReceptionSettings row(ResultSet r) throws SQLException {
  return new ReceptionSettings(r.getLong(1),r.getString(2),r.getString(3),r.getString(4),r.getString(5),r.getString(6),r.getString(7),r.getString(8),r.getString(9),r.getString(10));
 }
 private static final String COLUMNS="version,point_blocks,point_floors,point_departments,default_registration_language,stock_requests_screen,french_wording,unsaved_changes_warning,display_locale_fr,display_locale_en";
 /** The settings in force. Row level security limits them to the facility of this connection. */
 static ReceptionSettings current(Connection c) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT "+COLUMNS+" FROM patient_reception_settings ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);try(ResultSet r=s.executeQuery()){return r.next()?row(r):DEFAULT;}
  }
 }
 /** {version, changedAt, settings:[{key,value}]}; list values are [{code,en,fr}], the language is a plain string. */
 private Map<String,Object> view(Connection c) throws SQLException {
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("version",version);m.put("changedAt",null);
  try(PreparedStatement s=c.prepareStatement("SELECT changed_at FROM patient_reception_settings WHERE version=?")){
   s.setQueryTimeout(5);s.setLong(1,version);try(ResultSet r=s.executeQuery()){if(r.next())m.put("changedAt",instant(r,1));}
  }
  List<Map<String,Object>> settings=new ArrayList<>();
  settings.add(setting(BLOCKS,entries(pointBlocks)));settings.add(setting(FLOORS,entries(pointFloors)));
  settings.add(setting(DEPARTMENTS,entries(pointDepartments)));settings.add(setting(LANGUAGE,defaultRegistrationLanguage));
  settings.add(setting(STOCK_SCREEN,stockRequestsScreen));settings.add(setting(FRENCH_WORDING,frenchWording));
  settings.add(setting(UNSAVED_WARNING,unsavedChangesWarning));settings.add(setting(LOCALE_FR,displayLocaleFr));settings.add(setting(LOCALE_EN,displayLocaleEn));
  m.put("settings",settings);
  return m;
 }
 private static Map<String,Object> setting(String key,Object value){Map<String,Object> e=new LinkedHashMap<>();e.put("key",key);e.put("value",value);return e;}

 /** Any signed-in staff member of the facility reads them: they are the reception pick lists, not patient data. */
 public static Map<String,Object> read(RegistrationJdbc.Connections connections,TrustedAccessContext a){
  return new PatientIdentityJdbc(connections).tx(c->current(c).view(c));
 }
 /**
  * Stores a new version. {@code wanted.version()} is the version the administrator saw (0 means the defaults); a different current version
  * is {@code stale_revision}. The same commandId with the same content answers as a replay; with other content it is {@code command_id_reused}.
  * The settings row (the audit record) and the outbox event are written in one transaction.
  */
 public static Outcome change(RegistrationJdbc.Connections connections,TrustedAccessContext a,UUID command,ReceptionSettings wanted,String reasonCode,Instant now){
  need(a,CHANGE);reason(reasonCode);
  wanted.withDefaults(DEFAULT).checked(); // refuse bad values before opening a transaction
  return new PatientIdentityJdbc(connections).tx(c->{
   // One writer per facility at a time, so two administrators cannot both write version n+1.
   try(PreparedStatement s=c.prepareStatement("SELECT pg_advisory_xact_lock(hashtextextended(?,0))")){
    s.setQueryTimeout(5);s.setString(1,"m01-reception-settings|"+a.tenantId()+"|"+a.facilityId());s.executeQuery().close();
   }
   // A V1150 setting left out of the request keeps the value in force, so an older admin screen never resets it.
   ReceptionSettings n=wanted.withDefaults(current(c)).checked();
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLUMNS+",changed_by,reason_code FROM patient_reception_settings WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     ReceptionSettings o=row(r);
     if(o.version()!=n.version()+1||!o.equals(n.at(o.version()))||!a.actorId().equals(r.getObject(11,UUID.class))||!reasonCode.equals(r.getString(12)))throw no("command_id_reused");
     return new Outcome(true,o.version());
    }}
   }
   if(current(c).version()!=n.version())throw no("stale_revision");
   long version=n.version()+1;
   exec(c,"INSERT INTO patient_reception_settings(tenant_id,facility_id,"+COLUMNS+",command_id,reason_code,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),version,n.pointBlocks(),n.pointFloors(),n.pointDepartments(),n.defaultRegistrationLanguage(),n.stockRequestsScreen(),n.frenchWording(),
    n.unsavedChangesWarning(),n.displayLocaleFr(),n.displayLocaleEn(),command,reasonCode,a.actorId(),now);
   exec(c,"INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES(?,?,?,'reception_settings',?,?,'facility.reception_settings.changed',1,?,jsonb_build_object('version',?::bigint))",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),a.facilityId(),version,command,version);
   return new Outcome(false,version);
  });
 }
 /** These settings with any missing (null) V1150 or V1151 choice taken from {@code base}. */
 ReceptionSettings withDefaults(ReceptionSettings base){
  return new ReceptionSettings(version,pointBlocks,pointFloors,pointDepartments,defaultRegistrationLanguage,
   stockRequestsScreen!=null?stockRequestsScreen:base.stockRequestsScreen(),frenchWording!=null?frenchWording:base.frenchWording(),
   unsavedChangesWarning!=null?unsavedChangesWarning:base.unsavedChangesWarning(),displayLocaleFr!=null?displayLocaleFr:base.displayLocaleFr(),displayLocaleEn!=null?displayLocaleEn:base.displayLocaleEn());
 }
 private ReceptionSettings at(long v){return new ReceptionSettings(v,pointBlocks,pointFloors,pointDepartments,defaultRegistrationLanguage,stockRequestsScreen,frenchWording,unsavedChangesWarning,displayLocaleFr,displayLocaleEn);}
}
