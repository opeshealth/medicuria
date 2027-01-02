package org.medicuria.pharmacy;

import java.sql.*;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import javax.sql.DataSource;
import org.medicuria.pharmacy.Domain.*;

/**
 * Whether anybody holds the jobs a hospital picks for a pharmacy decision, asked of the identity database (services/identity/db/picked_jobs_v1.sql): the
 * second person (SECOND_PERSON_JOBS_*), the opening stock, and who sells, marks and takes back at the counter. A pick nobody holds is refused when it is
 * proposed. The picks in force are also copied there every few minutes, so that ending somebody's job can warn and the administrators are told. The
 * login may only take the grant feed role. Without MEDICURIA_M13_STAFF_IDENTITY_* nothing is asked and nothing is copied: a warning in the log says so.
 */
class PickedJobHolders implements AutoCloseable {
 static final String PREFIX="MEDICURIA_M13_STAFF_IDENTITY_",NOBODY="picked_jobs_without_holder",UNREAD="job_holders_unavailable";
 private static final System.Logger LOG=System.getLogger("org.medicuria.pharmacy.picks");
 private static final int COPY_MINUTES=5;
 /** OPENING_STOCK_APPROVERS still takes these four older names. */
 private static final Map<String,String> OLD_NAMES=Map.of("HEAD_PHARMACIST",Domain.Jobs.HEAD_PHARMACIST,"PHARMACIST",Domain.Jobs.PHARMACIST,
  "HOSPITAL_DIRECTOR",Domain.Jobs.HOSPITAL_DIRECTOR,"ADMINISTRATOR",Domain.Jobs.IT_ADMINISTRATOR);
 /** Not connected. */
 static final PickedJobHolders NONE=new PickedJobHolders(null,null);
 private final DataSource source;private final UUID cell;
 private ScheduledExecutorService copies;
 PickedJobHolders(DataSource source,UUID cell){this.source=source;this.cell=cell;}

 /** DB_URL, DB_USER, DB_PASSWORD and CELL_ID together; none of them means not connected, a part of them is a mistake and stops the start. */
 static PickedJobHolders select(Function<String,String> env){
  List<String> v=new ArrayList<>();
  for(String k:List.of("DB_URL","DB_USER","DB_PASSWORD","CELL_ID")){String x=env.apply(PREFIX+k);v.add(x==null?"":x.strip());}
  if(v.stream().allMatch(String::isEmpty)){
   LOG.log(System.Logger.Level.WARNING,PREFIX+"* is not set: a pick of jobs that nobody holds is not refused, and nobody is warned when its last holder leaves.");
   return NONE;
  }
  if(v.stream().anyMatch(String::isEmpty))throw new IllegalStateException("staff_identity_configuration");
  Properties p=new Properties();
  p.setProperty("loginTimeout","5");p.setProperty("connectTimeout","5");p.setProperty("socketTimeout","10");
  var source=new org.springframework.jdbc.datasource.DriverManagerDataSource(v.get(0),v.get(1),v.get(2));
  source.setConnectionProperties(p);
  return new PickedJobHolders(source,UUID.fromString(v.get(3)));
 }

 static boolean covers(String key){
  return SecondPersonService.jobsKey(key)||Set.of(CounterSaleService.SELLERS,CounterSaleService.MARKERS,CounterSaleService.RETURNERS,MedicineOpeningService.APPROVERS).contains(key);
 }
 static List<String> jobs(Object codes){
  return codes instanceof List<?> l?l.stream().map(String::valueOf).map(c->OLD_NAMES.getOrDefault(c,c)).distinct().sorted().toList():List.of();
 }
 /**
  * Why this pick may not be saved, or an empty text. Read before the command's transaction, and refused inside it, so that an answered command is
  * answered again. An empty list passes: it is a choice of its own (whoever holds the right; the jobs that sell).
  */
 String refusal(Actor a,String kind,String key,Object codes){
  if(source==null||!DispenseService.DISPENSING_KIND.equals(kind)||!covers(key))return "";
  List<String> jobs=jobs(codes);
  if(jobs.isEmpty())return "";
  if(!cell.equals(a.cell()))return UNREAD;
  try{return ask(a.facility(),c->{
   try(PreparedStatement p=c.prepareStatement("SELECT medicuria_identity.any_pharmacy_job_held(?,?,?)")){
    p.setObject(1,cell);p.setObject(2,a.facility());p.setArray(3,c.createArrayOf("text",jobs.toArray(String[]::new)));
    try(ResultSet r=p.executeQuery()){r.next();return r.getBoolean(1);}
   }})?"":NOBODY;
  }catch(SQLException|RuntimeException e){
   LOG.log(System.Logger.Level.WARNING,"who holds the picked jobs could not be read ("+e.getClass().getSimpleName()+")");
   return UNREAD;
  }
 }

 private interface Work<T>{T run(Connection c)throws SQLException;}
 private <T> T ask(UUID facility,Work<T> work)throws SQLException{
  try(Connection c=source.getConnection()){
   c.setAutoCommit(false);
   try{
    try(Statement s=c.createStatement()){s.execute("SET LOCAL ROLE medicuria_identity_grant_feed_reader");s.execute("SET LOCAL statement_timeout='5000ms'");}
    try(PreparedStatement p=c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)")){
     p.setString(1,cell.toString());p.setString(2,facility==null?"":facility.toString());p.executeQuery().close();
    }
    T out=work.run(c);c.commit();return out;
   }catch(SQLException|RuntimeException e){c.rollback();throw e;}
  }
 }

 /** The picks in force of every hospital with staff, to the identity database. Nothing is written there when they are the same. */
 void copy(Db db)throws SQLException{
  List<UUID> facilities=ask(null,c->{
   List<UUID> out=new ArrayList<>();
   try(PreparedStatement p=c.prepareStatement("SELECT DISTINCT facility_id FROM medicuria_identity.workforce_grants_feed WHERE cell_id=?")){
    p.setObject(1,cell);
    try(ResultSet r=p.executeQuery()){while(r.next())out.add(r.getObject(1,UUID.class));}
   }
   return out;
  });
  for(UUID f:facilities){
   // No person and no right: the scope of this hospital only.
   Map<String,Object> picks=db.scoped(new Actor(new UUID(0,0),cell,f,Set.of()),()->{
    Map<String,Object> out=new TreeMap<>();
    db.jdbc.query("SELECT config_key,body::text AS body FROM "+Db.S+"governed_config_versions WHERE kind=? AND status='ACTIVE' AND cell_id=? AND facility_id=?",
     (org.springframework.jdbc.core.RowCallbackHandler)r->{
      String key=r.getString("config_key");
      if(covers(key))out.put(key,jobs(db.map(db.decode(r.getString("body"))).get("codes")));
     },DispenseService.DISPENSING_KIND,cell,f);
    return out;
   });
   String json=db.encode(picks);
   ask(f,c->{
    try(PreparedStatement p=c.prepareStatement("SELECT medicuria_identity.note_picked_jobs(?,?,'PHARMACY',?::jsonb)")){
     p.setObject(1,cell);p.setObject(2,f);p.setString(3,json);p.executeQuery().close();
    }
    return true;
   });
  }
 }
 /** Copies now and then every few minutes, on its own thread. While the pharmacy is switched off or a database is away it tries again at the next turn. */
 PickedJobHolders copying(Db db,PharmacyModuleGate gate){
  if(source==null||copies!=null)return this;
  copies=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m13-picked-jobs");t.setDaemon(true);return t;});
  copies.scheduleWithFixedDelay(()->{
   try{gate.require();}catch(RuntimeException off){return;}
   try{copy(db);}catch(SQLException|RuntimeException e){LOG.log(System.Logger.Level.WARNING,"the picked jobs were not copied this time ("+e.getClass().getSimpleName()+")");}
  },1,COPY_MINUTES,TimeUnit.MINUTES);
  return this;
 }
 @Override public void close(){if(copies!=null)copies.shutdownNow();}
}
