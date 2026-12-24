package org.medicuria.fleet;

import static org.medicuria.fleet.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.fleet.domain.Domain.*;

/**
 * Read-only isolation report: every relation of the fleet schema (discovered from the PostgreSQL catalogue, never a hard-coded list)
 * with its row-level-security flags, scope columns, policy count and the runtime role's privileges. A relation is compliant only when
 * it is a plain table, RLS is enabled AND forced, it is not owned by the runtime role, it has cell_id and facility_id, it has at least
 * one policy and the runtime role holds no TRUNCATE/REFERENCES/TRIGGER. The same logic is exercised against real PostgreSQL by
 * CellIsolationPgTest, which also writes the report as a CI artefact. It reports configuration; it does not prove cross-cell isolation by itself.
 */
@Service
public class IsolationReportService {
 static final String SCHEMA="medicuria_fleet";
 final Db db;
 final String runtimeRole;
 public IsolationReportService(Db db,@org.springframework.beans.factory.annotation.Value("${medicuria.fleet.db-runtime-role}")String runtimeRole){this.db=db;this.runtimeRole=runtimeRole;}

 /** Pure: the issues of one relation row (empty = compliant). */
 public static List<String> issues(String kind,boolean rls,boolean forced,boolean ownedByRuntime,boolean cellId,boolean facilityId,long policies,boolean dangerousPrivilege){
  List<String> p=new ArrayList<>();
  if(!"r".equals(kind)&&!"p".equals(kind))p.add("NOT_A_PLAIN_TABLE");
  if(!rls)p.add("RLS_NOT_ENABLED");
  if(!forced)p.add("RLS_NOT_FORCED");
  if(ownedByRuntime)p.add("OWNED_BY_RUNTIME_ROLE");
  if(!cellId)p.add("NO_CELL_ID");
  if(!facilityId)p.add("NO_FACILITY_ID");
  if(policies<1)p.add("NO_POLICY");
  if(dangerousPrivilege)p.add("RUNTIME_HAS_TRUNCATE_REFERENCES_OR_TRIGGER");
  return p;
 }

 /**
  * Reads from the database itself whether every table is protected: row-level security on and forced, not owned by the runtime role, and no dangerous
  * right given. It reports, it changes nothing.
  */
 public Map<String,Object> report(Actor a){
  a.require(Perm.FLEET_READ);a.requirePlatformWide();
  return db.scoped(a,()->{
   List<Map<String,Object>> tables=new ArrayList<>();
   int bad=0;
   for(Map<String,Object> r:db.jdbc.queryForList(
     "SELECT c.oid::bigint AS oid,c.relname,c.relkind::text AS kind,c.relrowsecurity AS rls,c.relforcerowsecurity AS forced,(c.relowner=(SELECT oid FROM pg_roles WHERE rolname=?)) AS own "+
     "FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=? AND c.relkind IN ('r','p','v','m','f') ORDER BY c.relname",runtimeRole,SCHEMA)){
    long oid=((Number)r.get("oid")).longValue();String name=(String)r.get("relname");String q=SCHEMA+"."+name;
    List<String> cols=db.jdbc.queryForList("SELECT attname FROM pg_attribute WHERE attrelid=?::oid AND attnum>0 AND NOT attisdropped",String.class,oid);
    long policies=db.jdbc.queryForObject("SELECT count(*) FROM pg_policy WHERE polrelid=?::oid",Long.class,oid);
    Map<String,Object> priv=new LinkedHashMap<>();
    for(String p:List.of("SELECT","INSERT","UPDATE","DELETE","TRUNCATE","REFERENCES","TRIGGER"))
     priv.put(p.toLowerCase(),db.jdbc.queryForObject("SELECT has_table_privilege(current_user,?::regclass,?)",Boolean.class,q,p));
    boolean danger=Boolean.TRUE.equals(priv.get("truncate"))||Boolean.TRUE.equals(priv.get("references"))||Boolean.TRUE.equals(priv.get("trigger"));
    List<String> issues=issues((String)r.get("kind"),(Boolean)r.get("rls"),(Boolean)r.get("forced"),(Boolean)r.get("own"),cols.contains("cell_id"),cols.contains("facility_id"),policies,danger);
    if(!issues.isEmpty())bad++;
    tables.add(m("table",name,"kind",r.get("kind"),"rowSecurityEnabled",r.get("rls"),"rowSecurityForced",r.get("forced"),"ownedByRuntimeRole",r.get("own"),
     "hasCellId",cols.contains("cell_id"),"hasFacilityId",cols.contains("facility_id"),"policies",policies,"runtimePrivileges",priv,"compliant",issues.isEmpty(),"issues",issues));
   }
   String role=db.jdbc.queryForObject("SELECT current_user",String.class);
   return m("schema",SCHEMA,"runtimeRole",role,"generatedAt",db.clock.instant().toString(),"tableCount",tables.size(),"nonCompliant",bad,
    "allCompliant",bad==0&&!tables.isEmpty(),"tables",tables,
    "note","Configuration report from the PostgreSQL catalogue. Cross-cell isolation itself is proven by CellIsolationPgTest.");
  });
 }
}
