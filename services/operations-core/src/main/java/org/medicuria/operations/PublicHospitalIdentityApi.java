package org.medicuria.operations;

import java.time.Duration;
import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M29 public hospital identity (contract: contracts/openapi/medicuria-m29-public-hospital-identity-v1.yaml). No sign-in: the letterhead of
 * the public blank forms. Only name, city, address, telephone, e-mail, default language and the hospital's own seal of the DEPLOYMENT's facility, which comes
 * from server configuration, never from the request. Everything else in the profile stays behind sign-in (FacilityDisplayApi).
 * With them come the values that public pages follow: page size, address of the staff app and the hospital's own privacy notice.
 */
@RestController
public final class PublicHospitalIdentityApi {
 public record Identity(boolean configured,String hospitalName,String city,String address,String phone,String email,String sealMediaType,String sealBase64,String defaultLanguage,
  FacilitySettings.HospitalDisplay display){
  /** No saved profile: no name and no address, but the display values are still told. */
  static Identity none(FacilitySettings.HospitalDisplay display){return new Identity(false,null,null,null,null,null,null,null,null,display);}
 }
 /** Placeholder actor for the RLS scope of an anonymous read: never written anywhere, the profile read checks no permission. */
 static final UUID PUBLIC_READER=new UUID(0L,0L);
 private final FacilityProfileService service;private final FacilitySettings settings;
 private final Optional<UUID[]> scope;

 @org.springframework.beans.factory.annotation.Autowired
 public PublicHospitalIdentityApi(FacilityProfileService service,FacilitySettings settings){this(service,settings,System.getenv());}
 PublicHospitalIdentityApi(FacilityProfileService service,FacilitySettings settings,Map<String,String> env){this.service=service;this.settings=settings;this.scope=scope(env);}

 /** Explicit public-identity setting first, else the deployment facility the stack already carries (M19 capture scope). Both halves or none. */
 static Optional<UUID[]> scope(Map<String,String> env){
  for(var p:List.of(new String[]{"MEDICURIA_OPERATIONS_PUBLIC_IDENTITY_CELL","MEDICURIA_OPERATIONS_PUBLIC_IDENTITY_FACILITY"},
                    new String[]{"MEDICURIA_M19_CAPTURE_CELL","MEDICURIA_M19_CAPTURE_FACILITY"})){
   String c=env.get(p[0]),f=env.get(p[1]);
   if(c==null||f==null||c.isBlank()||f.isBlank())continue;
   try{return Optional.of(new UUID[]{UUID.fromString(c.trim()),UUID.fromString(f.trim())});}catch(IllegalArgumentException e){return Optional.empty();}
  }
  return Optional.empty();
 }

 @GetMapping("/api/v1/operations/public/hospital-identity")
 public ResponseEntity<Identity> identity(){
  var cache=CacheControl.maxAge(Duration.ofMinutes(1)).cachePublic();
  if(scope.isEmpty())return ResponseEntity.ok().cacheControl(cache).body(Identity.none(null));
  var s=scope.get();
  var reader=new OperationWorkflow.Actor(PUBLIC_READER,s[0],s[1],Set.of());
  var p=service.current(reader);var display=settings.hospitalDisplay(reader);
  if(!p.configured())return ResponseEntity.ok().cacheControl(cache).body(Identity.none(display));
  var v=p.values();
  boolean seal="image/png".equals(v.sealMediaType())&&v.sealBase64()!=null;
  return ResponseEntity.ok().cacheControl(cache).body(new Identity(true,v.hospitalName(),v.city(),v.address(),v.phone(),v.email(),
   seal?v.sealMediaType():null,seal?v.sealBase64():null,v.defaultLanguage(),display));
 }
}
