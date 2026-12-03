package org.medicuria.medication;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.safety.ContentJson;
import static org.junit.jupiter.api.Assertions.*;

/** The same vectors run in clinical-content-core (DomainRulesTest), so M08 cannot evaluate a reviewed package differently from the service that tested it. */
final class M30RuleEngineVectorsTest {
 @Test void answersTheSharedVectorsAndHashesTheDefinitionAsM30Does()throws Exception{
  var v=ContentJson.object(ContentJson.parse(Files.readAllBytes(Path.of("..","..","contracts","m30-rule-engine-vectors.json"))));
  var def=ContentJson.object(v.get("definition"));
  assertEquals(v.get("canonicalSha256"),HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(ContentJson.canonical(def).getBytes(StandardCharsets.UTF_8))));
  for(var c:ContentJson.objects(v.get("cases"))){
   Map<String,Object> got=new LinkedHashMap<>();
   for(var r:M30RuleEngine.evaluate(def,ContentJson.object(c.get("facts"))))got.put(r.ruleId(),r.outcome().name());
   assertEquals(c.get("expected"),got);
  }
 }
 @Test void aMalformedDefinitionIsRefusedRatherThanSkipped(){
  for(String bad:List.of("{}","{\"schemaVersion\":2,\"rules\":[]}","{\"schemaVersion\":1,\"rules\":[]}",
    "{\"schemaVersion\":1,\"rules\":[{\"id\":\"X\",\"when\":{\"all\":[{\"field\":\"a\",\"op\":\"near\",\"value\":1}]},\"advise\":{\"code\":\"X\",\"severity\":\"INFO\"}}]}",
    "{\"schemaVersion\":1,\"rules\":[{\"id\":\"X\",\"when\":{\"all\":[{\"field\":\"a\",\"op\":\"exists\"}]},\"advise\":{\"code\":\"X\",\"severity\":\"NONE\"}}]}"))
   assertThrows(IllegalArgumentException.class,()->M30RuleEngine.evaluate(ContentJson.object(ContentJson.parse(bad.getBytes(StandardCharsets.UTF_8))),Map.of()));
 }
}
