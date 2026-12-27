package org.medicuria.signin;

import java.util.Map;
import org.springframework.boot.Banner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.autoconfigure.admin.SpringApplicationAdminJmxAutoConfiguration;
import org.springframework.boot.autoconfigure.jmx.JmxAutoConfiguration;
import org.springframework.boot.autoconfigure.task.TaskExecutionAutoConfiguration;
import org.springframework.boot.autoconfigure.task.TaskSchedulingAutoConfiguration;
import org.springframework.boot.servlet.autoconfigure.HttpEncodingAutoConfiguration;
import org.springframework.boot.servlet.autoconfigure.MultipartAutoConfiguration;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.boot.webmvc.autoconfigure.error.ErrorMvcAutoConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.context.support.GenericApplicationContext;
import org.springframework.core.env.MapPropertySource;

/**
 * The staff sign-in pages on Spring Boot: embedded Tomcat and Spring MVC, with SignInController as the only handler. The SignInServer the
 * start-up built (store, settings, clock) is handed in as a bean, so nothing here reads settings of its own.
 *
 * <p>Switched off: multipart parsing and the request character-encoding filter (the pages read their own form bodies, at most 8 KiB),
 * the error pages (every failure is answered by SignInServer.serve), and JMX and task pools nothing here uses.
 */
@SpringBootConfiguration
@EnableAutoConfiguration(exclude = {MultipartAutoConfiguration.class, HttpEncodingAutoConfiguration.class, ErrorMvcAutoConfiguration.class,
    JmxAutoConfiguration.class, SpringApplicationAdminJmxAutoConfiguration.class, TaskExecutionAutoConfiguration.class, TaskSchedulingAutoConfiguration.class})
@Import({SignInController.class, EmergencyAccessOverviewController.class, StaffAdminController.class, StaffAccountController.class, StaffAccessController.class,
    AdminSettingsController.class, LeavingAccessController.class, ApprovedAccountController.class, SessionController.class, ModuleSwitchController.class})
public class SignInApplication implements org.springframework.web.servlet.config.annotation.WebMvcConfigurer {
  private final SignInServer server;
  SignInApplication(SignInServer server) { this.server = server; }
  /** Staff administration needs the acting person's own token (StaffTokenGate). */
  @Override public void addInterceptors(org.springframework.web.servlet.config.annotation.InterceptorRegistry registry) {
    registry.addInterceptor(new StaffTokenGate(server::backChannelCaller, server::cell, server.staffTokens()));
  }
  /**
   * Starts the web server for these pages on host:port (0 for any free port). The values here win over any SERVER_* or spring.* setting in the
   * environment: the service's own settings (MEDICURIA_SIGNIN_*) are the only ones that apply. 64 request threads,
   * because an answer slowed after wrong tries holds one for up to five seconds; SecretHasher keeps the hashing at eight at once.
   */
  static ConfigurableApplicationContext start(SignInServer server, String host, int port) {
    var app = new SpringApplication(SignInApplication.class);
    app.setBannerMode(Banner.Mode.OFF);
    app.setWebApplicationType(WebApplicationType.SERVLET);
    app.addInitializers(context -> {
      ((GenericApplicationContext) context).registerBean(SignInServer.class, () -> server);
      context.getEnvironment().getPropertySources().addFirst(new MapPropertySource("staff-signin", Map.of(
          "server.address", host,
          "server.port", String.valueOf(port),
          "server.tomcat.threads.max", "64",
          "server.tomcat.threads.min-spare", "2",
          "server.tomcat.accept-count", "64",
          // The acting person's token carries their rights, up to 512 of them: more than the usual 8 KB.
          "server.max-http-request-header-size", "32KB",
          "server.forward-headers-strategy", "none",
          "spring.web.resources.add-mappings", "false",
          "spring.main.log-startup-info", "false")));
    });
    return app.run();
  }

  /** The port the web server listens on. */
  static int port(ConfigurableApplicationContext context) {
    return ((WebServerApplicationContext) context).getWebServer().getPort();
  }
}
