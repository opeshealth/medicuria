package org.medicuria.events;

import java.lang.reflect.Method;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Semaphore;

/**
 * One LISTEN connection per process on the channel the V1143 trigger notifies when a clinical_outbox row is inserted (payload: the aggregate type).
 * Each subscribed runner is woken when a row of one of its types commits, so it no longer has to poll often to stay prompt. A hint only: the runners
 * keep polling, so a lost or late notification never loses an event. When the PostgreSQL driver cannot listen, the listener logs once and stops,
 * and the runners fall back to polling alone. After a dropped connection it reconnects and wakes every runner, in case a notification was missed.
 */
public final class OutboxWakeup {
 public static final String CHANNEL="medicuria_clinical_outbox";
 private static final System.Logger LOG=System.getLogger("org.medicuria.events");
 private static final int WAIT_MS=10_000,RECONNECT_MS=5_000;
 private static OutboxWakeup shared;
 private record Subscriber(Set<String> types,Semaphore wake){}
 private final CopyOnWriteArrayList<Subscriber> subscribers=new CopyOnWriteArrayList<>();
 private final ClinicalOutboxDispatcher.Connections connections;

 private OutboxWakeup(ClinicalOutboxDispatcher.Connections connections){this.connections=Objects.requireNonNull(connections);}

 /** The process-wide listener, started on first use with the first caller's dispatcher connections (every outbox runner of a process uses the same database). */
 static synchronized OutboxWakeup shared(ClinicalOutboxDispatcher.Connections connections){
  if(shared==null){
   shared=new OutboxWakeup(connections);
   Thread t=new Thread(shared::listen,"clinical-outbox-wakeup");t.setDaemon(true);t.start();
  }
  return shared;
 }

 /** Releases {@code wake} whenever an event of one of {@code types} commits. Closing the result unsubscribes. */
 AutoCloseable subscribe(Set<String> types,Semaphore wake){
  var s=new Subscriber(Set.copyOf(types),Objects.requireNonNull(wake));
  subscribers.add(s);
  return ()->subscribers.remove(s);
 }

 private void wake(String type){for(var s:subscribers)if(type==null||s.types().contains(type))s.wake().release();}

 /** Waits for the database to announce new events. The driver class is reached by reflection so that the driver does not become a compile-time dependency. */
 private void listen(){
  final Class<?> pgConnection;final Method getNotifications,getParameter;
  try{
   pgConnection=Class.forName("org.postgresql.PGConnection");
   getNotifications=pgConnection.getMethod("getNotifications",int.class);
   getParameter=Class.forName("org.postgresql.PGNotification").getMethod("getParameter");
  }catch(ReflectiveOperationException|LinkageError e){
   LOG.log(System.Logger.Level.WARNING,"The PostgreSQL driver cannot listen for outbox notifications; outbox relays poll only");
   return;
  }
  boolean first=true;
  while(!Thread.currentThread().isInterrupted()){
   try(Connection c=connections.open()){
    c.setAutoCommit(true);
    try(Statement s=c.createStatement()){s.execute("LISTEN "+CHANNEL);}
    if(!c.isWrapperFor(pgConnection)){LOG.log(System.Logger.Level.WARNING,"The outbox connection is not a PostgreSQL driver connection; outbox relays poll only");return;}
    Object pg=c.unwrap(pgConnection);
    if(!first)wake(null);
    first=false;
    while(!Thread.currentThread().isInterrupted()){
     Object[] found=(Object[])getNotifications.invoke(pg,WAIT_MS);
     if(found==null)continue;
     for(Object n:found)wake((String)getParameter.invoke(n));
    }
   }catch(SQLException|ReflectiveOperationException|RuntimeException e){
    LOG.log(System.Logger.Level.WARNING,"Outbox wake-up listener lost its connection; relays keep polling and it reconnects ("+e.getClass().getSimpleName()+")");
   }
   try{Thread.sleep(RECONNECT_MS);}catch(InterruptedException e){return;}
  }
 }
}
