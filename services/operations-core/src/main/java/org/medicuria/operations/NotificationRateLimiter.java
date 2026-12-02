package org.medicuria.operations;

import java.time.Clock;
import java.util.*;

/** Fixed one-minute window counters with bounded memory, per key (provider / tenant / recipient hash). Per instance. */
public final class NotificationRateLimiter {
 private record Window(long minute,int count){}
 private final Map<String,Window> windows=new HashMap<>();
 private final Clock clock;private final int maxKeys;
 public NotificationRateLimiter(Clock clock,int maxKeys){this.clock=clock;this.maxKeys=maxKeys;}
 public synchronized boolean tryAcquire(String key,int perMinute){
  long minute=clock.millis()/60_000;
  if(windows.size()>=maxKeys)windows.values().removeIf(w->w.minute()<minute);
  if(windows.size()>=maxKeys&&!windows.containsKey(key))return false; // fail closed under key flood
  Window w=windows.get(key);
  if(w==null||w.minute()!=minute)w=new Window(minute,0);
  if(w.count()>=perMinute)return false;
  windows.put(key,new Window(minute,w.count()+1));return true;
 }
}
