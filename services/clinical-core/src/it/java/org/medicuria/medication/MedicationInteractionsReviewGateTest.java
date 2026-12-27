package org.medicuria.medication;

import java.lang.reflect.Proxy;
import java.sql.ResultSet;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Release gate decoder (independent review 2026-12-09, report 02 F1). A recorded pharmacy review whose content_version is SQL NULL (no interaction content installed)
 * must decode as null, not 0, otherwise the release gate refuses a reviewed order forever. Runs without a database: the ResultSet stand-in follows JDBC wasNull() rules
 * (it reports on the LAST column read).
 */
final class MedicationInteractionsReviewGateTest {
 private static final String FINDINGS="[]";

 /** A one-row ResultSet whose wasNull() reflects the most recent getter, as the PostgreSQL driver does. */
 static ResultSet row(Object... cols){
  boolean[] lastNull={false};
  return (ResultSet)Proxy.newProxyInstance(ResultSet.class.getClassLoader(),new Class<?>[]{ResultSet.class},(p,m,a)->switch(m.getName()){
   case "getString"->{Object v=cols[(Integer)a[0]-1];lastNull[0]=v==null;yield v==null?null:v.toString();}
   case "getInt"->{Object v=cols[(Integer)a[0]-1];lastNull[0]=v==null;yield v==null?0:((Number)v).intValue();}
   case "getLong"->{Object v=cols[(Integer)a[0]-1];lastNull[0]=v==null;yield v==null?0L:((Number)v).longValue();}
   case "getObject"->{Object v=cols[(Integer)a[0]-1];lastNull[0]=v==null;yield v;}
   case "wasNull"->lastNull[0];
   default->throw new UnsupportedOperationException(m.getName());
  });
 }

 @Test void nullContentVersionDecodesAsNullNotZero()throws Exception{
  Object[] r=MedicationInteractions.reviewRow(row("NOT_CONFIGURED",null,FINDINGS));
  assertNull(r[1],"stored NULL content_version must stay null");
 }
 @Test void noContentReviewedIsReleased()throws Exception{
  assertTrue(MedicationInteractions.reviewCovers("NOT_CONFIGURED",null,FINDINGS,MedicationInteractions.reviewRow(row("NOT_CONFIGURED",null,FINDINGS))));
 }
 @Test void contentVersionReviewedAtSameVersionIsReleased()throws Exception{
  assertTrue(MedicationInteractions.reviewCovers("FINDINGS",7,FINDINGS,MedicationInteractions.reviewRow(row("FINDINGS",7,FINDINGS))));
 }
 @Test void reviewAgainstOlderContentVersionIsRefused()throws Exception{
  assertFalse(MedicationInteractions.reviewCovers("FINDINGS",8,FINDINGS,MedicationInteractions.reviewRow(row("FINDINGS",7,FINDINGS))));
 }
 @Test void reviewWithoutContentDoesNotCoverNewlyInstalledContent()throws Exception{
  assertFalse(MedicationInteractions.reviewCovers("FINDINGS",1,FINDINGS,MedicationInteractions.reviewRow(row("NOT_CONFIGURED",null,FINDINGS))));
 }
 /** Only a proposal of the interaction list may be long; another kind, or another body, keeps the limits of the strict reader. */
 @Test void onlyTheInteractionListMayBeLong(){
  String id="11111111-1111-4111-8111-111111111111",pair="{\"a\":[\""+id+"\"],\"b\":[\""+id+"\"],\"severity\":\"MAJOR\",\"code\":\"SYNTH_PAIR\",\"action\":\"BLOCK\"}";
  String pairs=String.join(",",java.util.Collections.nCopies(5000,pair));
  byte[] list=("{\"kind\":\"M08_INTERACTION_CONTENT\",\"payload\":{\"pairs\":["+pairs+"]}}").getBytes(),rules=("{\"kind\":\"M08_RULE_PACKAGE\",\"payload\":{\"rules\":["+pairs+"]}}").getBytes();
  assertEquals("M08_INTERACTION_CONTENT",MedicationHttpHandler.configBody(list).get("kind"));
  assertThrows(IllegalArgumentException.class,()->MedicationHttpHandler.configBody(rules));
  assertThrows(IllegalArgumentException.class,()->org.medicuria.safety.SafetyJson.parseObject(list));
  assertThrows(IllegalArgumentException.class,()->MedicationInteractions.read(("["+pairs+","+pair+"]").getBytes()));
 }
 @Test void contentVersionZeroIsNotNoContent()throws Exception{
  assertFalse(MedicationInteractions.reviewCovers("NOT_CONFIGURED",null,FINDINGS,MedicationInteractions.reviewRow(row("NOT_CONFIGURED",0,FINDINGS))));
 }
}
