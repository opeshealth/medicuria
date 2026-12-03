package org.medicuria.fleet.edge;

import java.util.*;

/** Test entry to the package-private epoch worker with an in-process management plane. */
public final class CellEpochWorkerAccess {
 public interface Get{Map<?,?> get(String path)throws Exception;}
 public interface Post{void post(String path,UUID key,Map<String,Object> body)throws Exception;}
 private final CellEpochWorker worker;
 private CellEpochWorkerAccess(CellEpochWorker worker){this.worker=worker;}
 public Map<String,String> runOnce()throws Exception{return worker.runOnce();}
 public static CellEpochWorkerAccess worker(UUID cell,Map<String,String> jdbcUrls,String password,Get get,Post post){
  Map<String,CellEpochWorker.Database> databases=new HashMap<>();
  jdbcUrls.forEach((name,url)->databases.put(name,new CellEpochWorker.Database(url,password)));
  return new CellEpochWorkerAccess(new CellEpochWorker(cell,new CellEpochWorker.ControlPlane(){
   @Override public Map<?,?> get(String path)throws Exception{return get.get(path);}
   @Override public void post(String path,UUID key,Map<String,Object> body)throws Exception{post.post(path,key,body);}
  },databases));
 }
}
