package org.medicuria.nursing;

import java.nio.file.*;
import java.time.*;
import java.util.*;

/**
 * V600-V602 without a database: the round gaps of every repeat code, the effect-check and death-report validation, and
 * that the migrations keep the append-only triggers and the runtime overlays exist as pairs.
 * Run: javac -sourcepath src/main/java:src/test/java ...; java org.medicuria.nursing.NursingRoundsAndEffectRulesTest
 */
public final class NursingRoundsAndEffectRulesTest {
 static int assertions;
 static void ok(boolean c,String what){assertions++;if(!c)throw new AssertionError(what);}
 static void refused(String code,Runnable r){try{r.run();}catch(NursingDb.Refused e){ok(code.equals(e.code()),"expected "+code+" got "+e.code());return;}throw new AssertionError("expected refusal "+code);}
 public static void main(String[] args)throws Exception{
  ok(NursingTaskJdbc.repeatGap("EVERY_2H").equals(Duration.ofHours(2)),"2h");
  ok(NursingTaskJdbc.repeatGap("EVERY_4H").equals(Duration.ofHours(4)),"4h");
  ok(NursingTaskJdbc.repeatGap("EVERY_8H").equals(Duration.ofHours(8)),"8h");
  ok(NursingTaskJdbc.repeatGap("TWICE_DAILY").equals(Duration.ofHours(12)),"twice");
  ok(NursingTaskJdbc.repeatGap("DAILY").equals(Duration.ofDays(1)),"daily");
  ok(NursingTaskJdbc.repeatGap("WEEKLY").equals(Duration.ofDays(7)),"weekly");
  refused("invalid_task",()->NursingTaskJdbc.repeatGap("HOURLY"));
  ok(NursingTaskJdbc.REPEAT_INTERVALS.size()==6,"six repeat codes");

  DoseEffectCheckJdbc.validate("HELPED",null);DoseEffectCheckJdbc.validate("NO_CHANGE","synthetic");DoseEffectCheckJdbc.validate("SIDE_EFFECT","synthetic rash");
  refused("invalid_effect",()->DoseEffectCheckJdbc.validate("BETTER",null));
  refused("invalid_effect",()->DoseEffectCheckJdbc.validate(null,null));
  DoseEffectCheckJdbc.validate("SIDE_EFFECT",null);
  refused("invalid_note",()->DoseEffectCheckJdbc.validate("HELPED"," "));

  Instant now=Instant.parse("2026-12-19T10:00:00Z");UUID p=UUID.randomUUID();
  NurseDeathReportJdbc.validate(new NurseDeathReportJdbc.Report(p,now.minusSeconds(600),"synthetic","Synthetic colleague"),now);
  refused("invalid_report",()->NurseDeathReportJdbc.validate(new NurseDeathReportJdbc.Report(p,now.plusSeconds(3600),"synthetic","Synthetic colleague"),now));
  refused("invalid_report",()->NurseDeathReportJdbc.validate(new NurseDeathReportJdbc.Report(p,now,"  ","Synthetic colleague"),now));
  refused("invalid_report",()->NurseDeathReportJdbc.validate(new NurseDeathReportJdbc.Report(p,now,"synthetic","X"),now));
  refused("invalid_report",()->NurseDeathReportJdbc.validate(new NurseDeathReportJdbc.Report(null,now,"synthetic","Synthetic colleague"),now));

  Path db=Path.of("db");
  String v600=Files.readString(db.resolve("migration/V600__nursing_task_rounds.sql"));
  ok(v600.contains("'ROUND_SKIPPED'")&&v600.contains("'COMMENT'")&&v600.contains("'REPEAT_STOPPED'"),"ledger accepts the round events");
  String v601=Files.readString(db.resolve("migration/V601__medication_dose_effect_checks.sql"));
  ok(v601.contains("BEFORE UPDATE OR DELETE")&&v601.contains("FORCE ROW LEVEL SECURITY"),"effect checks append-only and RLS forced");
  String v602=Files.readString(db.resolve("migration/V602__nurse_death_reports.sql"));
  ok(v602.contains("BEFORE UPDATE OR DELETE")&&v602.contains("FORCE ROW LEVEL SECURITY"),"death reports append-only and RLS forced");
  for(String r:List.of("R600__nursing_task_rounds_runtime_scope.sql","R601__medication_dose_effect_checks_runtime_scope.sql","R602__nurse_death_reports_runtime_scope.sql"))
   ok(Files.exists(db.resolve("runtime-authority/"+r)),"runtime overlay "+r);
  ok(!Files.readString(db.resolve("runtime-authority/R601__medication_dose_effect_checks_runtime_scope.sql")).contains("UPDATE ON"),"no update grant on effect checks");
  System.out.println("NursingRoundsAndEffectRulesTest: "+assertions+" assertions passed");
 }
}
