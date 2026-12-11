package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The column count is written into an attribute: whatever a definition holds there must not be able to leave the attribute. */
class M31DocumentRendererEscapeTest {
 private static final UUID DOCUMENT=UUID.fromString("00000000-0000-4000-8000-000000000031");

 private static Map<String,Object> definition(Object columns){
  return Map.of("schemaVersion","1.0","layout",Map.of("columns",columns),"sections",List.of());
 }

 @Test void aColumnValueThatIsNotANumberIsEscapedInsideItsAttribute(){
  String html=M31DocumentRenderer.body(DOCUMENT,"Title","Template","1.0","en",definition("2\" onload=\"x\"><script>"),Map.of());
  assertFalse(html.contains("onload=\"x\""),html);
  assertFalse(html.contains("<script>"),html);
  assertTrue(html.contains("data-columns=\"2&quot; onload=&quot;x&quot;&gt;&lt;script&gt;\""),html);
 }

 @Test void theUsualColumnCountsAreWrittenUnchanged(){
  assertTrue(M31DocumentRenderer.body(DOCUMENT,"Title","Template","1.0","en",definition(2),Map.of()).contains(" data-columns=\"2\">"));
  assertTrue(M31DocumentRenderer.body(DOCUMENT,"Title","Template","1.0","en",
   Map.of("schemaVersion","1.0","sections",List.of()),Map.of()).contains(" data-columns=\"1\">"));
 }
}
