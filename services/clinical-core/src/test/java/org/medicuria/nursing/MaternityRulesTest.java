package org.medicuria.nursing;

import java.math.BigDecimal;
import java.nio.file.*;
import java.util.*;

/**
 * V524 maternity records without a database: vocabularies (baby sex female or male only), blood pressure, dilation, the partograph
 * alert under the install defaults, the settings bounds, the local baby record number, the route table of the HTTP adapter, and that
 * the install defaults are written once in V524 and shown the same in registers/facility-settings.d/maternity.json.
 * Run: javac -sourcepath src/main/java:src/test/java ...; java org.medicuria.nursing.MaternityRulesTest
 */
public final class MaternityRulesTest {
 static int assertions;
 static void ok(boolean c,String what){assertions++;if(!c)throw new AssertionError(what);}
 static void refused(String code,Runnable r){
  try{r.run();}catch(NursingDb.Refused e){ok(code.equals(e.code()),"expected "+code+" got "+e.code());return;}
  throw new AssertionError("expected refusal "+code);
 }
 static Path find(String rel){
  for(Path p:List.of(Paths.get(rel),Paths.get("../..",rel),Paths.get(rel.replaceFirst("^services/clinical-core/",""))))if(Files.isRegularFile(p))return p;
  throw new AssertionError("not found: "+rel);
 }

 public static void main(String[] args)throws Exception{
  vocabularies();
  measures();
  alerts();
  routes();
  defaultsHaveOneSource();
  System.out.println("MaternityRulesTest: "+assertions+" assertions passed");
 }

 static void vocabularies(){
  ok(MaternityRules.oneOf("f",MaternityRules.SEXES,"invalid_sex").equals("F"),"female");
  ok(MaternityRules.oneOf("M",MaternityRules.SEXES,"invalid_sex").equals("M"),"male");
  for(String bad:List.of("U","OTHER","X",""))refused("invalid_sex",()->MaternityRules.oneOf(bad,MaternityRules.SEXES,"invalid_sex"));
  refused("invalid_sex",()->MaternityRules.oneOf(null,MaternityRules.SEXES,"invalid_sex"));
  ok(MaternityRules.oneOf("Live birth",MaternityRules.OUTCOMES,"x").equals("LIVE_BIRTH"),"drawn outcome label");
  ok(MaternityRules.oneOf("Ruptured, meconium",MaternityRules.MEMBRANES,"x").equals("RUPTURED_MECONIUM"),"drawn membranes label");
  ok(MaternityRules.oneOf("Not tested",MaternityRules.HIV,"x").equals("NOT_TESTED"),"drawn HIV label");
  ok(MaternityRules.oneOf("AB-",MaternityRules.BLOOD_GROUPS,"x").equals("AB-"),"blood group");
  refused("x",()->MaternityRules.oneOf("C+",MaternityRules.BLOOD_GROUPS,"x"));
  MaternityRules.motherSex("female");MaternityRules.motherSex(null);
  refused("patient_not_female",()->MaternityRules.motherSex("male"));
 }
 static void measures(){
  int[] bp=MaternityRules.bloodPressure(" 120 / 80 ");
  ok(bp[0]==120&&bp[1]==80,"blood pressure parsed");
  for(String bad:List.of("80/120","120","abc/def","1200/80","120/80/60"))refused("invalid_blood_pressure",()->MaternityRules.bloodPressure(bad));
  ok(MaternityRules.dilation(new BigDecimal("4.5")).compareTo(new BigDecimal("4.5"))==0,"half centimetre");
  ok(MaternityRules.dilation(10L).intValue()==10,"fully dilated");
  for(Number bad:List.of(new BigDecimal("10.5"),-1L,new BigDecimal("3.25")))refused("invalid_dilation",()->MaternityRules.dilation(bad));
  ok(MaternityRules.note("  ",100)==null,"blank note is no note");
  refused("invalid_note",()->MaternityRules.note("x".repeat(101),100));
  ok(MaternityRules.recordNo(2026,7).equals("MAT-2026-7"),"local record number");
  refused("invalid_request",()->MaternityRules.recordNo(2026,0));
 }
 static void alerts(){
  ok(!MaternityRules.alert(140,4,110,160,5),"normal reading");
  ok(MaternityRules.alert(100,4,110,160,5),"fetal bradycardia");
  ok(MaternityRules.alert(170,4,110,160,5),"fetal tachycardia");
  ok(MaternityRules.alert(140,6,110,160,5),"tachysystole");
  ok(!MaternityRules.alert(110,5,110,160,5),"limits are inclusive");
  MaternityRules.settings(110,160,5);
  refused("invalid_settings",()->MaternityRules.settings(160,110,5));
  refused("invalid_settings",()->MaternityRules.settings(110,160,0));
 }
 static void routes(){
  String u="0f8fad5b-d9cb-469f-a165-70867728950e";
  ok(MaternityHttpHandler.route("/api/v1/clinical/maternity/labours").name().equals("labours"),"labours");
  var r=MaternityHttpHandler.route("/api/v1/clinical/maternity/labours/"+u+"/readings");
  ok(r.name().equals("labours/readings")&&r.id().toString().equals(u),"readings route");
  ok(MaternityHttpHandler.route("/api/v1/clinical/maternity/newborns/"+u+"/tag-check").name().equals("newborns/tag-check"),"tag check");
  ok(MaternityHttpHandler.route("/api/v1/clinical/maternity/labours/not-a-uuid/readings")==null,"bad id");
  ok(MaternityHttpHandler.route("/api/v1/clinical/maternity/births/"+u+"/readings")==null,"unknown pair");
  ok(MaternityHttpHandler.route("/api/v1/clinical/maternity")==null,"bare base");
  ok(!MaternityHttpHandler.allowed("births",false),"births list is read only");
  ok(!MaternityHttpHandler.allowed("labours/birth",true),"birth is a command");
  ok(MaternityHttpHandler.route("/api/v1/clinical/maternity/birth-alert-settings").name().equals("birth-alert-settings"),"birth alert settings route");
  ok(MaternityRules.motherAlert(500,true,500),"500 mL at the default limit alerts");
  ok(!MaternityRules.motherAlert(499,true,500),"below the limit, placenta complete: no alert");
  ok(!MaternityRules.motherAlert(100,false,false,500),"the placenta is judged with the last baby");
  ok(MaternityRules.motherAlert(500,true,false,500),"blood loss is judged after every baby");
  ok(MaternityRules.pressureAlert(140,80,80,140,90)&&MaternityRules.pressureAlert(120,90,80,140,90)&&MaternityRules.pressureAlert(79,50,80,140,90),"pressure outside the limits");
  ok(!MaternityRules.pressureAlert(139,89,80,140,90)&&!MaternityRules.pressureAlert(80,50,80,140,90),"pressure inside the limits");
  refused("invalid_settings",()->MaternityRules.pressureSettings(110,105,90));
  java.time.Instant t=java.time.Instant.parse("2026-12-22T10:00:00Z");
  ok(MaternityRules.happenedAt(null,t,"invalid_time").equals(t)&&MaternityRules.happenedAt(t.minusSeconds(7200),t,"invalid_time").equals(t.minusSeconds(7200)),"written up later");
  refused("invalid_time",()->MaternityRules.happenedAt(t.plusSeconds(60),t,"invalid_time"));
  for(String k:List.of("labours/caesarean-withdrawal","labours/closure","births/correction","pregnancies/checks")){
   String[] x=k.split("/");ok(MaternityHttpHandler.route("/api/v1/clinical/maternity/"+x[0]+"/"+u+"/"+x[1]).name().equals(k)&&MaternityHttpHandler.allowed(k,false),k);}
  ok(MaternityHttpHandler.period("from=2026-12-01&to=2026-12-31").to().toString().equals("2026-12-31")&&MaternityHttpHandler.period("to=2026-12-31").from()==null&&MaternityHttpHandler.period("from=2026-12-01").to()==null,"period");
  for(String bad:List.of("","&to=2026-12-31","from=2026-12-01to=2026-12-31","from=1")){boolean no=false;try{MaternityHttpHandler.period(bad);}catch(IllegalArgumentException e){no=true;}ok(no,"bad period "+bad);}
  String why=String.valueOf(CaesareanTheatreRelay.request(p0(),p0(),p0(),"x".repeat(2000)).get("reason"));ok(why.length()==1000,"theatre reads at most 1000 characters");
  ok(MaternityRules.motherAlert(100,false,500),"incomplete placenta always alerts");
  ok(!MaternityRules.motherAlert(700,true,1000),"limit is the hospital's setting");
  ok(MaternityHttpHandler.route("/api/v1/clinical/maternity/newborns/"+u+"/confirmation").name().equals("newborns/confirmation"),"confirmation route");
  ok(!MaternityHttpHandler.allowed("newborns/confirmation",true),"confirmation is a command");
  ok(MaternityHttpHandler.route("/api/v1/clinical/maternity/newborn-settings")!=null,"newborn settings route");
  ok(MaternityHttpHandler.statusFor("second_person_required")==403&&MaternityHttpHandler.statusFor("tag_not_checked")==409,"confirmation refusals");
  java.util.UUID p1=java.util.UUID.randomUUID(),p2=java.util.UUID.randomUUID();
  ok(MaternityRules.secondPersonOk(p1,p2,false),"another person confirms");
  var first=java.time.Instant.parse("2026-12-24T01:00:00Z");var fixed=first.plusSeconds(3600);
  ok(!MaternityRules.staleNewborn(first,"F",3000,first,"F",3000,null,null,null),"never corrected");
  ok(MaternityRules.staleNewborn(first,"F",3000,first,"F",3000,fixed,"F",3000L),"the first details after a correction are refused");
  ok(!MaternityRules.staleNewborn(fixed,"F",3000,first,"F",3000,fixed,"F",3000L),"the corrected details are taken");
  ok(!MaternityRules.staleNewborn(fixed,"M",3000,first,"F",3000,fixed,"F",3000L),"a new change is taken");
  ok(!MaternityRules.secondPersonOk(p1,p1,false),"the midwife who tagged cannot confirm");
  ok(MaternityRules.secondPersonOk(p1,p1,true),"one person when the hospital allows it");
  // V900: caesarean call, check after birth, newborn care
  var cs=MaternityHttpHandler.route("/api/v1/clinical/maternity/labours/"+u+"/caesarean");
  ok(cs!=null&&cs.name().equals("labours/caesarean")&&cs.id().toString().equals(u),"caesarean route");
  ok(MaternityHttpHandler.route("/api/v1/clinical/maternity/births/"+u+"/checks").name().equals("births/checks"),"checks route");
  ok(MaternityHttpHandler.route("/api/v1/clinical/maternity/births/"+u+"/care").name().equals("births/care"),"care route");
  ok(MaternityHttpHandler.route("/api/v1/clinical/maternity/labours/"+u+"/care")==null,"care is on a birth, not a labour");
  ok(!MaternityHttpHandler.allowed("labours/caesarean",true)&&MaternityHttpHandler.allowed("labours/caesarean",false),"caesarean is a command");
  ok(MaternityHttpHandler.allowed("births/checks",true)&&MaternityHttpHandler.allowed("births/checks",false),"checks read and write");
  ok(MaternityHttpHandler.allowed("births/care",true)&&MaternityHttpHandler.allowed("births/care",false),"care read and write");
  ok(MaternityHttpHandler.statusFor("already_recorded")==409,"care recorded twice is a conflict");
  ok(MaternityRules.oneOf("Vitamin K",MaternityRules.NEWBORN_CARE,"invalid_care").equals("VITAMIN_K"),"drawn care label");
  ok(MaternityRules.oneOf("polio_0",MaternityRules.NEWBORN_CARE,"invalid_care").equals("POLIO_0"),"polio dose 0");
  refused("invalid_care",()->MaternityRules.oneOf("ROTAVIRUS",MaternityRules.NEWBORN_CARE,"invalid_care"));
  refused("invalid_note",()->MaternityRules.requiredNote("   ",2000));
  ok(MaternityRules.requiredNote(" Fetal distress ",2000).equals("Fetal distress"),"indication trimmed");
  ok(MaternityHttpHandler.statusFor("labour_closed")==409&&MaternityHttpHandler.statusFor("permission_denied")==403&&MaternityHttpHandler.statusFor("invalid_sex")==422,"status map");
 }
 private static java.util.UUID p0(){return java.util.UUID.randomUUID();}
 static void defaultsHaveOneSource()throws Exception{
  String v901=Files.readString(find("services/clinical-core/db/migration/V901__maternity_mother_alert_after_birth.sql"));
  ok(Files.readString(find("services/clinical-core/db/migration/V902__maternity_newborn_record_confirmation.sql")).contains("maternity_default_newborn_single_person() RETURNS boolean LANGUAGE sql IMMUTABLE AS $d$ SELECT false $d$"),"V902 single person default");
  ok(v901.contains("maternity_default_blood_loss_alert_ml() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 500 $d$"),"V901 blood loss default");
  String sql=Files.readString(find("services/clinical-core/db/migration/V524__maternity_labour_ward_records.sql"));
  ok(sql.contains("maternity_default_fhr_low() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 110 $d$"),"V524 low default");
  ok(sql.contains("maternity_default_fhr_high() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 160 $d$"),"V524 high default");
  ok(sql.contains("maternity_default_max_contractions() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 5 $d$"),"V524 contractions default");
  // The register entries carry nested settings-form definitions deeper than the request parser allows, so read key/default pairs directly.
  String reg=Files.readString(find("registers/facility-settings.d/maternity.json"));
  Map<String,Object> byKey=new HashMap<>();
  var km=java.util.regex.Pattern.compile("\"key\":\\s*\"([^\"]+)\"[\\s\\S]*?\"default\":\\s*(true|false|-?[0-9]+)").matcher(reg);
  while(km.find()){String v=km.group(2);byKey.put(km.group(1),v.equals("true")?Boolean.TRUE:v.equals("false")?Boolean.FALSE:(Object)Long.valueOf(v));}
  ok(Long.valueOf(110).equals(byKey.get("maternity.partograph.fetal_heart_low")),"register low == V524");
  ok(Long.valueOf(160).equals(byKey.get("maternity.partograph.fetal_heart_high")),"register high == V524");
  ok(Long.valueOf(5).equals(byKey.get("maternity.partograph.max_contractions_per_10_min")),"register contractions == V524");
  ok(Long.valueOf(500).equals(byKey.get("maternity.birth.blood_loss_alert_ml")),"register blood loss == V901");
  String v1242=Files.readString(find("services/clinical-core/db/migration/V1242__m10_maternity_babies_pressure_and_closures.sql"));
  ok(v1242.contains("maternity_default_newborn_single_person() RETURNS boolean LANGUAGE sql IMMUTABLE AS $d$ SELECT true $d$"),"V1242 single person default");
  ok(Boolean.TRUE.equals(byKey.get("maternity.newborn.confirm_single_person_allowed")),"register single person == V1242");
  for(var e:Map.of("systolic_low",80L,"systolic_high",140L,"diastolic_high",90L).entrySet()){
   ok(v1242.contains("maternity_default_"+e.getKey()+"() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT "+e.getValue()+" $d$"),"V1242 "+e.getKey());
   ok(e.getValue().equals(byKey.get("maternity.pressure."+e.getKey())),"register "+e.getKey()+" == V1242");
  }
 }
}
