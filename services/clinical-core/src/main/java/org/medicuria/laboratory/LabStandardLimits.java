package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.util.*;
import org.medicuria.safety.ContentJson;
import org.medicuria.security.TrustedAccessContext;

/**
 * Standard critical limits for adults and children, each taken from a published list that is named with it. They are offered to the head of laboratory for the
 * tests the hospital has; they are in force only once proposed and approved like any other limit (LabConfigService), so nobody is alerted, or not alerted, on a
 * value that no person of the hospital confirmed. A test the lists do not give is left out, and no value is converted to another kind of unit: only units that
 * say the same number, or g/L and g/dL of the same list, are matched. The sources stand in docs/spec/05-modules/laboratory.md.
 */
public final class LabStandardLimits {
 /** One line of a list. lowerIn and upperIn: the value itself is critical ("or less", "or more"). */
 record Standard(Set<String> analytes, Set<String> units, String lower, boolean lowerIn, String upper, boolean upperIn, Integer fromDays, Integer toDays, String source) {}
 /** The published values, in a file of their own: src/main/resources/laboratory/standard-critical-limits.json. */
 static final List<Standard> LIST;
 private static final List<Map<String, Object>> SOURCES;
 private static final Set<Object> REFS = new HashSet<>();
 static {
  try (var in = Objects.requireNonNull(LabStandardLimits.class.getResourceAsStream("/laboratory/standard-critical-limits.json"), "standard-critical-limits.json")) {
   var file = ContentJson.object(ContentJson.parse(in.readAllBytes()));
   Map<Object, String> refs = new HashMap<>();
   List<Map<String, Object>> sources = new ArrayList<>();
   for (var s : ContentJson.objects(file.get("sources"))) {
    refs.put(s.get("id"), String.valueOf(s.get("sourceRef")));
    sources.add(Map.of("sourceRef", s.get("sourceRef"), "title", s.get("title"), "year", s.get("year"), "url", s.get("url")));
   }
   REFS.addAll(refs.values());
   List<Standard> list = new ArrayList<>();
   for (var l : ContentJson.objects(file.get("limits")))
    list.add(new Standard(words(l.get("analytes")), words(l.get("units")), (String) l.get("lower"), Boolean.TRUE.equals(l.get("includesLower")), (String) l.get("upper"), Boolean.TRUE.equals(l.get("includesUpper")),
     days(l.get("ageFromDays")), days(l.get("ageToDays")), Objects.requireNonNull(refs.get(l.get("source")))));
   SOURCES = List.copyOf(sources);
   LIST = List.copyOf(list);
  } catch (java.io.IOException e) { throw new java.io.UncheckedIOException(e); }
 }
 private static Set<String> words(Object v) {
  Set<String> out = new HashSet<>();
  for (Object x : (List<?>) v) out.add((String) x);
  return Set.copyOf(out);
 }
 private static Integer days(Object v) { return v == null ? null : ((Number) v).intValue(); }

 private final LabKernel k;
 public LabStandardLimits(LabKernel k) { this.k = Objects.requireNonNull(k); }

 /**
  * The standard limits still to be confirmed for the hospital's own blood tests, in the unit of its own normal range. A line that has, or had, a critical limit
  * entered by the hospital is never offered, nor one that was already proposed from the list (approved, waiting or rejected).
  */
 public Map<String, Object> offer(TrustedAccessContext a) {
  k.guardSetup(a);
  return k.tx(c -> {
   Map<String, Set<String>> had = new HashMap<>();
   Set<String> own = new HashSet<>();
   query(c, "SELECT test_code, analyte_code, unit, age_from_days, age_to_days, source_ref FROM lab_config_versions WHERE config_kind = 'CRITICAL_LIMIT'", r -> {
    String line = r.getString(1) + "|" + r.getString(2);
    if (!REFS.contains(r.getString(6))) own.add(line);
    had.computeIfAbsent(line, x -> new HashSet<>()).add(r.getString(3) + "|" + r.getObject(4) + "|" + r.getObject(5));
    return 1;
   });
   List<Map<String, Object>> out = new ArrayList<>();
   query(c, "SELECT DISTINCT t.test_code, t.display, r.analyte_code, r.unit FROM lab_config_versions t JOIN lab_config_versions r ON r.tenant_id = t.tenant_id AND r.facility_id = t.facility_id "
     + "AND r.config_kind = 'REFERENCE_INTERVAL' AND r.status = 'ACTIVE' AND r.test_code = t.test_code AND r.analyte_code = ANY(t.required_analytes) "
     + "WHERE t.config_kind = 'TEST' AND t.status = 'ACTIVE' AND t.specimen_type_code ~* '(blood|serum|plasma|sang|serique)' ORDER BY 1, 3, 4", r -> {
    String test = r.getString(1), analyte = r.getString(3), unit = r.getString(4), line = test + "|" + analyte;
    if (own.contains(line)) return 0;
    for (Standard s : LIST) {
     if (!s.analytes().contains(analyte.toUpperCase(Locale.ROOT)) || !s.units().contains(unit)) continue;
     if (had.getOrDefault(line, Set.of()).contains(unit + "|" + s.fromDays() + "|" + s.toDays())) continue;
     Map<String, Object> m = new LinkedHashMap<>();
     m.put("testCode", test); m.put("display", r.getString(2)); m.put("analyteCode", analyte); m.put("unit", unit);
     m.put("lowerBound", s.lower()); m.put("includesLower", s.lowerIn()); m.put("upperBound", s.upper()); m.put("includesUpper", s.upperIn());
     m.put("ageFromDays", s.fromDays()); m.put("ageToDays", s.toDays()); m.put("sourceRef", s.source());
     out.add(m);
    }
    return 1;
   });
   return Map.of("limits", out, "sources", SOURCES);
  });
 }
}
