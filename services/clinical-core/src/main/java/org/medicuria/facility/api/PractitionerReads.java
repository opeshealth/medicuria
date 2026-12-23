package org.medicuria.facility.api;

import java.sql.*;
import java.util.*;

/** M04 public read for other modules: the staff register of the facility. Runs on the caller's scoped connection inside its transaction (FORCE RLS applies). */
public final class PractitionerReads {
 private PractitionerReads(){}
 /** This person is in the staff register of the facility in scope. */
 public static boolean registered(Connection c,UUID practitioner)throws SQLException{
  try(PreparedStatement s=c.prepareStatement("SELECT 1 FROM practitioner_registry WHERE practitioner_id=? LIMIT 1")){
   s.setQueryTimeout(5);s.setObject(1,practitioner);
   try(ResultSet r=s.executeQuery()){return r.next();}
  }
 }
 /** The registered names of these people. A person who is not in the register has no entry. */
 public static Map<UUID,String> names(Connection c,Collection<UUID> people)throws SQLException{
  Map<UUID,String> out=new HashMap<>();
  if(people.isEmpty())return out;
  try(PreparedStatement s=c.prepareStatement("SELECT practitioner_id,"+withoutMarker("display_name")+" FROM practitioner_registry WHERE practitioner_id=ANY(?)")){
   s.setQueryTimeout(5);s.setArray(1,c.createArrayOf("uuid",new HashSet<>(people).toArray()));
   try(ResultSet r=s.executeQuery()){while(r.next())out.put(r.getObject(1,UUID.class),r.getString(2));}
  }
  return out;
 }
 /** Rows of the register are never edited; those an installation made before 22 December 2026 wrote carry the set-up marker, and staff read them without it. */
 public static String withoutMarker(String column){
  String plain="regexp_replace("+column+",'^SYNTHETIC +','')";
  return "CASE WHEN "+column+" ~ '^SYNTHETIC +[^ ]' THEN upper(left("+plain+",1))||substr("+plain+",2) ELSE "+column+" END";
 }
}
