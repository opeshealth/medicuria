package org.medicuria.signin;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Demo stack only (deploy/synthetic): gives every synthetic persona a sign-in account so the demo signs in with a staff ID like a
 * hospital would. user_ref is the persona's subject, which is how the synthetic issuer finds the persona again. Each new account
 * gets a random one-time password, returned once for the demo handout; accounts that already exist are left alone.
 * Never run against a real hospital: real accounts are created from HR's staff IDs by the IT administrator.
 */
public final class DemoAccounts {
  public record Made(String staffId, String personaKey, String label, String oneTimePassword) {}

  private static final Pattern UUID_TEXT = Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
  private static final SecureRandom RANDOM = new SecureRandom();

  private DemoAccounts() {}

  /** personaLines: the issuer's personas.txt lines (key|label|sub|tenant|facility|cell|grants). */
  public static List<Made> seed(CredentialStore store, UUID cell, List<String> personaLines, String prefix, List<String> passwordOnlyKeys) throws Exception {
    if (!store.hasSettings(cell)) store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true), UUID.nameUUIDFromBytes("demo-seed".getBytes()), "Installation defaults");
    UUID actor = UUID.nameUUIDFromBytes("demo-seed".getBytes());
    int next = store.highestSequence(cell, "%"); // over every prefix: the accounts get their department letters afterwards (staff-id-prefixes.catalog)
    List<Made> made = new ArrayList<>();
    for (String line : personaLines) {
      if (line.isBlank() || line.startsWith("#")) continue;
      String[] f = line.split("\\|", -1);
      if (f.length < 3 || !UUID_TEXT.matcher(f[2]).matches()) continue;
      UUID sub = UUID.fromString(f[2]);
      if (store.hasAccountFor(cell, sub)) continue;
      String staffId = StaffId.format(prefix, ++next);
      byte[] raw = new byte[12];
      RANDOM.nextBytes(raw);
      String otp = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
      store.createAccount(cell, staffId, sub, otp.toCharArray(), actor);
      if (passwordOnlyKeys.contains(f[0])) store.adminSetPasswordOnly(cell, staffId, true, actor, "Installed account with administrator powers");
      made.add(new Made(staffId, f[0], f[1], otp));
    }
    return made;
  }
}
