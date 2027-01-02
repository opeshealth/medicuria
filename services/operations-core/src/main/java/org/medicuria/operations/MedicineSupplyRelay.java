package org.medicuria.operations;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.medicuria.operations.domain.OperationWorkflow;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Tells the pharmacy what a department received and sent back of a medicine, so the pharmacy's stock goes down or up by the same quantity, once. The fact is
 * written in the operations outbox in the transaction of the receipt or of the return ({@link #supplied}, {@link #sentBack}); this worker carries it to
 * pharmacy-core (POST /api/v1/pharmacy/department-supplies/told, contract medicuria-m13-pharmacy-department-supplies-v1.yaml). The event id is the
 * Idempotency-Key and the pharmacy keeps one row for it, so a retry after a lost answer changes nothing. An outage leaves the event waiting for as long as it
 * lasts. Off, with a warning, while MEDICURIA_M22_PHARMACY_* is not set; nothing is lost then. Logs ids and codes only.
 */
@Component
public class MedicineSupplyRelay implements SmartLifecycle {
 static final String SUPPLIED = "STOCK_MEDICINE_SUPPLIED", SENT_BACK = "STOCK_MEDICINE_SENT_BACK";
 /** Governed M22 settings: whether the pharmacy is told at all, where a returned medicine goes there, and the departments that are the pharmacy itself. */
 static final String TELL = "medicine_receipts_lower_pharmacy_stock", TO_QUARANTINE = "medicine_return_to_quarantine", PHARMACY_UNITS = "medicine_stock_units";
 static final String PREFIX = "MEDICURIA_M22_PHARMACY_", PATH = "/api/v1/pharmacy/department-supplies/told";
 private static final List<String> KEYS = List.of("BASE_URL", "TOKEN_ENDPOINT", "CLIENT_ID", "CLIENT_SECRET", "AUDIENCE", "CELL", "FACILITY");
 private static final int BATCH = 50, MAX_BODY = 16_384;
 private static final Duration POLL = Duration.ofSeconds(10), LATER = Duration.ofMinutes(1);
 private static final Logger LOG = LoggerFactory.getLogger(MedicineSupplyRelay.class);
 private static final JsonMapper JSON = JsonMapper.builder().build();

 /** What the pharmacy answered. DONE: recorded there. LATER: recorded, and it asks to be told again. REFUSED: it does not take this message. */
 enum Answer { DONE, LATER, REFUSED }
 /** Carries one message; throws while the pharmacy cannot be reached. */
 interface Pharmacy { Answer tell(UUID event, String body) throws IOException, InterruptedException; }

 // ---------------------------------------------------------------- written by the receipt and the return, in their transaction
 static void supplied(JdbcTemplate jdbc, OperationWorkflow.Actor a, StockRequestService requests, String unit, String code, String name, String itemUnit, long quantity,
   String reference, UUID command) {
  tell(jdbc, a, requests, SUPPLIED, unit, code, name, itemUnit, quantity, reference, command);
 }
 static void sentBack(JdbcTemplate jdbc, OperationWorkflow.Actor a, StockRequestService requests, String unit, String code, String name, String itemUnit, long quantity,
   UUID command) {
  tell(jdbc, a, requests, SENT_BACK, unit, code, name, itemUnit, quantity, null, command);
 }
 private static void tell(JdbcTemplate jdbc, OperationWorkflow.Actor a, StockRequestService requests, String event, String unit, String code, String name, String itemUnit,
   long quantity, String reference, UUID command) {
  if (quantity <= 0 || FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", TELL) != 1) return;
  // The pharmacy's own receipts come from the stores: it records the batch itself, and its stock goes up.
  if (FacilitySettings.codes(jdbc, a.cell(), a.facility(), "M22", PHARMACY_UNITS).contains(unit)) return;
  boolean back = SENT_BACK.equals(event);
  Map<String, Object> body = new LinkedHashMap<>();
  body.put("kind", back ? "RETURN" : "SUPPLY"); body.put("unitCode", unit); body.put("medicineCode", code); body.put("medicineName", name);
  body.put("unit", itemUnit); body.put("quantity", Long.toString(quantity)); body.put("reference", reference);
  body.put("returnTo", !back ? null : FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", TO_QUARANTINE) == 1 ? "QUARANTINE" : "COUNT");
  body.put("toldBy", a.actor().toString());
  requests.auditWithBody(a, event, command, reference, body);
 }

 // ---------------------------------------------------------------- carried afterwards
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final Pharmacy pharmacy;
 private final UUID cell, facility;
 private final Clock clock;
 /** Messages to leave alone until this moment; forgotten at a restart, which only makes them go sooner. */
 private final Map<UUID, Instant> notBefore = new HashMap<>();
 private ScheduledExecutorService exec;
 private volatile boolean running;

 @org.springframework.beans.factory.annotation.Autowired
 public MedicineSupplyRelay(OperationsStore store, JdbcTemplate jdbc) { this(store, jdbc, System.getenv(), Clock.systemUTC()); }
 private MedicineSupplyRelay(OperationsStore store, JdbcTemplate jdbc, Map<String, String> env, Clock clock) {
  this(store, jdbc, Https.from(env, clock), scope(env, "CELL"), scope(env, "FACILITY"), clock);
 }
 MedicineSupplyRelay(OperationsStore store, JdbcTemplate jdbc, Pharmacy pharmacy, UUID cell, UUID facility, Clock clock) {
  this.store = Objects.requireNonNull(store); this.jdbc = Objects.requireNonNull(jdbc); this.pharmacy = pharmacy; this.cell = cell; this.facility = facility; this.clock = clock;
 }
 private static UUID scope(Map<String, String> env, String key) {
  String v = env.get(PREFIX + key);
  return v == null || v.isBlank() ? null : UUID.fromString(v.strip());
 }

 /** One pass: what waits, the oldest first. Returns how many the pharmacy recorded. Nothing is sent inside a database transaction. */
 int runOnce() {
  if (pharmacy == null) return 0;
  var a = new OperationWorkflow.Actor(DepartmentStockService.DOSE_PRINCIPAL, cell, facility, Set.of());
  Instant now = clock.instant();
  notBefore.values().removeIf(t -> !t.isAfter(now));
  var held = notBefore.keySet().stream().map(UUID::toString).toList();
  var rows = store.scoped(a, () -> jdbc.queryForList("SELECT event_id,payload::text AS payload,created_at FROM medicuria_operations.outbox WHERE cell_id=? AND facility_id=? "
    + "AND module_id='M22' AND event_type IN ('" + SUPPLIED + "','" + SENT_BACK + "') AND published_at IS NULL AND NOT event_id::text=ANY(string_to_array(?,',')) "
    + "ORDER BY created_at,event_id LIMIT " + BATCH, cell, facility, String.join(",", held)));
  int done = 0;
  for (var r : rows) {
   UUID event = (UUID) r.get("event_id");
   Answer answer;
   try { answer = pharmacy.tell(event, message(event, (String) r.get("payload"), ((java.sql.Timestamp) r.get("created_at")).toInstant())); }
   catch (InterruptedException e) { Thread.currentThread().interrupt(); return done; }
   catch (IOException e) { LOG.warn("m22.pharmacy unreachable event={}; it is sent again", event); return done; }
   if (answer == Answer.DONE) {
    done += store.scoped(a, () -> jdbc.update("UPDATE medicuria_operations.outbox SET published_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND event_id=? AND published_at IS NULL",
      cell, facility, event));
    continue;
   }
   // A refusal stays waiting and is said again: it is a fault of the installation, and the receipt must reach the pharmacy once it is put right.
   if (answer == Answer.REFUSED) LOG.error("m22.pharmacy refused event={}; the stock of the pharmacy does not know this receipt or return", event);
   notBefore.put(event, now.plus(LATER));
  }
  return done;
 }
 /** The message of the contract: the event's own id and time around what the department wrote. */
 static String message(UUID event, String payload, Instant at) {
  JsonNode p = JSON.readTree(payload);
  Map<String, Object> out = new LinkedHashMap<>();
  out.put("eventId", event.toString());
  for (String k : List.of("kind", "unitCode", "medicineCode", "medicineName", "unit", "quantity", "reference", "returnTo", "toldBy"))
   out.put(k, p.hasNonNull(k) ? p.get(k).asString() : null);
  out.put("occurredAt", at.toString());
  return JSON.writeValueAsString(out);
 }

 @Override public synchronized void start() {
  if (running) return;
  running = true;
  if (pharmacy == null) {
   LOG.warn(PREFIX + "* is not configured: a medicine a department receives or sends back does not change the stock of the pharmacy; the messages wait");
   return;
  }
  exec = Executors.newSingleThreadScheduledExecutor(r -> { Thread t = new Thread(r, "m22-pharmacy"); t.setDaemon(true); return t; });
  exec.scheduleWithFixedDelay(() -> {
   try { int n = runOnce(); if (n > 0) LOG.info("m22.pharmacy told={}", n); }
   catch (RuntimeException e) { LOG.warn("m22.pharmacy pass failed: {}", e.getClass().getSimpleName()); }
  }, POLL.toMillis(), POLL.toMillis(), TimeUnit.MILLISECONDS);
 }
 @Override public synchronized void stop() {
  running = false;
  if (exec != null) { exec.shutdown(); try { exec.awaitTermination(5, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); } }
 }
 @Override public boolean isRunning() { return running; }

 /** The pharmacy over https with a service token that holds pharmacy.department_supply and nothing else. */
 static final class Https implements Pharmacy {
  private final Map<String, String> c; private final Clock clock;
  private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build();
  private String token; private Instant renewAt = Instant.EPOCH;
  private Https(Map<String, String> c, Clock clock) { this.c = c; this.clock = clock; }
  /** Null while there is no client secret: the connection is off. With a secret and something else missing, or an address that is not https: the service does not start. */
  static Pharmacy from(Map<String, String> env, Clock clock) {
   Map<String, String> c = new HashMap<>();
   for (String k : KEYS) { String v = env.get(PREFIX + k); if (v != null && !v.isBlank()) c.put(k, v.strip()); }
   if (!c.containsKey("CLIENT_SECRET")) return null;
   if (c.size() != KEYS.size() || !https(c.get("BASE_URL")) || !https(c.get("TOKEN_ENDPOINT"))) throw new IllegalStateException("pharmacy_connection_invalid");
   return new Https(Map.copyOf(c), clock);
  }
  private static boolean https(String url) { URI u = URI.create(url); return u.getHost() != null && u.getRawUserInfo() == null && "https".equals(u.getScheme()); }
  private static String q(String v) { return URLEncoder.encode(v, StandardCharsets.UTF_8); }
  private static HttpResponse.BodyHandler<byte[]> body() { return HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(), MAX_BODY); }
  private String token() throws IOException, InterruptedException {
   Instant now = clock.instant();
   if (token != null && now.isBefore(renewAt)) return token;
   var r = http.send(HttpRequest.newBuilder(URI.create(c.get("TOKEN_ENDPOINT"))).timeout(Duration.ofSeconds(5)).header("Content-Type", "application/x-www-form-urlencoded")
     .header("Authorization", "Basic " + Base64.getEncoder().encodeToString((q(c.get("CLIENT_ID")) + ":" + q(c.get("CLIENT_SECRET"))).getBytes(StandardCharsets.UTF_8)))
     .POST(HttpRequest.BodyPublishers.ofString("grant_type=client_credentials&audience=" + q(c.get("AUDIENCE")) + "&medicuria_cell=" + c.get("CELL") + "&medicuria_facility=" + c.get("FACILITY"))).build(), body());
   if (r.statusCode() != 200) throw new IOException("token_endpoint_status");
   JsonNode n = JSON.readTree(r.body());
   if (!n.hasNonNull("access_token")) throw new IOException("token_missing");
   renewAt = now.plusSeconds(Math.max(0, (n.hasNonNull("expires_in") ? n.get("expires_in").asLong() : 0) - 60));
   return token = n.get("access_token").asString();
  }
  @Override public Answer tell(UUID event, String message) throws IOException, InterruptedException {
   var r = http.send(HttpRequest.newBuilder(URI.create(c.get("BASE_URL").replaceAll("/+$", "") + PATH)).timeout(Duration.ofSeconds(10)).header("Authorization", "Bearer " + token())
     .header("Content-Type", "application/json").header("Accept", "application/json").header("Idempotency-Key", event.toString())
     .POST(HttpRequest.BodyPublishers.ofString(message)).build(), body());
   if (r.statusCode() == 401) token = null;
   // Closed module, database away, sign-in away: it is an outage, not an answer about this message.
   if (r.statusCode() >= 500 || r.statusCode() == 401 || r.statusCode() == 429) throw new IOException("pharmacy_status");
   if (r.statusCode() != 200) return Answer.REFUSED;
   return JSON.readTree(r.body()).path("askAgain").asBoolean(false) ? Answer.LATER : Answer.DONE;
  }
 }
}
