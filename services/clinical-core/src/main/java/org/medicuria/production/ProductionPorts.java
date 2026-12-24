package org.medicuria.production;

import java.util.*;

/** The named adapters the root may select. {@link #discover()} is the real path (ServiceLoader, plus the built-in non-production key adapter); tests pass their own. */
public record ProductionPorts(Map<String,ClinicalKmsProvider.Factory> kms,Map<String,ConsentEvidencePort.Factory> consent,Map<String,PatientCareScopePort.Factory> careScope){
 public ProductionPorts{kms=Map.copyOf(kms);consent=Map.copyOf(consent);careScope=Map.copyOf(careScope);}

 /** Finds the adapters on the class path. */
 public static ProductionPorts discover(){
  Map<String,ClinicalKmsProvider.Factory> kms=new HashMap<>();
  Map<String,ConsentEvidencePort.Factory> consent=new HashMap<>();
  Map<String,PatientCareScopePort.Factory> care=new HashMap<>();
  ClinicalKmsProvider.Factory builtin=new NonProductionFileKmsProvider.Factory();
  kms.put(builtin.name(),builtin);
  ServiceLoader.load(ClinicalKmsProvider.Factory.class).forEach(f->kms.put(f.name(),f));
  ServiceLoader.load(ConsentEvidencePort.Factory.class).forEach(f->consent.put(f.name(),f));
  ServiceLoader.load(PatientCareScopePort.Factory.class).forEach(f->care.put(f.name(),f));
  return new ProductionPorts(kms,consent,care);
 }
}
