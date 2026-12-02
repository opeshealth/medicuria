package org.medicuria.laboratory;

import java.math.BigDecimal;
import java.sql.Array;
import java.sql.Timestamp;
import java.util.*;

/** Row-to-JSON-map mapping shared by the laboratory read models: UUIDs and numbers become strings, timestamps ISO-8601 instants, arrays string lists. */
final class LabRows {
 private LabRows() {}
 static LabKernel.RowMap<Map<String, Object>> map(String... names) {
  return r -> {
   Map<String, Object> m = new LinkedHashMap<>();
   for (int i = 0; i < names.length; i++) {
    Object v = r.getObject(i + 1);
    if (v instanceof Timestamp t) m.put(names[i], t.toInstant().toString());
    else if (v instanceof BigDecimal b) m.put(names[i], b.toPlainString());
    else if (v instanceof Array arr) m.put(names[i], Arrays.asList((Object[]) arr.getArray()));
    else if (v instanceof Boolean || v instanceof Integer || v instanceof Long) m.put(names[i], v);
    else m.put(names[i], v == null ? null : v.toString());
   }
   return m;
  };
 }
}
