package org.synqoria.insurance;

import java.net.URI;
import java.time.Duration;
import java.util.function.Supplier;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/**
 * Chooses the {@link BillingLedgerPort}. With {@code synqoria.insurance.billing-ledger.base-url} unset or blank the refusing
 * {@link BillingLedgerPort.Unavailable} is used. Only when a base URL is configured is {@link HttpBillingLedgerAdapter} registered.
 *
 * The bearer token is taken from the existing verified-session seam: a {@link BillingLedgerBearer} bean if a deployment supplies one
 * (for example a platform-issued service-principal token), otherwise the already-validated JWT of the request being served. M19 verifies
 * the token itself and needs {@code m19:read} (charge feed) and {@code m19:payer} (settlement); a token without them is answered 403 and
 * becomes {@code billing_ledger_unavailable}. This class mints and stores no credential.
 */
@Configuration(proxyBeanMethods=false)
public class BillingLedgerConfig{
 /** Optional deployment hook returning a platform-issued bearer token for the M19 ledger service principal. */
 @FunctionalInterface public interface BillingLedgerBearer extends Supplier<String>{}

 @Bean @ConditionalOnMissingBean(BillingLedgerPort.class)
 BillingLedgerPort billingLedger(@Value("${synqoria.insurance.billing-ledger.base-url:}")String baseUrl,
   @Value("${synqoria.insurance.billing-ledger.timeout-seconds:10}")int timeoutSeconds,
   ObjectProvider<BillingLedgerBearer> bearer){
  if(baseUrl==null||baseUrl.isBlank())return new BillingLedgerPort.Unavailable();
  validate(baseUrl.trim());
  BillingLedgerBearer custom=bearer.getIfAvailable();
  Supplier<String> token=custom!=null?custom:BillingLedgerConfig::sessionToken;
  return new HttpBillingLedgerAdapter(baseUrl.trim(),token,Duration.ofSeconds(Math.max(1,Math.min(timeoutSeconds,60))));
 }

 /** https only; plain http solely for loopback (local development and tests). */
 static void validate(String url){
  URI u;
  try{u=URI.create(url);}catch(IllegalArgumentException e){throw new IllegalStateException("m20_billing_ledger_url_invalid");}
  String host=u.getHost();
  boolean loop="127.0.0.1".equals(host)||"localhost".equals(host);
  if(host==null||u.getUserInfo()!=null||!("https".equals(u.getScheme())||("http".equals(u.getScheme())&&loop)))
   throw new IllegalStateException("m20_billing_ledger_url_invalid");
 }

 static String sessionToken(){
  Authentication a=SecurityContextHolder.getContext().getAuthentication();
  return a instanceof JwtAuthenticationToken j&&j.isAuthenticated()?j.getToken().getTokenValue():null;
 }
}
