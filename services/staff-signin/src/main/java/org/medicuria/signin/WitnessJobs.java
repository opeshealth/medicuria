package org.medicuria.signin;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

/**
 * Who may be the second person at the pharmacy counter (purpose PHARMACY_WITNESS): somebody whose job in this hospital is a nurse's, a
 * pharmacist's or a doctor's. A correct PIN alone is not enough, because every member of staff has one.
 *
 * <p>The job is read where the sign-in issuer reads it: the approved running jobs of the identity database (staff_entitlements), and the
 * installation's own job accounts in the personas file for a person the first does not know. Both are one line,
 * {@code menu|name|subject|tenant|facility|cell|audience=permission,...;audience=...}.
 */
final class WitnessJobs {
  /** Job accounts, without the number of a colleague's account. The installation may name others in MEDICURIA_SIGNIN_PHARMACY_WITNESS_JOBS. */
  static final String DEFAULT_JOBS = "jobnurse,jobtriagenurse,jobtheatrenurse,jobwardmanager,jobpharmacist,jobdoctor,jobspecialistdoctor,jobsurgeon,jobanaesthetist";
  /** Rights only a nurse or a pharmacist holds: a person with several jobs is recognised by them whatever job opens the home page. */
  private static final Set<String> RIGHTS = Set.of("medication:witness", "pharmacy.exception.resolve");
  @FunctionalInterface interface Lines { /** The person's line, or null when this source does not know them. */ String of(UUID person) throws Exception; }

  private final Set<String> jobs;
  private final List<Lines> sources;

  WitnessJobs(String jobs, List<Lines> sources) {
    this.jobs = new HashSet<>();
    for (String j : (jobs == null || jobs.isBlank() ? DEFAULT_JOBS : jobs).split(",")) if (!j.isBlank()) this.jobs.add(j.strip());
    this.sources = List.copyOf(sources);
  }

  /** Looks first in the identity database, then in the installation's own list of job accounts. */
  static WitnessJobs fromEnvironment(StaffAdminController identity, java.util.function.Supplier<UUID> cell) {
    Path personas = Path.of(System.getenv().getOrDefault("MEDICURIA_SIGNIN_PERSONAS_FILE", "/run/medicuria/personas.txt"));
    List<Lines> sources = new ArrayList<>();
    if (identity.configured()) sources.add(person -> identity.inTx(person, c -> {
      try (var s = c.prepareStatement("SELECT medicuria_identity.staff_entitlements(?,?)")) {
        s.setObject(1, cell.get());
        s.setObject(2, person);
        try (var r = s.executeQuery()) { return r.next() ? r.getString(1) : null; }
      }
    }));
    // Without an identity database and without the file there is no list of jobs at all: mayActNow then says nothing against anybody.
    if (identity.configured() || Files.isReadable(personas)) sources.add(person -> Files.isReadable(personas) ? lineOf(Files.readAllLines(personas), person) : null);
    return new WitnessJobs(System.getenv("MEDICURIA_SIGNIN_PHARMACY_WITNESS_JOBS"), sources);
  }

  static String lineOf(List<String> lines, UUID person) {
    for (String l : lines) {
      if (l.startsWith("#")) continue;
      String[] f = l.split("\\|", -1);
      if (f.length > 2 && f[2].equalsIgnoreCase(person.toString())) return l;
    }
    return null;
  }

  /** An exception means that the job could not be read: the caller then says so, and never takes it for a yes. */
  boolean mayWitness(UUID person) throws Exception {
    for (Lines source : sources) {
      String line = source.of(person);
      if (line != null) return eligible(line);
    }
    return false;
  }

  /**
   * Does this person have access to the hospital now? The same two sources let a person sign in, so whoever can sign in passes, whatever the job. It says
   * nothing about who may witness: the professional register and the job's rights decide that in clinical-core. True where an installation has no list of jobs.
   */
  boolean mayActNow(UUID person) throws Exception {
    for (Lines source : sources) if (source.of(person) != null) return true;
    return sources.isEmpty();
  }

  /** May this person witness a dose on a ward by their job: it holds the right medication:witness, which clinical-core also asks of a witness who signs in themselves. */
  boolean mayWitnessDose(UUID person) throws Exception {
    for (Lines source : sources) {
      String line = source.of(person);
      if (line != null) return holds(line, Set.of("medication:witness"));
    }
    return false;
  }

  /** True for a job on the hospital's witness list (a number at the end of its name does not count) or a job that holds one of the RIGHTS. */
  boolean eligible(String line) {
    String[] f = line.split("\\|", -1);
    return jobs.contains(f[0].replaceFirst("[0-9]+$", "")) || holds(line, RIGHTS);
  }

  private static boolean holds(String line, Set<String> rights) {
    String[] f = line.split("\\|", -1);
    if (f.length < 7) return false;
    for (String audience : f[6].split(";")) {
      int at = audience.indexOf('=');
      if (at >= 0 && !Collections.disjoint(rights, Arrays.asList(audience.substring(at + 1).split(",")))) return true;
    }
    return false;
  }
}
