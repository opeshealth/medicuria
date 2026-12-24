package org.medicuria.safety;

import java.sql.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

/** Small prepared-statement helpers shared by the safety platform and M07 (bounded query timeouts, no string-built SQL values). */
public final class SafetySql {
 private SafetySql(){}
 @FunctionalInterface public interface RowMapper<T>{T map(ResultSet r) throws SQLException;}
 private static void bind(PreparedStatement s,Object... binds) throws SQLException {
  for(int i=0;i<binds.length;i++){
   Object b=binds[i];
   if(b instanceof Instant t)s.setTimestamp(i+1,Timestamp.from(t));
   else if(b instanceof LocalDate d)s.setObject(i+1,d);
   else s.setObject(i+1,b);
  }
 }
 public static int exec(Connection c,String sql,Object... binds) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){s.setQueryTimeout(5);bind(s,binds);return s.executeUpdate();}
 }
 /** Every row of a query, with a 5 second limit. */
 public static <T> List<T> query(Connection c,String sql,RowMapper<T> m,Object... binds) throws SQLException {
  try(PreparedStatement s=c.prepareStatement(sql)){
   s.setQueryTimeout(5);bind(s,binds);
   List<T> out=new ArrayList<>();
   try(ResultSet r=s.executeQuery()){while(r.next())out.add(m.map(r));}
   return out;
  }
 }
 public static <T> Optional<T> one(Connection c,String sql,RowMapper<T> m,Object... binds) throws SQLException {
  List<T> l=query(c,sql,m,binds);
  return l.isEmpty()?Optional.empty():Optional.of(l.get(0));
 }
 /** Maps PostgreSQL failures to stable codes; unknown failures are "unavailable" (never message text). */
 public static String map(SQLException e){
  String state=e.getSQLState()==null?"":e.getSQLState();
  return switch(state){
   case "55P03"->"lock_timeout";
   case "42501"->"forbidden";
   case "23505"->"conflict";
   case "23514","23503","23502","22P02","22001"->"constraint_violation";
   case "40001","40P01"->"serialization_conflict";
   default->"unavailable";
  };
 }
}
