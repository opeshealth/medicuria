package org.medicuria.analytics;

import static org.junit.jupiter.api.Assertions.*;

import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.medicuria.analytics.domain.Domain.Actor;
import org.medicuria.analytics.domain.Domain.Perm;

/** The token decoder refuses a token from an unknown signer, a wrong issuer or a wrong audience. Needs no database. */
class SignedTokenTest {
 static final String ISSUER="https://issuer.example";
 static final String AUDIENCE="medicuria-analytics";

 private static String token(KeyPair signer,String issuer,String audience,Instant now)throws Exception{
  return token(signer,issuer,audience,now,new Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(Perm.READ_OPERATIONS)));
 }

 static String token(KeyPair signer,String issuer,String audience,Instant now,Actor actor)throws Exception{
  JWTClaimsSet claims=new JWTClaimsSet.Builder().issuer(issuer).audience(audience)
   .subject(actor.id().toString()).issueTime(Date.from(now.minusSeconds(5)))
   .expirationTime(Date.from(now.plusSeconds(300)))
   .claim("medicuria_cell",actor.cell().toString())
   .claim("medicuria_facility",actor.facility().toString())
   .claim("medicuria_permissions",List.copyOf(actor.grants()))
   .claim("medicuria_grant_expires",now.plusSeconds(120).getEpochSecond())
   .build();
  SignedJWT jwt=new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).type(JOSEObjectType.JWT).build(),claims);
  jwt.sign(new RSASSASigner(signer.getPrivate()));
  return jwt.serialize();
 }

 @Test void decoderRejectsUnknownSignerWrongIssuerAndWrongAudience()throws Exception{
  KeyPairGenerator generator=KeyPairGenerator.getInstance("RSA");
  generator.initialize(2048);
  KeyPair trusted=generator.generateKeyPair(),untrusted=generator.generateKeyPair();
  NimbusJwtDecoder decoder=NimbusJwtDecoder.withPublicKey((RSAPublicKey)trusted.getPublic()).build();
  decoder.setJwtValidator(Platform.Security.validators(ISSUER,AUDIENCE));
  Instant now=Instant.now();

  assertTrue(Platform.actorFrom(decoder.decode(token(trusted,ISSUER,AUDIENCE,now)),now).has(Perm.READ_OPERATIONS));
  assertThrows(JwtException.class,()->decoder.decode(token(untrusted,ISSUER,AUDIENCE,now)));
  assertThrows(JwtException.class,()->decoder.decode(token(trusted,"https://wrong.example",AUDIENCE,now)));
  assertThrows(JwtException.class,()->decoder.decode(token(trusted,ISSUER,"other-service",now)));
 }
}
