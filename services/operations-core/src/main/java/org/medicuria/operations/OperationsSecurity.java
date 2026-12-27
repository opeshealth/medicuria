package org.medicuria.operations;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;

/** Never accept a caller-provided facility header, arbitrary JWT issuer or bearer payload. */
@Configuration(proxyBeanMethods=false)
@EnableWebSecurity
public class OperationsSecurity {
 /**
  * Every address needs a valid token except the ones listed here. Provider callbacks prove themselves with a signature over the body, and the
  * public addresses give no patient data.
  */
 @Bean
 SecurityFilterChain operationsChain(HttpSecurity http)throws Exception{
  http.csrf(AbstractHttpConfigurer::disable)
      .sessionManagement(s->s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
      .authorizeHttpRequests(a->a
       // M37 provider callbacks authenticate by HMAC over the raw body (NotificationDeliveryApi), not by JWT
       .requestMatchers("/api/v1/operations/provider-callbacks/M37/*/*/*").permitAll()
       .requestMatchers("/api/v1/operations/provider-callbacks/M25/*/*/*").permitAll()
       // Public check of a printed paper (QR in the letterhead footer): valid or not, no patient data (PrintReleaseApi)
       .requestMatchers(org.springframework.http.HttpMethod.GET,"/api/v1/operations/public/print-verification/*/*/*").permitAll()
       // Public hospital identity for the letterhead of public blank forms: name, city, address, phone, e-mail, seal of the deployment facility (PublicHospitalIdentityApi)
       .requestMatchers(org.springframework.http.HttpMethod.GET,"/api/v1/operations/public/hospital-identity").permitAll()
       .anyRequest().authenticated())
      .oauth2ResourceServer(o->o.jwt(Customizer.withDefaults()))
      // Sign-in keys that could not be read say nothing about the person: 503, and the page asks again. Without this the fault ends as 401, "signed out".
      .addFilterBefore((q,r,next)->{
       try{next.doFilter(q,r);}
       catch(org.springframework.security.authentication.AuthenticationServiceException e){
        var a=(jakarta.servlet.http.HttpServletResponse)r;a.setStatus(503);a.setHeader("Cache-Control","no-store");a.setContentType("application/json");
        a.getWriter().write("{\"error\":\"identity_unavailable\"}");
       }
      },org.springframework.security.web.authentication.logout.LogoutFilter.class);
  return http.build();
 }
 /** Reads tokens of the configured issuer only, and only those made for this service. The service does not start without a valid https issuer. */
 @Bean
 JwtDecoder operationsJwtDecoder(@Value("${medicuria.ops.issuer}")String issuer,
                                 @Value("${medicuria.ops.audience}")String audience){
  if(!issuer.startsWith("https://")||issuer.length()>512||audience.isBlank()||audience.length()>180)
   throw new IllegalStateException("operations_oidc_not_configured");
  JwtDecoder delegate=JwtDecoders.fromIssuerLocation(issuer);
  if(!(delegate instanceof NimbusJwtDecoder decoder))
   throw new IllegalStateException("operations_oidc_decoder_unavailable");
  OAuth2TokenValidator<Jwt> audienceCheck=jwt->jwt.getAudience()!=null&&jwt.getAudience().contains(audience)
   ?OAuth2TokenValidatorResult.success()
   :OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token","invalid_audience",null));
  decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
   JwtValidators.createDefaultWithIssuer(issuer),audienceCheck));
  return decoder;
 }
}
