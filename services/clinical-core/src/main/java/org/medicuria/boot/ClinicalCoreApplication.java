package org.medicuria.boot;

import com.sun.net.httpserver.HttpHandler;
import jakarta.servlet.ServletContext;
import jakarta.servlet.ServletException;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.apache.catalina.connector.Request;
import org.apache.catalina.connector.Response;
import org.apache.catalina.valves.ValveBase;
import org.apache.coyote.ActionCode;
import org.springframework.boot.Banner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.admin.SpringApplicationAdminJmxAutoConfiguration;
import org.springframework.boot.autoconfigure.aop.AopAutoConfiguration;
import org.springframework.boot.autoconfigure.availability.ApplicationAvailabilityAutoConfiguration;
import org.springframework.boot.autoconfigure.context.MessageSourceAutoConfiguration;
import org.springframework.boot.autoconfigure.info.ProjectInfoAutoConfiguration;
import org.springframework.boot.autoconfigure.jmx.JmxAutoConfiguration;
import org.springframework.boot.autoconfigure.ssl.SslAutoConfiguration;
import org.springframework.boot.autoconfigure.task.TaskExecutionAutoConfiguration;
import org.springframework.boot.autoconfigure.task.TaskSchedulingAutoConfiguration;
import org.springframework.boot.http.converter.autoconfigure.HttpMessageConvertersAutoConfiguration;
import org.springframework.boot.jackson.autoconfigure.JacksonAutoConfiguration;
import org.springframework.boot.servlet.autoconfigure.HttpEncodingAutoConfiguration;
import org.springframework.boot.servlet.autoconfigure.MultipartAutoConfiguration;
import org.springframework.boot.tomcat.servlet.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.WebServerFactoryCustomizer;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.boot.web.servlet.ServletContextInitializer;
import org.springframework.boot.web.servlet.ServletRegistrationBean;
import org.springframework.boot.webmvc.autoconfigure.DispatcherServletAutoConfiguration;
import org.springframework.boot.webmvc.autoconfigure.WebMvcAutoConfiguration;
import org.springframework.boot.webmvc.autoconfigure.WebMvcObservationAutoConfiguration;
import org.springframework.boot.webmvc.autoconfigure.error.ErrorMvcAutoConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.support.GenericApplicationContext;
import org.springframework.core.env.MapPropertySource;
import org.springframework.web.context.WebApplicationContext;

/**
 * clinical-core on the Spring Boot runtime (stage 1 of docs/engineering/clinical-core-spring-boot-migration.md). Spring Boot supplies the web server and the
 * process lifecycle only: the router and every handler behind it are the objects the existing assembly built, and they answer every request through
 * {@link LegacyHandlerServlet}. No Spring filter, error page, security chain or data source is created.
 *
 * <p>Since 2026-12-19 (ADR-clinical-core-spring-mvc-2026-12-19) a Spring MVC dispatcher ({@link ClinicalMvc}) runs beside the legacy servlet. It has no URL
 * mapping: the legacy servlet hands it the paths of the endpoints ported to controllers, and keeps every other path. Paths move to MVC one by one.
 *
 * <p>The assembly runs first, in {@code ProductionCompositionRoot.run}: a start-up refusal still exits 78 before Spring starts and before any port is opened.
 * This is the only web server of the service. The JDK HTTP server it replaced was removed on 2026-12-12, after the signed-in triage to consultation
 * journey passed on both.
 */
@SpringBootApplication
public class ClinicalCoreApplication {
 /**
  * Process setting kept from the time the service had two web servers: unset or {@code spring}. Any other value refuses to start, {@code jdk} included,
  * so a deployment that still asks for the removed server is told so instead of silently getting another one.
  */
 public static final String RUNTIME_SETTING="MEDICURIA_CLINICAL_RUNTIME";

 /**
  * Auto-configurations switched off for this service: Spring MVC's own dispatcher and configuration (the dispatcher here is built by {@link ClinicalMvc}) and its error pages, filters that would read or mark a request before the handlers do, and
  * machinery nothing here uses. What stays is the embedded Tomcat, settings binding and the shutdown lifecycle.
  */
 private static final String EXCLUDED=Stream.of(
   DispatcherServletAutoConfiguration.class,WebMvcAutoConfiguration.class,WebMvcObservationAutoConfiguration.class,ErrorMvcAutoConfiguration.class,
   HttpEncodingAutoConfiguration.class,MultipartAutoConfiguration.class,HttpMessageConvertersAutoConfiguration.class,JacksonAutoConfiguration.class,
   TaskExecutionAutoConfiguration.class,TaskSchedulingAutoConfiguration.class,AopAutoConfiguration.class,MessageSourceAutoConfiguration.class,
   SpringApplicationAdminJmxAutoConfiguration.class,JmxAutoConfiguration.class,ProjectInfoAutoConfiguration.class,SslAutoConfiguration.class,
   ApplicationAvailabilityAutoConfiguration.class).map(Class::getName).collect(Collectors.joining(","));

 /** Process entry point on the Spring Boot runtime. Exits 78 with a stable refusal code unless every gate passes. */
 public static void main(String[] args)throws Exception{org.medicuria.production.ProductionCompositionRoot.run("spring");}

 /** @return true for {@code spring} or an unset value; false for anything else (the caller refuses to start) */
 public static boolean runtimeAccepted(String setting){
  String value=setting==null?"":setting.strip();
  return value.isEmpty()||value.equals("spring");
 }

 /** A started host. Closing it stops the web server, then the outbox relays started with it. */
 public record Listening(int port,ConfigurableApplicationContext context) implements AutoCloseable {
  @Override public void close(){try{context.close();}finally{org.medicuria.events.ClinicalOutboxRunner.stopAll();}}
 }

 /**
  * Starts Spring Boot around an already assembled router and returns once the port is open.
  *
  * <p>The address, port, thread count and shutdown mode are the values the calling start-up class validated; they are placed ahead of every other settings
  * source, so no environment variable, system property or file can move the bind address away from the validated one. Everything else is pinned in
  * this method. Command-line arguments are not read.
  *
  * @param application the class carrying {@link SpringBootApplication}
  * @param router the one handler that answers every request
  * @param shutdownGraceSeconds how long in-flight requests may finish at shutdown; 0 stops at once
  */
 public static Listening serve(Class<?> application,HttpHandler router,String bindHost,int port,int threads,int shutdownGraceSeconds){
  return serve(application,router,ClinicalMvc.Ported.none(),bindHost,port,threads,shutdownGraceSeconds);
 }

 /**
  * As {@link #serve(Class,HttpHandler,String,int,int,int)}, with the endpoints served by Spring MVC.
  *
  * @param ported the controllers MVC serves and the raw paths they own; every other path goes to {@code router}
  */
 public static Listening serve(Class<?> application,HttpHandler router,ClinicalMvc.Ported ported,String bindHost,int port,int threads,int shutdownGraceSeconds){
  Objects.requireNonNull(application);Objects.requireNonNull(router);Objects.requireNonNull(ported);Objects.requireNonNull(bindHost);
  Map<String,Object> fixed=new LinkedHashMap<>();
  fixed.put("server.address",bindHost);
  fixed.put("server.port",port);
  fixed.put("server.tomcat.threads.max",threads);
  fixed.put("server.shutdown",shutdownGraceSeconds>0?"graceful":"immediate");
  fixed.put("spring.lifecycle.timeout-per-shutdown-phase",Math.max(shutdownGraceSeconds,1)+"s");
  // Forwarded headers stay request headers for the handlers to judge; without this Spring Boot rewrites them when it detects a cloud platform.
  fixed.put("server.forward-headers-strategy","none");
  fixed.put("server.servlet.context-path","");
  // The settings below keep Tomcat behaving as the JDK server does for the handlers. They are set here, not in an application.yml at the root of the
  // classpath: this jar is put on the classpath of other Spring applications in tests, and a root application.yml would be read by them.
  // A valid bearer token may be 8,192 characters (BearerAdmission); Tomcat's default of 8 KB for the request line and all headers would refuse it.
  fixed.put("server.max-http-request-header-size","16KB");
  // Accept queue, as HttpServer.create(address, 128) in ProductionCompositionRoot.
  fixed.put("server.tomcat.accept-count",128);
  // The JDK server keeps an idle connection for 30 seconds and does not limit the number of requests on one connection.
  fixed.put("server.tomcat.keep-alive-timeout","30s");
  fixed.put("server.tomcat.max-keep-alive-requests",-1);
  fixed.put("spring.application.name","medicuria-clinical-core");
  // No Spring error page exists in this service; Tomcat's own page for a request it refuses carries no report or stack trace.
  fixed.put("spring.web.error.include-stacktrace","never");
  fixed.put("spring.web.error.include-message","never");
  fixed.put("spring.autoconfigure.exclude",EXCLUDED);
  SpringApplication spring=new SpringApplication(application);
  spring.setWebApplicationType(WebApplicationType.SERVLET);
  spring.setBannerMode(Banner.Mode.OFF);
  spring.setAddCommandLineProperties(false);
  // Read when the logging system starts, which is before the initializer below runs.
  spring.setDefaultProperties(Map.of("logging.config","classpath:"+org.medicuria.persistence.PooledDataSource.LOGGING_RESOURCE));
  spring.addInitializers(context->{
   context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("medicuria-clinical-host",fixed));
   GenericApplicationContext beans=(GenericApplicationContext)context;
   int n=0;
   for(Object controller:ported.controllers())registerController(beans,"clinicalEndpoint"+(n++),controller);
   beans.registerBean("clinicalRequestMappings",ClinicalMvc.Mappings.class,ClinicalMvc.Mappings::new);
   beans.registerBean("clinicalMvcErrors",ClinicalMvc.Errors.class,ClinicalMvc.Errors::new);
   ClinicalMvc.Dispatcher mvc=new ClinicalMvc.Dispatcher((WebApplicationContext)context,ported.responseHeaders());
   beans.registerBean("clinicalMvcServletInitializer",ServletContextInitializer.class,()->servlets->{
    // Registered without a URL mapping: the container starts and stops it, and only the legacy servlet sends it requests.
    var dynamic=servlets.addServlet(ClinicalMvc.SERVLET_NAME,mvc);
    dynamic.setLoadOnStartup(1);
   });
   beans.registerBean("legacyHandlerServlet",ServletRegistrationBean.class,()->registration(router,ported,mvc));
   beans.registerBean("clinicalTomcatHost",TomcatHost.class,TomcatHost::new);
  });
  ConfigurableApplicationContext context=spring.run();
  try{
   requireOnlyTheLegacyServlet(((WebApplicationContext)context).getServletContext());
   return new Listening(((WebServerApplicationContext)context).getWebServer().getPort(),context);
  }catch(RuntimeException e){context.close();throw e;}
 }

 @SuppressWarnings("unchecked")
 private static <T> void registerController(GenericApplicationContext beans,String name,T controller){
  beans.registerBean(name,(Class<T>)controller.getClass(),()->controller);
 }

 private static ServletRegistrationBean<LegacyHandlerServlet> registration(HttpHandler router,ClinicalMvc.Ported ported,ClinicalMvc.Dispatcher mvc){
  ServletRegistrationBean<LegacyHandlerServlet> registration=new ServletRegistrationBean<>(new LegacyHandlerServlet(router,ported.owns(),mvc),"/*");
  registration.setName(SERVLET_NAME);
  registration.setLoadOnStartup(1);
  return registration;
 }
 private static final String SERVLET_NAME="legacyHandlerServlet";

 /**
  * R1 of the migration plan: nothing but the adapter and the Spring MVC dispatcher it hands ported paths to may answer or touch a request. A new
  * dependency that adds a servlet or a filter stops the start-up here.
  * One filter is tolerated: Tomcat's WebSocket filter, which Spring Boot's Tomcat module installs whenever the starter's WebSocket jar is present. No
  * endpoint is registered here, and without one that filter hands every request on unchanged.
  */
 private static void requireOnlyTheLegacyServlet(ServletContext servlets){
  Set<String> registered=servlets.getServletRegistrations().keySet();
  List<String> filters=servlets.getFilterRegistrations().values().stream().map(filter->String.valueOf(filter.getClassName()))
   .filter(name->!name.equals(WEBSOCKET_FILTER)).sorted().toList();
  if(!filters.isEmpty()||!registered.equals(Set.of(SERVLET_NAME,ClinicalMvc.SERVLET_NAME)))
   throw new IllegalStateException("clinical-core Spring host must serve only "+SERVLET_NAME+" and "+ClinicalMvc.SERVLET_NAME+"; found servlets "+registered+" and filters "+filters);
  // The dispatcher has no URL mapping of its own: every request reaches it through the legacy servlet.
  if(!servlets.getServletRegistration(ClinicalMvc.SERVLET_NAME).getMappings().isEmpty())
   throw new IllegalStateException(ClinicalMvc.SERVLET_NAME+" must have no URL mapping");
 }
 private static final String WEBSOCKET_FILTER="org.apache.tomcat.websocket.server.WsFilter";

 /** Tomcat settings that have no Spring Boot property. */
 static final class TomcatHost implements WebServerFactoryCustomizer<TomcatServletWebServerFactory> {
  @Override public void customize(TomcatServletWebServerFactory factory){
   factory.addConnectorCustomizers(connector->{
    // Tomcat answers TRACE itself (405) unless told otherwise; the JDK server gives it to the handler, which decides 404 or 405. Nothing here echoes a request.
    connector.setAllowTrace(true);
    // The JDK server takes 200 header lines per request, Tomcat 100 unless told otherwise.
    connector.setProperty("maxHeaderCount","200");
   });
   factory.addEngineValves(new ConnectionValve());
  }
 }

 /** Gives every request its {@link LegacyHandlerServlet.Connection}. An engine valve, so it is in place before, and acts after, Tomcat's own error reporting. */
 static final class ConnectionValve extends ValveBase {
  ConnectionValve(){super(true);}
  /** Gives the request a way to drop its connection, as the JDK server does, so that a failed answer is never mistaken for a complete one. */
  @Override public void invoke(Request request,Response response)throws IOException,ServletException{
   TomcatConnection connection=new TomcatConnection(response);
   request.setAttribute(LegacyHandlerServlet.CONNECTION,connection);
   try{getNext().invoke(request,response);}
   // Tomcat's error reporting lifts the suspension on its way out; put it back so that nothing is committed when the request ends.
   finally{if(connection.dropped)response.setSuspended(true);}
  }
 }

 private static final class TomcatConnection implements LegacyHandlerServlet.Connection {
  private final Response response;
  private boolean dropped;
  TomcatConnection(Response response){this.response=response;}
  // Written straight into the header block: Tomcat sends it untouched as long as no content type is set through the servlet API.
  @Override public void contentType(String value){response.getCoyoteResponse().getMimeHeaders().setValue("Content-Type").setString(value);}
  // Stops all further output, including Tomcat's error page, then closes the socket when the request ends. Anything still buffered is discarded.
  @Override public void drop(){
   dropped=true;
   response.setSuspended(true);
   response.getCoyoteResponse().action(ActionCode.CLOSE_NOW,null);
  }
 }
}
