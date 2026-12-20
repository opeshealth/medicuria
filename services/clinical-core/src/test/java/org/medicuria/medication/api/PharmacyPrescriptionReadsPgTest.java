package org.medicuria.medication.api;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.Test;

/**
 * M08 published prescription read for the pharmacy role, against PostgreSQL with the clinical schema applied. Synthetic rows only.
 * Runs when MEDICURIA_CC_TEST_ADMIN_JDBC_URL (and _ADMIN_USER, _ADMIN_PASSWORD) are set, as in the M13 feed relay test.
 * Tenant and facility are filtered explicitly by the read, so another facility never sees the order even on an unscoped connection.
 */
class PharmacyPrescriptionReadsPgTest {
 private static String env(String n){return System.getenv("MEDICURIA_CC_TEST_"+n);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("ADMIN_JDBC_URL"),env("ADMIN_USER"),env("ADMIN_PASSWORD"));}

 private static void order(Connection c,UUID tenant,UUID fac,UUID order,UUID patient,UUID prescriber)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("INSERT INTO medication_orders(tenant_id,facility_id,order_id,patient_id,encounter_id,prescriber_id,current_version,status) VALUES(?,?,?,?,?,?,1,'AUTHORIZED')")){
   p.setObject(1,tenant);p.setObject(2,fac);p.setObject(3,order);p.setObject(4,patient);p.setObject(5,UUID.randomUUID());p.setObject(6,prescriber);p.executeUpdate();
  }
  try(PreparedStatement p=c.prepareStatement("INSERT INTO medication_order_versions(tenant_id,facility_id,order_id,version,status,command_id,formulary_entry_id,formulary_version,medication_display,high_alert,priority,"
   +"dose_value,dose_unit_system,dose_unit_code,route_system,route_code,frequency_system,frequency_code,as_needed,duration_value,duration_unit_system,duration_unit_code,"
   +"dispense_quantity_value,dispense_unit_system,dispense_unit_code,indication_text,weight_value,weight_unit_system,weight_unit_code,recorded_by,recorded_at,authorization_ref) "
   +"VALUES(?,?,?,1,'AUTHORIZED',?,?,1,'SYN-AMOXICILLIN 500 MG',false,'routine',500,'urn:synthetic:units','mg','urn:synthetic:route','PO','urn:synthetic:freq','TID',false,"
   +"5,'urn:synthetic:units','d',15,'urn:synthetic:units','CAPS','SYN-INDICATION',62.5,'urn:synthetic:units','kg',?,now(),'SYNTHETIC-TEST-AUTH-0001')")){
   int i=1;p.setObject(i++,tenant);p.setObject(i++,fac);p.setObject(i++,order);p.setObject(i++,UUID.randomUUID());p.setObject(i++,UUID.randomUUID());p.setObject(i,prescriber);p.executeUpdate();
  }
 }

 @Test void thePharmacySeesDoseRouteFrequencyDurationIndicationAndWeight()throws Exception{
  assumeTrue(env("ADMIN_JDBC_URL")!=null);
  UUID tenant=UUID.randomUUID(),fac=UUID.randomUUID(),order=UUID.randomUUID(),patient=UUID.randomUUID(),prescriber=UUID.randomUUID();
  try(Connection c=admin()){
   c.setAutoCommit(false);
   try{
    order(c,tenant,fac,order,patient,prescriber);
    var rx=PharmacyPrescriptionReads.forOrder(c,tenant,fac,order).orElseThrow();
    assertEquals(prescriber,rx.prescriberId());assertEquals(patient,rx.patientId());
    assertEquals("500 mg",rx.dose());assertEquals("PO",rx.route());assertEquals("TID",rx.frequency());
    assertEquals("5 d",rx.duration());assertEquals("15 CAPS",rx.quantityOrdered());
    assertEquals("SYN-INDICATION",rx.indication());assertEquals("62.5 kg",rx.weight());
    assertNotNull(rx.authorizedAt());
    assertTrue(PharmacyPrescriptionReads.forOrder(c,tenant,UUID.randomUUID(),order).isEmpty(),"another facility never sees the order");
    assertTrue(PharmacyPrescriptionReads.forOrder(c,UUID.randomUUID(),fac,order).isEmpty(),"another tenant never sees the order");
    assertTrue(PharmacyPrescriptionReads.forOrder(c,tenant,fac,UUID.randomUUID()).isEmpty());
   }finally{c.rollback();}
  }
 }
}
