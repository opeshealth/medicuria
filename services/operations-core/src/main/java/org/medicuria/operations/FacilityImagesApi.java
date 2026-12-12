package org.medicuria.operations;

import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * M29 print images of the hospital (logo, seal, watermark). Cell and facility come from the verified token, never from the request.
 *   GET  /api/v1/operations/M29/facility-images                 kinds with version, media type, digest and size; any signed-in member
 *   GET  /api/v1/operations/M29/facility-images/{kind}          the image bytes with their media type and digest; any signed-in member
 *   PUT  /api/v1/operations/M29/facility-images/{kind}          {expectedVersion,commandId,reason,mediaType,contentBase64}, m29:settings_manage
 *   POST /api/v1/operations/M29/facility-images/{kind}/removal  {expectedVersion,commandId,reason}, m29:settings_manage
 * Images are served as stored bytes of a sniffed PNG or JPEG only, with nosniff and a sandboxing content security policy.
 */
@RestController
@RequestMapping("/api/v1/operations/M29/facility-images")
public final class FacilityImagesApi {
 private final WorkforceAdmission admission;private final FacilityImages images;
 public FacilityImagesApi(WorkforceAdmission admission,FacilityImages images){this.admission=admission;this.images=images;}
 @GetMapping
 public ResponseEntity<List<FacilityImages.Meta>> list(@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().header("Cache-Control","no-store").body(images.list(FacilityMembership.fromVerifiedJwt(jwt)));
 }
 @GetMapping("/{kind}")
 public ResponseEntity<byte[]> image(@PathVariable String kind,@AuthenticationPrincipal Jwt jwt){
  var image=images.read(FacilityMembership.fromVerifiedJwt(jwt),kind);
  return ResponseEntity.ok().header("Content-Type",image.mediaType()).header("ETag","\""+image.sha256()+"\"")
   .header("X-Content-Sha256",image.sha256()).header("Cache-Control","private, no-cache").header("X-Content-Type-Options","nosniff")
   .header("Content-Security-Policy","default-src 'none'; sandbox").header("Content-Disposition","inline").body(image.content());
 }
 @PutMapping("/{kind}")
 public List<FacilityImages.Meta> replace(@PathVariable String kind,@RequestBody FacilityImages.Upload body,@AuthenticationPrincipal Jwt jwt){
  return images.replace(admission.requireAuthoritativeGrant(jwt),kind,body);
 }
 @PostMapping("/{kind}/removal")
 public List<FacilityImages.Meta> remove(@PathVariable String kind,@RequestBody FacilityImages.Removal body,@AuthenticationPrincipal Jwt jwt){
  return images.remove(admission.requireAuthoritativeGrant(jwt),kind,body);
 }
}
