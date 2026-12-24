package org.medicuria.events.nutrition;

import java.io.*;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import org.medicuria.production.*;
import org.medicuria.safety.IssuedServiceToken;
import org.medicuria.safety.SafetyJson;
import org.medicuria.security.*;

/**
 * The HTTPS side of the delivery to the nutrition service (M26). {@link AllergyDelivery} and {@link ContextDelivery} call it: it asks the consent
 * service (M32) whether the data may leave, then sends it. It checks its own token before it sends; the receiving service checks signature and rights
 * again. Tokens never go to the log.
 */
public final class NutritionDeliveryHttp implements AllergyDelivery.Recipient, ContextDelivery.Recipient, AllergyNews.Recipient {
    private final AllergyDelivery.Scope scope;
    /** Either a stored token file or tokens this service asks from the issuer and renews itself. */
    interface WriterToken { String current() throws IOException; default void discard() {} }
    private final WriterToken writerToken;
    private final ConsentEvidencePort consent;
    private final HttpClient client;
    NutritionDeliveryHttp(AllergyDelivery.Scope scope, WriterToken writerToken, ConsentEvidencePort consent) {
        this.scope=scope;
        this.writerToken=writerToken;
        this.consent=consent;
        this.client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NEVER).build();
    }

    public static NutritionDeliveryHttp fromConfig(AllergyDelivery.Scope scope, Path token, Map<String,String> env) throws IOException {
        return new NutritionDeliveryHttp(scope,() -> {
            try (InputStream stream=Files.newInputStream(token)) {
                byte[] bytes=stream.readNBytes(8194);
                if (bytes.length>8193) throw new IOException("writer token too long");
                return new String(bytes,StandardCharsets.US_ASCII).strip();
            }
        },consent(scope,env));
    }
    public static NutritionDeliveryHttp fromConfig(AllergyDelivery.Scope scope, IssuedServiceToken tokens, Map<String,String> env) throws IOException {
        return new NutritionDeliveryHttp(scope,new WriterToken() {
            @Override public String current() throws IOException { return tokens.forFacility(scope.facility()); }
            @Override public void discard() { tokens.discard(scope.facility()); }
        },consent(scope,env));
    }

    static URI https(String value, boolean origin) {
        URI uri=URI.create(value);
        if (!"https".equals(uri.getScheme()) || uri.getHost()==null || uri.getUserInfo()!=null ||
            uri.getQuery()!=null || uri.getFragment()!=null || uri.getPort()>65535 ||
            (origin && !uri.getRawPath().isEmpty())) throw new IllegalArgumentException("invalid_https_authority");
        return uri;
    }
    /**
     * Builds the consent check from the settings. It refuses to start unless the addresses are those of this delivery and exactly one policy line names
     * the allergy feed and this receiver.
     */
    static ConsentEvidencePort consent(AllergyDelivery.Scope scope,Map<String,String> env) throws IOException {
        URI issuer=https(scope.issuer(),false);
        URI token=https(env.get("MEDICURIA_M32_TOKEN_ENDPOINT"),false);
        if (!scope.consentOrigin().equals(env.get("MEDICURIA_M32_BASE_URL")) ||
             !issuer.getAuthority().equals(token.getAuthority()) ||
             scope.origin().equals(scope.consentOrigin()) || scope.audience().equals(env.get("MEDICURIA_M32_AUDIENCE")))
            throw new IllegalArgumentException("recipient_authority_mismatch");
        https(scope.origin(),true);
        https(scope.consentOrigin(),true);
        List<String> lines=Files.readAllLines(Path.of(env.get("MEDICURIA_M32_POLICY_FILE"))).stream()
            .map(String::strip).filter(line -> !line.isEmpty() && !line.startsWith("#")).toList();
        if (lines.size()!=1) throw new IllegalArgumentException("consent_policy_scope");
        String[] parts=lines.getFirst().split("\\|",-1);
        if (parts.length!=4 || !"allergy:feed".equals(parts[0]) || !scope.recipient().equals(parts[2]))
            throw new IllegalArgumentException("consent_policy_scope");
        return new M32HttpConsentEvidencePort.Factory().create(env);
    }

    /** Only a clear and still valid yes counts; every other answer keeps the data here. */
    public boolean permitted(UUID patient,Instant now) {
        // Only the existing hospital M32 adapter consumes this identity and release decision.
        TrustedAccessContext context=new TrustedAccessContext(scope.tenant(),scope.facility(),scope.writer(),
            Set.of("allergy:feed"),Set.of(patient));
        return consent.evaluate(context,patient,"allergy:feed",now).filter(decision ->
            decision.consentOrLegalBasisVerified() && decision.purposeApproved() &&
            decision.validUntil()!=null && decision.validUntil().isAfter(Instant.now())).isPresent();
    }

    /** Checks the claims of the token here first, so that a wrong or expired token is never sent. */
    private String writer(Instant now) throws AllergyDelivery.Failure {
        try {
            String value=writerToken.current();
            var compact=OidcCompactEnvelope.parse(value).orElseThrow();
            Map<String,Object> claims=SafetyJson.parseObject(compact.payload());
            long t=now.getEpochSecond();
            Object audience=claims.get("aud");
            if (!(scope.audience().equals(audience) || List.of(scope.audience()).equals(audience)) ||
                !scope.issuer().equals(claims.get("iss")) || !scope.writer().toString().equals(claims.get("sub")) ||
                !scope.cell().toString().equals(claims.get("medicuria_cell")) ||
                !scope.facility().toString().equals(claims.get("medicuria_facility")) ||
                !List.of("m26:clinical_feed").equals(claims.get("medicuria_permissions")) ||
                !(claims.get("exp") instanceof Long exp) || exp<=t+5 || exp>t+IssuedServiceToken.MAX_SECONDS+30 ||
                !(claims.get("medicuria_grant_expires") instanceof Long grant) || grant<=t+5 || grant>t+900 ||
                (claims.containsKey("nbf") && (!(claims.get("nbf") instanceof Long nbf) || nbf>t)))
                throw new IllegalArgumentException();
            return value;
        } catch (IOException | RuntimeException e) { throw new AllergyDelivery.Failure(AllergyDelivery.Reason.WRITER_UNAVAILABLE); }
    }

    public void send(UUID patient,UUID key,long version,Map<String,Object> feed) throws AllergyDelivery.Failure {
        put(patient,"allergies","sourceVersion",key,version,feed);
    }
    /** The same list as before, read again today. The same consent decision and transport as the list itself. */
    @Override public void sendNews(UUID patient,UUID key,long version,Map<String,Object> news) throws AllergyDelivery.Failure {
        put(patient,"allergy-news","sourceVersion",key,version,news);
    }
    /** Patient label, ward, bed and admitted flag from M04. The same writer, consent decision and transport as the allergy feed. */
    @Override public void sendContext(UUID patient,UUID key,long version,Map<String,Object> context) throws AllergyDelivery.Failure {
        put(patient,"context","identityVersion",key,version,context);
    }
    /**
     * Sends one version. "Already applied" for the same key and version counts as delivered. A 401 throws the token away so that the next attempt reads
     * a new one.
     */
    private void put(UUID patient,String resource,String versionField,UUID key,long version,Map<String,Object> feed) throws AllergyDelivery.Failure {
        String credential=writer(Instant.now());
        URI endpoint=https(scope.origin(),true).resolve("/api/v1/nutrition/feed/patients/"+patient+"/"+resource);
        HttpRequest request=HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(5))
            .header("Authorization","Bearer "+credential).header("Idempotency-Key",key.toString())
            .header("Content-Type","application/json").header("Accept","application/json")
            .PUT(HttpRequest.BodyPublishers.ofString(SafetyJson.render(feed))).build();
        try {
            HttpResponse<byte[]> response=client.send(request,HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofByteArray(),16384));
            // Authentication and authorization refusals carry no JSON body.
            if (response.statusCode()==401) writerToken.discard();
            if (response.statusCode()==401 || response.statusCode()==403) throw new AllergyDelivery.Failure(AllergyDelivery.Reason.TARGET_REJECTED);
            Map<String,Object> body=SafetyJson.parseObject(response.body());
            if (response.statusCode()==200 && ("already_applied".equals(body.get("status")) ||
                ("applied".equals(body.get("status")) && Long.valueOf(version).equals(body.get(versionField))))) return;
            if (response.statusCode()==409 && "stale_source_version".equals(body.get("error")))
                throw new AllergyDelivery.Failure(AllergyDelivery.Reason.STALE_SOURCE_VERSION);
            throw new AllergyDelivery.Failure(AllergyDelivery.Reason.TARGET_REJECTED);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new AllergyDelivery.Failure(AllergyDelivery.Reason.TARGET_UNAVAILABLE);
        } catch (IOException | RuntimeException e) { throw new AllergyDelivery.Failure(AllergyDelivery.Reason.TARGET_UNAVAILABLE); }
    }
}
