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
  ok(MaternityHttpHandler.statusFor("labour_closed")==409&&MaternityHttpHandler.statusFor("permission_denied")==403&&MaternityHttpHandler.statusFor("invalid_sex")==422,"status map");
 }
 static void defaultsHaveOneSource()throws Exception{
  String sql=Files.readString(find("services/clinical-core/db/migration/V524__maternity_labour_ward_records.sql"));
  ok(sql.contains("maternity_default_fhr_low() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 110 $d$"),"V524 low default");
  ok(sql.contains("maternity_default_fhr_high() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 160 $d$"),"V524 high default");
  ok(sql.contains("maternity_default_max_contractions() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 5 $d$"),"V524 contractions default");
  @SuppressWarnings("unchecked") List<Object> register=(List<Object>)NursingJson.parse(Files.readAllBytes(find("registers/facility-settings.d/maternity.json")),65536,20000,100,true);
  Map<String,Object> byKey=new HashMap<>();
  for(Object o:register){Map<?,?> m=(Map<?,?>)o;byKey.put(String.valueOf(m.get("key")),m.get("default"));}
  ok(Long.valueOf(110).equals(byKey.get("maternity.partograph.fetal_heart_low")),"register low == V524");
  ok(Long.valueOf(160).equals(byKey.get("maternity.partograph.fetal_heart_high")),"register high == V524");
  ok(Long.valueOf(5).equals(byKey.get("maternity.partograph.max_contractions_per_10_min")),"register contractions == V524");
 }
}
