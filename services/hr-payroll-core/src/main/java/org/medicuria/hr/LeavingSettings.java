package org.medicuria.hr;

import java.util.*;

/**
 * The hospital's settings for a person who leaves (registers/facility-settings.d/hr-staff-leaving.json). A value nobody has saved is the shipped
 * default. The database reads leaving_second_person_required itself when a leaving is recorded (V1539).
 */
final class LeavingSettings {
 private LeavingSettings(){}
 /** Every step the case shows, in the order of the page. */
 static final List<String> STEPS=List.of("TASKS","ROSTER","HEAD_ROLE","CLINICAL_WORK","FINAL_PAY","EQUIPMENT","DOCUMENTS");
 private static final String STEP="(?:"+String.join("|",STEPS)+")";
 static final SettingSpec SECOND_PERSON=SettingSpec.number("leaving_second_person_required","A second person must approve that somebody leaves (1 = yes, 0 = no)",
  "Une seconde personne doit approuver un départ (1 = oui, 0 = non)",1,0,1);
 static final SettingSpec END_HOUR=SettingSpec.number("leaving_access_end_hour","Hour the sign-in closes on the last working day (24 = end of the day, hospital time)",
  "Heure de fermeture de l’accès le dernier jour (24 = fin de la journée, heure de l’hôpital)",24,1,24);
 static final SettingSpec REQUIRED_STEPS=SettingSpec.text("leaving_required_steps","Steps that must be confirmed before a leaving can be completed (codes separated by commas: "+String.join(", ",STEPS)+")",
  "Étapes à confirmer avant de clore un départ (codes séparés par des virgules : "+String.join(", ",STEPS)+")",String.join(",",STEPS),5,120,STEP+"(?:,"+STEP+")*");
 static final List<SettingSpec> SPECS=List.of(SECOND_PERSON,END_HOUR,REQUIRED_STEPS);

 /** The value in force. Call inside the scoped transaction that uses it. */
 private static Object value(Db db,SettingSpec s){
  List<Map<String,Object>> r=db.rows("SELECT value::text AS value FROM medicuria_hr.facility_settings WHERE setting_key=?",s.key());
  return r.isEmpty()?s.fallback():s.check(db.decode((String)r.getFirst().get("value")));
 }
 static boolean secondPerson(Db db){return ((Number)value(db,SECOND_PERSON)).longValue()!=0;}
 static int endHour(Db db){return ((Number)value(db,END_HOUR)).intValue();}
 static List<String> requiredSteps(Db db){return List.copyOf(new LinkedHashSet<>(Arrays.asList(((String)value(db,REQUIRED_STEPS)).split(","))));}
}
