package org.medicuria.signin;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.Semaphore;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.LongSupplier;

/**
 * One try at a time for each line. A line belongs to one staff ID; the next try of a line is checked only when the one before it has had its answer,
 * the wait of {@link SignInLimiter} included. Nothing here pauses an account: a turn is free again after at most {@link SignInLimiter#LONGEST_WAIT_SECONDS}
 * seconds, and lines never wait for each other.
 *
 * <p>A try that waits uses a request thread, so few may wait: {@link #IN_LINE} for each line and {@link #WAITING} together, half of the request threads
 * of SignInApplication. One more is not checked and not counted; the person is asked to try again in a few seconds. When no thread may wait, an answer
 * goes out at once and its line stays closed for the same time instead.
 */
final class SignInTurns {
  static final int IN_LINE = 2, WAITING = 32;
  private static final int MANY_LINES = 1_000;
  private static final long SECOND = 1_000_000_000L;

  private static final class Line {
    final Semaphore turn = new Semaphore(1, true);
    /** Guarded by {@link #lines}: the try that is checked and those that wait for it. */
    int here;
    /** Only when closed: the moment (nano clock) from which the next try may be checked. */
    volatile Long opens;
  }

  private final Map<String, Line> lines = new HashMap<>();
  private final AtomicInteger waiting = new AtomicInteger();
  private final LongSupplier nanos;

  SignInTurns() { this(System::nanoTime); }
  SignInTurns(LongSupplier nanos) { this.nanos = nanos; }

  /** The turn of one try. {@link #answerAfter} is called at most once, then the turn is closed. */
  final class Turn implements AutoCloseable {
    private final String key;
    private final Line line;
    private Turn(String key, Line line) { this.key = key; this.line = line; }

    /** Holds the answer back for these seconds; the next try of the line waits as long. */
    void answerAfter(int seconds, CredentialStore.Waits waits) throws InterruptedException {
      if (seconds <= 0) waits.seconds(0);
      else if (mayWait()) {
        try { waits.seconds(seconds); } finally { waiting.decrementAndGet(); }
      } else line.opens = nanos.getAsLong() + seconds * SECOND;
    }
    @Override public void close() { line.turn.release(); leave(key, line); }
  }

  /** The turn of this try, after the tries before it; null when too many already wait. */
  Turn enter(String key, CredentialStore.Waits waits) throws InterruptedException {
    Line line;
    synchronized (lines) {
      if (lines.size() >= MANY_LINES) lines.values().removeIf(l -> l.here == 0 && secondsLeft(l) == 0);
      line = lines.computeIfAbsent(key, k -> new Line());
      if (line.here > IN_LINE) return null;
      line.here++;
    }
    boolean held = false, given = false;
    try {
      held = line.turn.tryAcquire(0, java.util.concurrent.TimeUnit.SECONDS); // in the order of arrival, unlike tryAcquire()
      if (!held) {
        if (!mayWait()) return null;
        try { line.turn.acquire(); held = true; } finally { waiting.decrementAndGet(); }
      }
      int left = secondsLeft(line);
      if (left > 0) {
        if (!mayWait()) return null;
        try { waits.seconds(left); } finally { waiting.decrementAndGet(); }
      }
      line.opens = null;
      given = true;
      return new Turn(key, line);
    } finally {
      if (!given) {
        if (held) line.turn.release();
        leave(key, line);
      }
    }
  }

  private boolean mayWait() {
    if (waiting.incrementAndGet() <= WAITING) return true;
    waiting.decrementAndGet();
    return false;
  }
  /** Whole seconds until a closed line opens, rounded up; 0 when it is open. */
  private int secondsLeft(Line line) {
    Long opens = line.opens;
    long left = opens == null ? 0 : opens - nanos.getAsLong();
    return left <= 0 ? 0 : (int) ((left + SECOND - 1) / SECOND);
  }
  private void leave(String key, Line line) {
    synchronized (lines) { if (--line.here == 0 && secondsLeft(line) == 0) lines.remove(key, line); }
  }
  int tracked() { synchronized (lines) { return lines.size(); } }
}
