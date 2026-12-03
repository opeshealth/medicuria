package org.medicuria.operations.mortuary;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.operations.mortuary.MortuaryModels.*;

/**
 * Proves the documented SYNTHETIC seed scripts (synthetic-data/m27/*.sql) really stand in for the independent authorities: running them
 * with the explicit synthetic flag is enough for the restricted runtime store to take a case through intake and identification, and they
 * refuse to run without the flag. The :'name' psql variables are substituted here the way psql -v would.
 */
final class MortuarySyntheticSeedPgTest {
 private static void pgOnly(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static final Path DIR=Path.of("synthetic-data","m27");
 private static String render(String file,Map<String,String> vars)throws Exception{
  String sql=Files.readString(DIR.resolve(file),StandardCharsets.UTF_8);
  Matcher m=Pattern.compile(":'([a-z_]+)'").matcher(sql);
  StringBuilder out=new StringBuilder();
  while(m.find()){
   String v=vars.get(m.group(1));
   assertNotNull(v,"variable "+m.group(1)+" not supplied");
   m.appendReplacement(out,Matcher.quoteReplacement("'"+v.replace("'","''")+"'"));
  }
  m.appendTail(out);
  return out.toString();
 }
 private static void run(String sql,boolean flag)throws Exception{
  try(Connection c=new org.springframework.jdbc.datasource.DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
    System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")).getConnection();Statement s=c.createStatement()){
   if(flag)s.execute("SET medicuria.synthetic_only='yes'");
   s.execute(sql);
  }
 }

 @Test void scriptsRefuseWithoutTheSyntheticFlag()throws Exception{
  pgOnly();
  var f=new MortuaryTestFlow(null);
  var vars=Map.of("cell",f.cell.toString(),"facility",f.fac.toString(),"approver",f.authority.toString(),"actor",f.receiver.toString(),"perms","m27:custody_receive");
  var ex=assertThrows(Exception.class,()->run(render("m27_synthetic_roster.sql",vars),false));
  assertTrue(String.valueOf(ex.getMessage()).contains("synthetic_only"));
  assertEquals(0L,MortuaryTestFlow.admin().queryForObject("SELECT count(*) FROM medicuria_operations.workforce_grants WHERE cell_id=?",Long.class,f.cell));
 }
 @Test void documentedScriptsLetTheRestrictedRuntimeRoleTakeASyntheticCaseThroughIntakeAndIdentification()throws Exception{
  pgOnly();
  var f=new MortuaryTestFlow(null);
  UUID decedent=UUID.randomUUID();
  String base="SYN-"+decedent.toString().substring(0,8);
  var roster=Map.of("cell",f.cell.toString(),"facility",f.fac.toString(),"approver",f.authority.toString(),"actor",f.receiver.toString(),"perms","m27:custody_receive");
  run(render("m27_synthetic_roster.sql",roster),true);
  run(render("m27_synthetic_roster.sql",roster),true);   // idempotent
  run(render("m27_synthetic_incoming_proofs.sql",Map.of("cell",f.cell.toString(),"facility",f.fac.toString(),"decedent",decedent.toString(),
   "issuer",f.issuer.toString(),"death","DEATH-"+base,"intake","INCOMING-"+base,"authorization","AUTH-"+base,"seal","SEAL-"+base)),true);
  var c=f.store.receive(f.who(f.intake,"m27:intake"),new Intake(decedent,"INCOMING-"+base,"DEATH-"+base,"UNIT-SYN","AUTH-"+base,"SEAL-"+base,f.receiver,UUID.randomUUID()));
  assertEquals("RECEIVED",c.state());
  var proof=Map.ofEntries(Map.entry("cell",f.cell.toString()),Map.entry("facility",f.fac.toString()),Map.entry("decedent",decedent.toString()),
   Map.entry("case_id",c.caseId().toString()),Map.entry("action","IDENTIFY"),Map.entry("version","1"),Map.entry("kind","IDENTITY_VERIFIED"),
   Map.entry("ref","ID-"+base),Map.entry("storage",""),Map.entry("receiver",""),Map.entry("witness",""),Map.entry("recipient",""),Map.entry("issuer",f.issuer.toString()));
  run(render("m27_synthetic_case_proof.sql",proof),true);
  var identified=f.store.change(f.who(f.officer,"m27:identify"),c.caseId(),f.cmd("IDENTIFY",1,"ID-"+base,null,null,null,null));
  assertEquals("IDENTIFIED",identified.state());
  // legal hold script: shows up as a count, then rescission (the documented UPDATE) clears it
  run(render("m27_synthetic_legal_hold.sql",Map.of("cell",f.cell.toString(),"facility",f.fac.toString(),"case_id",c.caseId().toString(),
   "authority","HOLD-AUTH-"+base,"reason","COURT_REVIEW","issuer",f.issuer.toString())),true);
  assertEquals(1L,f.store.summary(f.who(f.reviewer,"m27:review")).activeLegalHolds());
  MortuaryTestFlow.admin().update("UPDATE medicuria_operations.mortuary_legal_holds SET active=false, rescinded_at=clock_timestamp() WHERE case_id=? AND active",c.caseId());
  assertEquals(0L,f.store.summary(f.who(f.reviewer,"m27:review")).activeLegalHolds());
 }
}
