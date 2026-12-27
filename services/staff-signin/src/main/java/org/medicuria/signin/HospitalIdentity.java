package org.medicuria.signin;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The hospital's own name, address, telephone, seal and default language for the pages shown before anyone is signed in. They come from the public hospital
 * identity of operations-core (contract medicuria-m29-public-hospital-identity-v1: no staff or patient data), which an administrator changes in
 * the facility settings. A page never waits for it: the last answer is used and refreshed in the background every five minutes. Until there is
 * an answer, or when the hospital has no profile, the pages show Medicuria and its mark.
 */
final class HospitalIdentity {
  /** What the pages may show; every value is plain text and is escaped by Pages. seal is base64 of a PNG or null; language is en, fr or null. */
  record View(String name, String address, String phone, String seal, String language) {
    static final View NONE = new View(null, null, null, null, null);

    /** The seal can be shown in white on the dark form panel: its background can be transparent (alpha channel, or a tRNS table before the picture data). */
    boolean whiteSeal() {
      if (seal == null) return false;
      byte[] b;
      try { b = java.util.Base64.getDecoder().decode(seal); } catch (IllegalArgumentException e) { return false; }
      if (b.length < 33 || b[1] != 'P' || b[2] != 'N' || b[3] != 'G') return false;
      if (b[25] == 4 || b[25] == 6) return true;
      var chunks = java.nio.ByteBuffer.wrap(b);
      for (long i = 8; i + 12 <= b.length; ) {
        String kind = new String(b, (int) i + 4, 4, java.nio.charset.StandardCharsets.ISO_8859_1);
        if (kind.equals("tRNS")) return true;
        if (kind.equals("IDAT") || kind.equals("IEND")) return false;
        i += 12 + (chunks.getInt((int) i) & 0xFFFFFFFFL);
      }
      return false;
    }
  }

  private static final Duration KEEP = Duration.ofMinutes(5);
  private static final Pattern PNG = Pattern.compile("[A-Za-z0-9+/=]{1,88000}");
  private static final String ADDRESS =
      System.getenv().getOrDefault("MEDICURIA_SIGNIN_HOSPITAL_IDENTITY_URL", "http://operations-core:8094/api/v1/operations/public/hospital-identity");
  private static final AtomicBoolean reading = new AtomicBoolean();
  private static volatile View view = View.NONE;
  private static volatile long readAt = Long.MIN_VALUE;

  private HospitalIdentity() {}

  /** Answers at once with the last known identity and starts at most one refresh in the background. */
  static View current() {
    long now = System.nanoTime();
    if ((readAt == Long.MIN_VALUE || now - readAt > KEEP.toNanos()) && reading.compareAndSet(false, true)) Thread.ofVirtual().start(HospitalIdentity::refresh);
    return view;
  }

  /** Reads the public identity once. On any fault the last known name stays, and the next page view tries again. */
  private static void refresh() {
    try (HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build()) {
      var answer = http.send(HttpRequest.newBuilder(URI.create(ADDRESS)).timeout(Duration.ofSeconds(5)).header("Accept", "application/json").build(),
          HttpResponse.BodyHandlers.ofString());
      if (answer.statusCode() == 200) {
        view = parse(answer.body());
        readAt = System.nanoTime();
      }
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    } catch (Exception e) {
      // The pages keep the last known name; the next page view tries again.
      System.err.println("staff-signin: hospital identity not read: " + e.getClass().getSimpleName());
    } finally {
      reading.set(false);
    }
  }

  /** Every text has a length limit, and the seal is taken only when it is a well-formed PNG: these values are put into a page. */
  static View parse(String json) {
    JsonNode v = new ObjectMapper().readTree(json);
    if (!v.path("configured").asBoolean(false)) return View.NONE;
    String seal = "image/png".equals(text(v, "sealMediaType", 20)) ? text(v, "sealBase64", 88000) : null;
    String language = text(v, "defaultLanguage", 2);
    return new View(text(v, "hospitalName", 160), text(v, "address", 400), text(v, "phone", 60), seal != null && PNG.matcher(seal).matches() ? seal : null,
        "en".equals(language) || "fr".equals(language) ? language : null);
  }

  private static String text(JsonNode v, String field, int max) {
    JsonNode n = v.path(field);
    if (!n.isString()) return null;
    String s = n.asString().trim();
    return s.isEmpty() || s.length() > max ? null : s;
  }
}
