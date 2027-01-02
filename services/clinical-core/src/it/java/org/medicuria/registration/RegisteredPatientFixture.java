package org.medicuria.registration;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.medicuria.security.TrustedAccessContext;

/** Registers one made-up patient for tests of other packages, so that the registration classes stay visible inside their own package only. */
public final class RegisteredPatientFixture {
 @FunctionalInterface public interface Source{Connection open()throws SQLException;}
 private RegisteredPatientFixture(){}
 public static UUID register(Source source,TrustedAccessContext clerk,String name)throws Exception{
  var draft=new RegistrationDraft(name,LocalDate.of(1990,1,2),null,RegistrationDraft.BirthInformation.KNOWN,"en",true,RegistrationDraft.AdministrativeSex.FEMALE);
  var command=new RegistrationCommand(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),new byte[32],draft,Instant.now());
  assertEquals(RegistrationJdbc.State.COMMITTED,new RegistrationJdbc(source::open).create(clerk,command,true,true,true,false,Instant.now()).state());
  return command.patientId();
 }
}
