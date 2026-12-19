package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** The overview's plain JSON writer escapes quotes, backslashes, control and HTML characters. */
final class EmergencyAccessOverviewJsonTest {
  @Test void writesEscapedJson() {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("a", "x\"y\\z<\n");
    m.put("n", 3);
    m.put("b", true);
    m.put("z", null);
    m.put("l", List.of("p"));
    assertEquals("{\"a\":\"x\\\"y\\\\z\\u003c\\u000a\",\"n\":3,\"b\":true,\"z\":null,\"l\":[\"p\"]}", EmergencyAccessOverviewController.json(m));
  }
}
