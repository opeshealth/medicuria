"""Check the medication review row decoder with literal values on private PostgreSQL 18.6."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
from tempfile import TemporaryDirectory
import time

here=Path(__file__).resolve().parent
head=json.loads((here/'service-cases.json').read_text(encoding='utf8'))['sourceHead']
source='services/clinical-core/src/main/java/org/medicuria/medication/MedicationInteractions.java'
raw=subprocess.check_output(['git','show',head+':'+source],cwd=here.parents[4])
mapper='int v=r.getInt(2);return new Object[]{r.getString(1),r.wasNull()?null:v,r.getString(3)};'
assert mapper.encode() in raw
driver=Path.home()/'.m2/repository/org/postgresql/postgresql/42.7.14/postgresql-42.7.14.jar'
def now():return datetime.now(timezone.utc).isoformat()
def run(*args,**kw):return subprocess.run(['docker',*args],capture_output=True,text=True,timeout=75,**kw)
doc={'started':now(),'head':head,'productionFile':source,'sourceSHA256':hashlib.sha256(raw).hexdigest(),'method':'Java 25 and the clinical test driver read two literal rows. Both have non-null status. One has a null content version and one has version 7. No patient records, clinical states or medication transactions are used.'}
password=secrets.token_urlsafe(30);env=dict(os.environ,POSTGRES_PASSWORD=password);cid=None
with TemporaryDirectory(prefix='medicuria-jdbc-review-') as temp:
    program=Path(temp)/'Check.java'
    program.write_text('''import java.sql.*;
class Check {
 static Object[] installed(ResultSet r)throws SQLException{'''+mapper+'''}
 public static void main(String[] args)throws Exception{
  try(var c=DriverManager.getConnection("jdbc:postgresql://127.0.0.1:5432/postgres","postgres",System.getenv("POSTGRES_PASSWORD"));var s=c.createStatement()){
   for(var item:new String[]{"null","7"}){
    try(var r=s.executeQuery("select 'REVIEW_RECORDED'::text, "+item+"::integer, '[]'::text")){
     r.next();Integer typed=r.getObject(2,Integer.class);Object[] decoded=installed(r);
     System.out.println(item+"|"+typed+"|"+decoded[1]);
    }
   }
  }
 }
}''',encoding='utf8')
    try:
        d=run('run','--rm','--network','none','--memory','320m','--cpus','1','--tmpfs','/var/lib/postgresql:rw,size=180m','-e','POSTGRES_PASSWORD','-d','postgres:18.6',env=env)
        if d.returncode or not re.fullmatch('[0-9a-f]{64}',d.stdout.strip()):raise RuntimeError('Could not start the private PostgreSQL instance')
        cid=d.stdout.strip()
        for _ in range(24):
            if not run('exec',cid,'pg_isready','-h','127.0.0.1').returncode:break
            time.sleep(1)
        result=run('run','--rm','--network','container:'+cid,'--cpus','1','--memory','350m','-e','POSTGRES_PASSWORD','-v',str(driver)+':/check-driver.jar:ro','-v',str(program)+':/Check.java:ro','maven:3.9-eclipse-temurin-25','java','-Xmx100m','-cp','/check-driver.jar','/Check.java',env=env)
        assert result.returncode==0 and result.stdout.strip().splitlines()==['null|null|0','7|7|7'],'Literal row comparison did not produce the predicted results'
        doc.update(driver=driver.name,driverSHA256=hashlib.sha256(driver.read_bytes()).hexdigest(),cases=[{'storedVersion':None,'typedRead':None,'productionMapper':0},{'storedVersion':7,'typedRead':7,'productionMapper':7}],result='NULL content version decoded as zero; non-null control matched.')
    finally:
        if cid:doc['databaseRemoved']=run('rm','-f','-v',cid).returncode==0
        doc['finished']=now();(here/'workflow-round-medication-jdbc.json').write_text(json.dumps(doc,indent=2)+'\n',encoding='utf8')
