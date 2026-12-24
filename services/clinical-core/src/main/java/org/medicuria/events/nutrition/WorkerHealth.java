package org.medicuria.events.nutrition;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.Executors;

/**
 * Says over HTTP whether this worker still finishes its rounds: 200 while it does, 503 once it hangs. A worker has no page and no port of its own, so
 * until now nobody could tell one that hangs from one that has nothing to do. The answer is about the worker only, never about what it carries: a
 * record that has to wait (for a consent, or for a service that is away) is a finished round.
 */
final class WorkerHealth implements AutoCloseable{
 /** Install setting; without it nothing listens and the worker runs as before. */
 static final String PORT="MEDICURIA_WORKER_HEALTH_PORT";
 /** Longer than any honest round, also one in which every call runs into its time limit. */
 static final Duration HUNG=Duration.ofMinutes(15);
 private final Clock clock;private volatile Instant due;private final HttpServer server;
 WorkerHealth(Clock clock,int port)throws IOException{
  this.clock=clock;this.due=clock.instant().plus(HUNG);
  if(port<0){server=null;return;}
  server=HttpServer.create(new InetSocketAddress(port),0);
  server.createContext("/health",x->{try(x){x.sendResponseHeaders(alive()?200:503,-1);}});
  server.setExecutor(Executors.newSingleThreadExecutor(r->{Thread t=new Thread(r,"worker-health");t.setDaemon(true);return t;}));
  server.start();
 }
 /** Starts listening when the installation names a port. A wrong port stops the worker at its start. */
 static WorkerHealth start(String port)throws IOException{
  if(port==null||port.isBlank())return new WorkerHealth(Clock.systemUTC(),-1);
  if(!port.strip().matches("[0-9]{4,5}")||Integer.parseInt(port.strip())>65535)throw new IllegalStateException("worker_health_port_invalid");
  return new WorkerHealth(Clock.systemUTC(),Integer.parseInt(port.strip()));
 }
 /** A round, or one step of a long one, has ended; the next one starts after this wait. */
 void moved(Duration wait){due=clock.instant().plus(wait).plus(HUNG);}
 boolean alive(){return !clock.instant().isAfter(due);}
 int port(){return server==null?-1:server.getAddress().getPort();}
 @Override public void close(){if(server!=null)server.stop(0);}
}
