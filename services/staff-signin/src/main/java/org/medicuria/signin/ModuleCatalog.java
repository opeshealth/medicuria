package org.medicuria.signin;

import java.io.IOException;
import java.util.*;
import tools.jackson.databind.ObjectMapper;

/**
 * The modules a hospital can switch, the service each one runs in and the beginnings of its permissions. module-permissions.json is a copy of
 * the web app's catalogue (tests/module_switches.test.mjs fails when they differ).
 *
 * <p>The longest beginning owns a permission: "medication:administer" is M09, the rest of "medication:" in the clinical service is M08.
 *
 * <p>stays: beginnings that no switch takes away, although a module that can be off has them in the catalogue, because modules that stay on need them:
 * authority: (registration of the professions, which signing, laboratory and first doses ask for), safety: (the rules behind allergy and prescribing
 * checks), observation:settings_manage (also the age of a bedside scan), the document rights with which the administration registers keep their steps,
 * files, corrections and settings (AdminRecordStore, AdminStepStore, FacilitySettings), and the counts read before two patient records are merged.
 */
final class ModuleCatalog {
  record Module(String id, String service, List<String> prefixes, boolean alwaysOn) {}
  /** off: beginnings to take away, by service. kept: longer beginnings inside them that belong to a module that is on. */
  record Rules(Map<String, List<String>> off, Map<String, List<String>> kept) {}

  private record File(Map<String, Module> modules, Map<String, List<String>> stays) {}
  private static final File FILE = load();
  private static final Map<String, Module> MODULES = FILE.modules();

  private ModuleCatalog() {}

  static Collection<Module> all() { return MODULES.values(); }
  static Module find(String id) { return id == null ? null : MODULES.get(id); }

  static Rules rules(Set<String> off) {
    Map<String, List<String>> gone = new TreeMap<>(), kept = new TreeMap<>();
    for (Module m : MODULES.values()) if (off.contains(m.id())) gone.computeIfAbsent(m.service(), s -> new ArrayList<>()).addAll(m.prefixes());
    // One that stays beats the same beginning in a module; a service with nothing left to take away is not named.
    gone.forEach((service, list) -> list.removeIf(g -> FILE.stays().getOrDefault(service, List.of()).stream().anyMatch(g::startsWith)));
    gone.values().removeIf(List::isEmpty);
    for (Module m : MODULES.values()) if (!off.contains(m.id())) keep(kept, gone, m.service(), m.prefixes());
    FILE.stays().forEach((service, list) -> keep(kept, gone, service, list));
    return new Rules(gone, kept);
  }

  /** Names the beginnings that lie inside one that is taken away. */
  private static void keep(Map<String, List<String>> kept, Map<String, List<String>> gone, String service, List<String> prefixes) {
    for (String p : prefixes)
      if (gone.getOrDefault(service, List.of()).stream().anyMatch(g -> p.length() > g.length() && p.startsWith(g))) kept.computeIfAbsent(service, s -> new ArrayList<>()).add(p);
  }

  private static File load() {
    try (var in = ModuleCatalog.class.getResourceAsStream("/module-permissions.json")) {
      if (in == null) throw new IllegalStateException("module-permissions.json is missing");
      Map<String, Module> out = new LinkedHashMap<>();
      var file = new ObjectMapper().readTree(in.readAllBytes());
      for (var m : file.get("modules")) {
        List<String> prefixes = new ArrayList<>();
        for (var p : m.get("permissionPrefixes")) prefixes.add(p.asString());
        String id = m.get("id").asString();
        out.put(id, new Module(id, m.get("service").asString(), List.copyOf(prefixes), m.get("alwaysOn").asBoolean()));
      }
      Map<String, List<String>> stays = new TreeMap<>();
      for (var service : file.get("stays").properties()) {
        List<String> prefixes = new ArrayList<>();
        for (var p : service.getValue()) prefixes.add(p.asString());
        stays.put(service.getKey(), List.copyOf(prefixes));
      }
      return new File(Collections.unmodifiableMap(out), Collections.unmodifiableMap(stays));
    } catch (IOException e) { throw new IllegalStateException("module-permissions.json cannot be read", e); }
  }
}
