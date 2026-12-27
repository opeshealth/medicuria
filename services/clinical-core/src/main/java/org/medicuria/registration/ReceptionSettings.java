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
 * unsaved-changes warning and the date/number display locales V1151; the {@link ScreenOption} choices V1156, V1215, V1380 and V1387), so the table is its own audit trail.
 * <p>{@code screen} holds the V1156 choices by their field name ({@link ScreenOption#field}); null or a missing name means "left out", and
 * {@link #withDefaults} then takes the value in force.
 * <p>The three lists hold one entry per line, {@code code|English label|French label}; the code is what is stored on a check-in point.
 * Defaults are the registered ones in {@code registers/facility-settings.d/reception.json}: keep both in step.
 */
public record ReceptionSettings(long version,String pointBlocks,String pointFloors,String pointDepartments,String defaultRegistrationLanguage,String stockRequestsScreen,String frenchWording,
  String unsavedChangesWarning,String displayLocaleFr,String displayLocaleEn,Map<String,String> screen){
 /**
  * The V1156 settings: what a reception page shows beyond (or exactly as) the reception drawing. Each has its request field, registered key,
  * column, default and rule, and the database repeats the rule. Defaults follow the drawing; EMERGENCY_MARK is SHOWN because the red mark is a
  * patient-safety cue the drawing leaves out.
  */
 enum ScreenOption {
  /** "No answer" between Call again and Gone in on a called row (Arrivals, Today's queue). */
  NO_ANSWER("noAnswerButton","m01.reception.noAnswerButton","no_answer_button","HIDDEN","SHOWN|HIDDEN"),
  /** The Visit type line of the arrival panel. */
  PANEL_VISIT_TYPE("panelVisitType","m01.reception.panelVisitType","panel_visit_type","HIDDEN","SHOWN|HIDDEN"),
  /** The red Emergency pill and row edge in Arrivals and Today's queue. */
  EMERGENCY_MARK("emergencyMark","m01.reception.emergencyMark","emergency_mark","SHOWN","SHOWN|HIDDEN"),
  /** The Pregnancy question row on Review of a check-in point. */
  REVIEW_QUESTION("reviewQuestionRow","m01.reception.reviewQuestionRow","review_question_row","HIDDEN","SHOWN|HIDDEN"),
  /** The check-in point list above the patient phone. */
  PHONE_POINT("phonePointPicker","m01.reception.phonePointPicker","phone_point_picker","HIDDEN","SHOWN|HIDDEN"),
  /** Team and roster: DRAWN is today's list only; EXTENDED adds the date field and the vacant shifts. */
  TEAM_VIEW("teamView","m01.reception.teamView","team_view","DRAWN","DRAWN|EXTENDED"),
  /** The consent reminders (count and list) on Tasks. */
  CONSENT_REMINDERS("consentRemindersOnTasks","m01.reception.consentRemindersOnTasks","consent_reminders_on_tasks","HIDDEN","SHOWN|HIDDEN"),
  /** Ward and kind (category code of an active nursing task policy) Add a task uses; empty: the form asks. */
  TASK_WARD("defaultTaskWard","m01.reception.defaultTaskWard","default_task_ward","","([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?"),
  TASK_KIND("defaultTaskKind","m01.reception.defaultTaskKind","default_task_kind","","([A-Za-z0-9][A-Za-z0-9._-]{0,63})?"),
  /** The message role (M37 role route key) behind "Records office"; empty: not offered. */
  RECORDS_ROLE("recordsOfficeRole","m01.reception.recordsOfficeRole","records_office_role","RECORDS_OFFICE","([A-Z][A-Z0-9_]{2,63})?"),
  /** What a patient does before an appointment, printed on the slip, French and English. */
  PREPARATION_FR("appointmentPreparationFr","m01.reception.appointmentPreparationFr","appointment_preparation_fr",
   "Venez 15 minutes avant avec une pièce d’identité et votre carte d’assurance.","\\P{Cntrl}{1,300}"),
  PREPARATION_EN("appointmentPreparationEn","m01.reception.appointmentPreparationEn","appointment_preparation_en",
   "Come 15 minutes early with an identity document and your insurance card.","\\P{Cntrl}{1,300}"),
  /** Steps of the day on My workday, one per line: HH:MM|English|French (see {@link #checkedPlan}). */
  DAY_PLAN("dayPlan","m01.reception.dayPlan","day_plan",
   "07:00|Open the desk and check-in points|Ouvrir le guichet et les points d’enregistrement\n07:05|Read the night handover|Lire la transmission de nuit\n"
   +"08:00|Arrivals and registration|Arrivées et enregistrement\n12:30|Break|Pause\n14:45|Hand over to the afternoon shift|Transmettre à l’équipe de l’après-midi",null),
  /** The gate QR scan (and the attendance rows) on My workday. */
  GATE_SCAN("workdayGateScan","m01.reception.workdayGateScan","workday_gate_scan","OFF","ON|OFF"),
  /** Where this hospital's server runs: ON_PREMISES lets the top bar say "Online (Local)"; HOSTED says "Online". */
  INSTALLATION("installationType","m01.facility.installationType","installation_type","ON_PREMISES","ON_PREMISES|HOSTED"),
  /** V1215: must the identity document type be chosen at registration? "No document presented" is always a valid choice. Emergency, mass casualty,
   *  unknown patient, newborn and import registrations are never refused for it. */
  IDENTITY_DOCUMENT("identityDocumentType","m01.reception.identityDocumentType","identity_document_type","REQUIRED","REQUIRED|OPTIONAL"),
  /** V1380: what stands in front of the dash of a new patient number (SPH-0000123), and how many digits follow. The database reads both when it issues a
   *  number; numbers already given never change and the count goes on. */
  PATIENT_NUMBER_PREFIX("patientNumberPrefix","m01.registration.patientNumberPrefix","patient_number_prefix","SPH","[A-Z0-9]{1,6}"),
  PATIENT_NUMBER_DIGITS("patientNumberDigits","m01.registration.patientNumberDigits","patient_number_digits","7","[5-9]|10"),
  /** V1387: patient searches one person may make in a minute (30 to 600). It protects the register against reading it in bulk, so it cannot be off. */
  PATIENT_SEARCHES("patientSearchesPerMinute","m01.registration.patientSearchesPerMinute","patient_searches_per_minute","120","[3-9][0-9]|[1-5][0-9]{2}|600");
  private final String field,key,column,standard;private final java.util.regex.Pattern allowed;
  ScreenOption(String field,String key,String column,String standard,String allowed){
   this.field=field;this.key=key;this.column=column;this.standard=standard;this.allowed=allowed==null?null:java.util.regex.Pattern.compile(allowed);
  }
  /** Name of the value in the change request. */
  String field(){return field;}
  /** Registered setting key. */
  String key(){return key;}
  /** The value normalised, or {@code invalid_settings}. */
  String checked(String v){
   if(v==null)throw no("invalid_settings");
   if(this==DAY_PLAN)return checkedPlan(v);
   String s=v.strip();
   if(!allowed.matcher(s).matches())throw no("invalid_settings");
   return s;
  }
  static Map<String,String> defaults(){Map<String,String> m=new LinkedHashMap<>();for(ScreenOption o:values())m.put(o.field,o.standard);return Collections.unmodifiableMap(m);}
 }
 private static final java.util.regex.Pattern CLOCK_TIME=java.util.regex.Pattern.compile("([01][0-9]|2[0-3]):[0-5][0-9]");
 /** The day plan: a checked list whose codes are times of day (HH:MM), put in time order. */
 static String checkedPlan(String v){
  List<String> lines=checkedList(v).lines().sorted().toList();
  for(String l:lines)if(!CLOCK_TIME.matcher(l.substring(0,l.indexOf('|'))).matches())throw no("invalid_settings");
  return String.join("\n",lines);
 }
 /** Is the identity document type compulsory at registration (V1215)? */
 boolean identityDocumentRequired(){return "REQUIRED".equals(screen.get(ScreenOption.IDENTITY_DOCUMENT.field()));}
 /** Patient searches one person may make in a minute (V1387). */
 int patientSearchesPerMinute(){return Integer.parseInt(screen.get(ScreenOption.PATIENT_SEARCHES.field()));}
 /** The steps of the day plan as [{code,en,fr}]; the code is the time of the step. */
 List<Map<String,Object>> dayPlan(){return entries(screen.get(ScreenOption.DAY_PLAN.field()));}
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
  "A|A|A\nB|B|B\nC|C|C\nD|D|D",
  "Ground floor|Ground floor|Rez-de-chaussée\n1st floor|1st floor|1er étage\n2nd floor|2nd floor|2e étage\n3rd floor|3rd floor|3e étage",
  "Outpatients|Outpatients|Consultations externes\nMaternal and child health|Maternal and child health|Santé maternelle et infantile\nSurgery|Surgery|Chirurgie\n"
  +"Emergency|Emergency|Urgences\nLaboratory|Laboratory|Laboratoire\nPharmacy|Pharmacy|Pharmacie",
  "fr","STOCK_REQUESTS","CORRECTED","OFF","fr-CM","en-CM",ScreenOption.defaults());
 /** The original five-field shape (V1148): the two V1150 settings take their registered defaults. Kept for existing callers and tests. */
 public ReceptionSettings(long version,String pointBlocks,String pointFloors,String pointDepartments,String defaultRegistrationLanguage){
  this(version,pointBlocks,pointFloors,pointDepartments,defaultRegistrationLanguage,"STOCK_REQUESTS","CORRECTED");
 }
 /** The V1150 seven-field shape: the V1151 settings left null, so {@link #withDefaults} keeps the values in force. */
 public ReceptionSettings(long version,String pointBlocks,String pointFloors,String pointDepartments,String defaultRegistrationLanguage,String stockRequestsScreen,String frenchWording){
  this(version,pointBlocks,pointFloors,pointDepartments,defaultRegistrationLanguage,stockRequestsScreen,frenchWording,null,null,null);
 }
 /** The V1151 ten-field shape: the V1156 choices left out, so {@link #withDefaults} keeps the values in force. */
 public ReceptionSettings(long version,String pointBlocks,String pointFloors,String pointDepartments,String defaultRegistrationLanguage,String stockRequestsScreen,String frenchWording,
   String unsavedChangesWarning,String displayLocaleFr,String displayLocaleEn){
  this(version,pointBlocks,pointFloors,pointDepartments,defaultRegistrationLanguage,stockRequestsScreen,frenchWording,unsavedChangesWarning,displayLocaleFr,displayLocaleEn,null);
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
  Map<String,String> options=new LinkedHashMap<>();
  for(ScreenOption o:ScreenOption.values())options.put(o.field(),o.checked(screen==null?null:screen.get(o.field())));
  return new ReceptionSettings(version,checkedList(pointBlocks),checkedList(pointFloors),checkedList(pointDepartments),defaultRegistrationLanguage,stockRequestsScreen,frenchWording,
   unsavedChangesWarning,displayLocaleFr,displayLocaleEn,Collections.unmodifiableMap(options));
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
  Map<String,String> options=new LinkedHashMap<>();
  for(ScreenOption o:ScreenOption.values())options.put(o.field(),r.getString(o.column));
  return new ReceptionSettings(r.getLong(1),r.getString(2),r.getString(3),r.getString(4),r.getString(5),r.getString(6),r.getString(7),r.getString(8),r.getString(9),r.getString(10),
   Collections.unmodifiableMap(options));
 }
 /** The ten columns of V1148 to V1151, then the V1156 columns in the order of {@link ScreenOption}. */
 private static final String COLUMNS="version,point_blocks,point_floors,point_departments,default_registration_language,stock_requests_screen,french_wording,unsaved_changes_warning,display_locale_fr,display_locale_en,"
  +String.join(",",Arrays.stream(ScreenOption.values()).map(o->o.column).toList());
 /** The settings in force. Row level security limits them to the facility of this connection. */
 static ReceptionSettings current(Connection c) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("SELECT "+COLUMNS+" FROM patient_reception_settings ORDER BY version DESC LIMIT 1")){
   s.setQueryTimeout(5);try(ResultSet r=s.executeQuery()){return r.next()?row(r):DEFAULT;}
  }
 }
 /** {version, changedAt, settings:[{key,value}]}; list values (and the day plan, whose code is the time) are [{code,en,fr}], every other value is a plain string. */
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
  for(ScreenOption o:ScreenOption.values())settings.add(setting(o.key(),o==ScreenOption.DAY_PLAN?dayPlan():screen.get(o.field())));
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
   try(PreparedStatement s=c.prepareStatement("SELECT "+COLUMNS+",changed_by,reason_code FROM patient_reception_settings WHERE command_id=?")){
    s.setQueryTimeout(5);s.setObject(1,command);
    try(ResultSet r=s.executeQuery()){if(r.next()){
     // Compared with the version this command stored: a retry after somebody else's change is still a replay.
     ReceptionSettings o=row(r);
     if(o.version()!=wanted.version()+1||!o.equals(wanted.withDefaults(o).checked().at(o.version()))||!a.actorId().equals(r.getObject("changed_by",UUID.class))||!reasonCode.equals(r.getString("reason_code")))throw no("command_id_reused");
     return new Outcome(true,o.version());
    }}
   }
   ReceptionSettings inForce=current(c);
   if(inForce.version()!=wanted.version())throw no("stale_revision");
   // A value left out of the request keeps the one in force, so one value can be changed alone.
   ReceptionSettings n=wanted.withDefaults(inForce).checked();
   long version=n.version()+1;
   List<Object> values=new ArrayList<>(List.of(a.tenantId(),a.facilityId(),version,n.pointBlocks(),n.pointFloors(),n.pointDepartments(),n.defaultRegistrationLanguage(),
    n.stockRequestsScreen(),n.frenchWording(),n.unsavedChangesWarning(),n.displayLocaleFr(),n.displayLocaleEn()));
   for(ScreenOption o:ScreenOption.values())values.add(n.screen().get(o.field()));
   values.addAll(List.of(command,reasonCode,a.actorId(),now));
   exec(c,"INSERT INTO patient_reception_settings(tenant_id,facility_id,"+COLUMNS+",command_id,reason_code,changed_by,changed_at) VALUES("+String.join(",",Collections.nCopies(values.size(),"?"))+")",
    values.toArray());
   exec(c,"INSERT INTO clinical_outbox(tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES(?,?,?,'reception_settings',?,?,'facility.reception_settings.changed',1,?,jsonb_build_object('version',?::bigint))",
    a.tenantId(),a.facilityId(),UUID.randomUUID(),a.facilityId(),version,command,version);
   return new Outcome(false,version);
  });
 }
 /** These settings with every missing (null) value taken from {@code base}. */
 ReceptionSettings withDefaults(ReceptionSettings base){
  Map<String,String> options=new LinkedHashMap<>(base.screen());
  if(screen!=null)options.putAll(screen);
  return new ReceptionSettings(version,pointBlocks!=null?pointBlocks:base.pointBlocks(),pointFloors!=null?pointFloors:base.pointFloors(),pointDepartments!=null?pointDepartments:base.pointDepartments(),
   defaultRegistrationLanguage!=null?defaultRegistrationLanguage:base.defaultRegistrationLanguage(),
   stockRequestsScreen!=null?stockRequestsScreen:base.stockRequestsScreen(),frenchWording!=null?frenchWording:base.frenchWording(),
   unsavedChangesWarning!=null?unsavedChangesWarning:base.unsavedChangesWarning(),displayLocaleFr!=null?displayLocaleFr:base.displayLocaleFr(),displayLocaleEn!=null?displayLocaleEn:base.displayLocaleEn(),options);
 }
 private ReceptionSettings at(long v){return new ReceptionSettings(v,pointBlocks,pointFloors,pointDepartments,defaultRegistrationLanguage,stockRequestsScreen,frenchWording,unsavedChangesWarning,displayLocaleFr,displayLocaleEn,screen);}
}
