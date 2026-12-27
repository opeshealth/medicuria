package org.medicuria.analyticsfeed;

import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import org.springframework.boot.Banner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.tomcat.servlet.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.boot.web.servlet.ServletRegistrationBean;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.support.GenericApplicationContext;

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
 private final Clock clock;private volatile Instant due;private final ConfigurableApplicationContext server;
 WorkerHealth(Clock clock,int port){
  this.clock=clock;this.due=clock.instant().plus(HUNG);
  server=port<0?null:serve(port);
 }
 /** Spring Boot with its web server and this one answer: nothing is scanned or configured by itself, so no data source, security or page of the service starts. */
 private ConfigurableApplicationContext serve(int port){
  var app=new SpringApplication(Host.class);
  app.setWebApplicationType(WebApplicationType.SERVLET);
  app.setBannerMode(Banner.Mode.OFF);
  app.setLogStartupInfo(false);
  app.setRegisterShutdownHook(false); // the worker ends as it did before
  app.setAddCommandLineProperties(false);
  app.setDefaultProperties(Map.of("logging.level.root","WARN")); // the log of a worker is read line by line
  app.addInitializers(c->{
   var beans=(GenericApplicationContext)c;
   beans.registerBean(TomcatServletWebServerFactory.class,()->new TomcatServletWebServerFactory(port));
   beans.registerBean("workerHealth",ServletRegistrationBean.class,()->new ServletRegistrationBean<>(new Answer(),"/health"));
  });
  return app.run();
 }
 /** Names the application to Spring; it holds nothing. */
 static final class Host{}
 private final class Answer extends HttpServlet{
  @Override protected void doGet(HttpServletRequest q,HttpServletResponse r){r.setStatus(alive()?200:503);}
 }
 /** Starts listening when the installation names a port. A wrong port stops the worker at its start. */
 static WorkerHealth start(String port){
  if(port==null||port.isBlank())return new WorkerHealth(Clock.systemUTC(),-1);
  if(!port.strip().matches("[0-9]{4,5}")||Integer.parseInt(port.strip())>65535)throw new IllegalStateException("worker_health_port_invalid");
  return new WorkerHealth(Clock.systemUTC(),Integer.parseInt(port.strip()));
 }
 /** A round, or one step of a long one, has ended; the next one starts after this wait. */
 void moved(Duration wait){due=clock.instant().plus(wait).plus(HUNG);}
 /** A round that could not read or write the worker's own records is not a finished one. When they stay out of reach for HUNG, the answer is 503. */
 void round(boolean stateKept,Duration wait){if(stateKept)moved(wait);}
 boolean alive(){return !clock.instant().isAfter(due);}
 int port(){return server==null?-1:((WebServerApplicationContext)server).getWebServer().getPort();}
 @Override public void close(){if(server!=null)server.close();}
}
