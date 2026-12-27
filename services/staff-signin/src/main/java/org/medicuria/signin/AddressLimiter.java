package org.medicuria.signin;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.LinkedHashMap;

/**
 * The per-address limit on sign-in attempts: so many counted attempts in any one minute, for a bounded number of addresses.
 *
 * <p>An address is forgotten only when its own last counted attempt is more than a minute old, so traffic from other addresses
 * can never reset a limited one. When the table is full and every address in it is still inside its minute, an address that is
 * not in the table is refused: nothing is forgotten to make room. It gets in as soon as the oldest entry has run out.
 *
 * <p>Refused attempts are not counted, as before: a limited address opens again when its counted attempts leave the minute.
 */
final class AddressLimiter {
  static final int DEFAULT_CAPACITY = 10_000;
  private static final Duration WINDOW = Duration.ofSeconds(60);
  private final int capacity;
  private int perMinute;
  /** Ordered by last counted attempt, oldest first: a counted attempt moves its address to the end. */
  private final LinkedHashMap<String, ArrayDeque<Instant>> attempts = new LinkedHashMap<>();

  AddressLimiter(int perMinute, int capacity) {
    if (perMinute < 1) throw new IllegalArgumentException("perMinute");
    if (capacity < 1) throw new IllegalArgumentException("capacity");
    this.perMinute = perMinute;
    this.capacity = capacity;
  }

  /** A new limit counts from the next attempt on; what was counted before stays counted. */
  synchronized void setPerMinute(int tries) {
    if (tries < 1) throw new IllegalArgumentException("perMinute");
    perMinute = tries;
  }

  /** True when this attempt may go on; it is then counted. */
  synchronized boolean allow(String address, Instant now) {
    Instant since = now.minus(WINDOW);
    dropExpired(since);
    ArrayDeque<Instant> q = attempts.get(address);
    if (q == null) {
      if (attempts.size() >= capacity) return false;
      q = new ArrayDeque<>();
    } else {
      while (!q.isEmpty() && q.peekFirst().isBefore(since)) q.pollFirst();
      if (q.size() >= perMinute) return false;
      attempts.remove(address);
    }
    q.addLast(now);
    attempts.put(address, q);
    return true;
  }

  synchronized int tracked() { return attempts.size(); }

  /** Entries leave from the oldest end only, and only while their last counted attempt is outside the minute. */
  private void dropExpired(Instant since) {
    var it = attempts.values().iterator();
    while (it.hasNext() && it.next().peekLast().isBefore(since)) it.remove();
  }
}
