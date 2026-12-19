package org.medicuria.content;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.content.TerminologyService.*;

/**
 * Drawing 15 "Add a local term" and "Retire" on real PostgreSQL (same opt-in and fixtures as ContentPgIntegrationTest): one term changes
 * through a new validated version, synonyms are kept, nothing is removed, and a retry with the same key makes no second version.
 */
class LocalTermPgTest extends ContentPgIntegrationTest {
 private long versions(UUID s){return admin.queryForObject("SELECT count(*) FROM medicuria_content.code_system_versions WHERE code_system_id=?",Long.class,s);}

 @Test void aLocalTermIsAddedOnceAndKeepsEveryOtherTermAndSynonym(){
  UUID s=system("urn:synthetic:local-add");
  publish(s,"2026.1",drugs());
  UUID key=k();
  ok(terms.addTerm(importer,key,s,new TermAdd("D9","Synthetic local remedy","Remède local synthétique","D1",List.of("local remedy"))));
  ok(terms.addTerm(importer,key,s,new TermAdd("D9","Synthetic local remedy","Remède local synthétique","D1",List.of("local remedy"))));
  assertEquals(2,versions(s),"a retry makes no second version");
  UUID v=admin.queryForObject("SELECT id FROM medicuria_content.code_system_versions WHERE code_system_id=? AND version_label=?",UUID.class,s,"local-"+key);
  assertEquals(5,admin.queryForObject("SELECT count(*) FROM medicuria_content.concepts WHERE version_id=?",Long.class,v));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_content.concept_synonyms y JOIN medicuria_content.concepts c ON c.id=y.concept_id WHERE c.version_id=? AND c.code='D2' AND y.synonym='syn-d2'",Long.class,v));
  assertEquals("duplicate_record",code(()->terms.addTerm(importer,k(),s,new TermAdd("D9","Again",null,null,null))));
  assertEquals("permission_denied",code(()->terms.addTerm(reader,k(),s,new TermAdd("D8","No right",null,null,null))));
 }

 @Test void aRetiredTermIsDeprecatedNeverRemoved(){
  UUID s=system("urn:synthetic:local-retire");
  publish(s,"2026.1",drugs());
  assertEquals("reason_required",code(()->terms.retireTerm(importer,k(),s,"D2",new TermRetire("no"))));
  ok(terms.retireTerm(importer,k(),s,"D2",new TermRetire("Withdrawn by the drug committee")));
  assertEquals("DEPRECATED",admin.queryForObject("SELECT c.status FROM medicuria_content.concepts c JOIN medicuria_content.code_system_versions v ON v.id=c.version_id "+
   "WHERE v.code_system_id=? AND v.version_label LIKE 'local-%' AND c.code='D2'",String.class,s));
  assertEquals("invalid_transition",code(()->terms.retireTerm(importer,k(),s,"D2",new TermRetire("Withdrawn a second time"))));
  assertEquals("not_found",code(()->terms.retireTerm(importer,k(),s,"NOPE",new TermRetire("No such term here"))));
 }
}
