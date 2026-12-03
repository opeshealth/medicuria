package org.medicuria.integrationmanagement;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Properties;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.UnaryOperator;

/**
 * GENERATED from tools/m39_cell_write_fence/CellPlacements.java.tmpl by generate.py. Do not edit: the drift check refuses a hand-made difference.
 *
 * The M39 cell and placement epochs this process was started for. Every connection declares them, and the fence triggers compare them with the locally locked
 * placement in each write transaction. They come from the process configuration, never from the database, so a process left over from before a cell switch is
 * refused. MEDICURIA_CELL_PLACEMENTS is empty for a standalone hospital, and then nothing is declared or checked.
 */
public final class CellPlacements {
 static final String SCHEMA="medicuria_integration";
 private final String cell,placements;
 private CellPlacements(String cell,String placements){this.cell=cell;this.placements=placements;}

 public static CellPlacements from(UnaryOperator<String> settings){
  String raw=settings.apply("MEDICURIA_CELL_PLACEMENTS");
  if(raw==null||raw.isBlank())return new CellPlacements(null,null);
  TreeMap<String,String> routes=new TreeMap<>();
  for(String part:raw.strip().split(",",-1)){
   String p=part.strip();
   if(!p.matches("[a-z0-9][a-z0-9.-]{2,119}=[1-9][0-9]{0,17}")||routes.putIfAbsent(p.substring(0,p.indexOf('=')),p)!=null)throw new IllegalStateException("cell_placements_invalid");
  }
  String cell=settings.apply("MEDICURIA_CELL_ID");
  try{return new CellPlacements(UUID.fromString(cell.strip()).toString(),String.join(",",routes.values()));}
  catch(IllegalArgumentException|NullPointerException e){throw new IllegalStateException("cell_id_invalid");}
 }
 public boolean declared(){return placements!=null;}
 /** The PostgreSQL start-up options of every connection. Null for a standalone hospital. */
 public String options(){return placements==null?null:"-c app.m39_cell_id="+cell+" -c app.m39_cell_placements="+placements;}
 public Properties connect(String user,String password){
  Properties p=new Properties();p.setProperty("user",user);p.setProperty("password",password);
  if(declared())p.setProperty("options",options());
  return p;
 }
 /** A fleet process starts only where every table of the service carries the fence and the server accepted the declaration. */
 public void verify(Connection c)throws SQLException{
  if(!declared())return;
  try(PreparedStatement s=c.prepareStatement("SELECT count(*),count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger t WHERE t.tgrelid=c.oid AND t.tgname='m39_cell_write_fence' AND t.tgenabled IN ('O','A'))),"+
    "coalesce(current_setting('app.m39_cell_id',true),''),coalesce(current_setting('app.m39_cell_placements',true),'') "+
    "FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=? AND c.relkind IN ('r','p')")){
   s.setString(1,SCHEMA);
   try(ResultSet r=s.executeQuery()){
    if(!r.next()||r.getLong(1)==0||r.getLong(2)!=0)throw new IllegalStateException("cell_fence_incomplete");
    if(!cell.equals(r.getString(3))||!placements.equals(r.getString(4)))throw new IllegalStateException("cell_placement_not_declared");
   }
  }
 }
}
