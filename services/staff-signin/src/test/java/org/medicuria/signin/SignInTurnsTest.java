package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

/** One try at a time for each line, few that wait, and no line that waits for another. */
@Timeout(20)
class SignInTurnsTest {
  private static final CredentialStore.Waits NO_WAIT = n -> {};

  @Test void triesOfOneLineFollowEachOtherAndEachWaitIsKept() throws Exception {
    var turns = new SignInTurns();
    var inside = new AtomicInteger(); var most = new AtomicInteger();
    CredentialStore.Waits slow = n -> { if (n > 0) Thread.sleep(30); };
    try (var pool = Executors.newFixedThreadPool(3)) {
      var done = new ArrayList<Future<Boolean>>();
      for (int i = 0; i < 3; i++) done.add(pool.submit(() -> {
        try (var turn = turns.enter("A", slow)) {
          if (turn == null) return false;
          most.accumulateAndGet(inside.incrementAndGet(), Math::max);
          turn.answerAfter(5, slow);
          inside.decrementAndGet();
          return true;
        }
      }));
      for (var f : done) assertTrue(f.get(), "the one in turn and two behind it are all checked");
    }
    assertEquals(1, most.get());
    assertEquals(0, turns.tracked(), "nothing is kept once every answer is out");
  }

  @Test void aFourthTryIsNotCheckedAndAnotherStaffIdDoesNotWait() throws Exception {
    var turns = new SignInTurns();
    try (var pool = Executors.newFixedThreadPool(2)) {
      var first = turns.enter("A", NO_WAIT);
      var behind = new ArrayList<Future<?>>();
      var entered = new CountDownLatch(2);
      for (int i = 0; i < 2; i++) behind.add(pool.submit(() -> { try (var t = turns.enter("A", NO_WAIT)) { assertNotNull(t); entered.countDown(); } return null; }));
      SignInTurns.Turn more;
      // The two may still be on their way: ask until the line is full.
      while ((more = tryNow(turns, pool)) != null) more.close();
      try (var other = turns.enter("B", NO_WAIT)) { assertNotNull(other); }
      first.close();
      assertTrue(entered.await(10, TimeUnit.SECONDS));
      for (var f : behind) f.get();
      try (var free = turns.enter("A", NO_WAIT)) { assertNotNull(free, "the line is open again"); }
    }
  }
  /** Null once the line is full. While it is not, nothing may be asked of it: the asker would wait itself. */
  private static SignInTurns.Turn tryNow(SignInTurns turns, ExecutorService pool) throws Exception {
    long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
    while (((ThreadPoolExecutor) pool).getActiveCount() < 2 && System.nanoTime() < until) Thread.onSpinWait();
    Thread.sleep(200);
    return turns.enter("A", NO_WAIT);
  }

  @Test void whenNoMoreMayWaitTheAnswerGoesOutAndTheLineStaysClosedAsLong() throws Exception {
    var now = new AtomicLong(1);
    var turns = new SignInTurns(now::get);
    var release = new CountDownLatch(1);
    var sleeping = new CountDownLatch(SignInTurns.WAITING);
    CredentialStore.Waits held = n -> { sleeping.countDown(); release.await(); };
    try (var pool = Executors.newFixedThreadPool(SignInTurns.WAITING)) {
      for (int i = 0; i < SignInTurns.WAITING; i++) { String key = "K" + i; pool.submit(() -> { try (var t = turns.enter(key, held)) { t.answerAfter(5, held); } return null; }); }
      assertTrue(sleeping.await(10, TimeUnit.SECONDS));
      try (var t = turns.enter("A", NO_WAIT)) { t.answerAfter(5, n -> fail("no thread waits any more")); }
      assertNull(turns.enter("A", NO_WAIT), "closed, and nobody may wait for it");
      try (var other = turns.enter("B", NO_WAIT)) { assertNotNull(other, "a line that is open is served as always"); }
      release.countDown();
    }
    now.addAndGet(2_000_000_000L);
    var waited = new ArrayList<Integer>();
    try (var t = turns.enter("A", waited::add)) { assertNotNull(t); }
    assertEquals(List.of(3), waited, "the rest of the five seconds");
    try (var t = turns.enter("A", waited::add)) { assertNotNull(t); }
    assertEquals(List.of(3), waited);
  }
}
