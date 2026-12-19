package org.medicuria.signin;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * The sign-in pages' addresses. Each one hands its request to a step of SignInServer, which writes the whole response (status, security
 * headers, cookie, body). Steps that check a secret go through the per-address attempt limit. Any other address or method answers 404.
 */
@Controller
class SignInController {
  private final SignInServer server;

  SignInController(SignInServer server) { this.server = server; }

  @GetMapping("/start")
  void start(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server::start); }

  @PostMapping("/signin")
  void signIn(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server.limited(server::signIn)); }

  @PostMapping("/signin/first")
  void setFirst(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server.limited(server::setFirst)); }

  @PostMapping("/signin/pin")
  void setPin(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server.limited(server::setPin)); }

  @GetMapping("/change-pin")
  void changePinForm(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server::changePinForm); }

  @PostMapping("/change-pin")
  void changePin(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server.limited(server::changePin)); }

  @GetMapping("/recover")
  void recoverForm(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server::recoverForm); }

  @PostMapping("/recover")
  void recoverStart(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server.limited(server::recoverStart)); }

  @PostMapping("/recover/code")
  void recoverCode(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server.limited(server::recoverCode)); }

  @PostMapping("/internal/recovery-code")
  void issueRecoveryCode(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server::issueRecoveryCode); }

  @PostMapping("/internal/redeem")
  void redeem(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server::redeem); }

  @PostMapping("/internal/unlock")
  void unlock(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server::unlock); }

  @PostMapping("/internal/step-up")
  void stepUp(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server::stepUp); }

  @GetMapping("/internal/screen-lock-settings")
  void screenLockSettings(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server::screenLockSettings); }

  @GetMapping("/internal/sessions-valid-after")
  void sessionsValidAfter(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server::sessionsValidAfter); }
  @GetMapping("/internal/sign-ins")
  void signIns(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server::signIns); }

  @GetMapping("/healthz")
  void health(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server::health); }

  @RequestMapping("/**")
  void other(HttpServletRequest q, HttpServletResponse r) throws IOException { server.serve(q, r, server::notFound); }
}
