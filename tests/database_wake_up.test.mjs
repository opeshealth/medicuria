// After an update the first person must not wait for the database: every Spring service with a data source opens its connections as soon as it is ready,
// and keeps at least one open. A new service without the wake-up fails here.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync,readdirSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";

const services=fileURLToPath(new URL("../services/",import.meta.url));
const read=p=>readFileSync(p,"utf8").replace(/\r\n/g,"\n");
const main=s=>join(services,s,"src/main");
const java=s=>existsSync(join(main(s),"java"))?readdirSync(join(main(s),"java"),{recursive:true}).map(String).filter(f=>f.endsWith(".java")).map(f=>join(main(s),"java",f)):[];
const settings=s=>["application.yml","application.yaml","application.properties"].map(f=>join(main(s),"resources",f)).filter(existsSync).map(read).join("\n");
const all=readdirSync(services,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name);
// Spring Boot makes the data source of these from their settings.
const withSource=all.filter(s=>/^\s*datasource:|^spring\.datasource\./m.test(settings(s)));
// These start Spring Boot themselves and make their own pools in Java, each proven by its own test below.
const OWN_POOLS=["clinical-core","staff-signin"];

test("every Spring Boot service is known here: it has a data source in its settings, or its own pools",()=>{
 const spring=all.filter(s=>java(s).some(f=>/^@(SpringBootApplication|SpringBootConfiguration)/m.test(read(f))));
 assert.ok(withSource.length>=18,"services with a data source: "+withSource);
 assert.deepEqual(spring.filter(s=>!withSource.includes(s)).sort(),OWN_POOLS);
});

test("every service with a data source has the same wake-up, beside its application class so that Spring finds it",()=>{
 let shared=null;
 for(const s of withSource){
  const files=java(s),wake=files.filter(f=>/[\\/]DatabaseWakeUp\.java$/.test(f));
  assert.equal(wake.length,1,s+" has no DatabaseWakeUp");
  assert.ok(files.some(f=>dirname(f)===dirname(wake[0])&&/^@SpringBootApplication/m.test(read(f))),s+": not in the package of the application class");
  const text=read(wake[0]).replace(/^package .*;\n/,"");
  shared??=text;assert.equal(text,shared,s+": its copy differs");
 }
 assert.match(shared,/@Component\nclass DatabaseWakeUp/);
 assert.match(shared,/@EventListener\(ApplicationReadyEvent\.class\)[^\n]*Thread\.ofVirtual\(\)/,"after the service is ready, in the background");
 assert.match(shared,/getConnection\(\)\.close\(\)/);
 assert.match(shared,/catch\(SQLException\|RuntimeException e\)/,"a failure never leaves the wake-up");
 assert.doesNotMatch(shared,/getMessage|prepareStatement|createStatement|JdbcTemplate|System\.exit/,"nothing is read, no message of the database is logged");
});

test("one connection stays open, and a database that is away at the start does not lose the pool",()=>{
 for(const s of withSource){
  const y=settings(s);
  assert.match(y,/^ +minimum-idle: \$\{MEDICURIA_DB_POOL_MIN_IDLE:[1-9]\d*\}$/m,s);
  assert.match(y,/^ +initialization-fail-timeout: -1$/m,s);
 }
});

test("clinical-core: its request pool opens two connections by itself when it is made",()=>{
 const pool=read(join(main("clinical-core"),"java/org/medicuria/persistence/PooledDataSource.java"));
 assert.match(pool,/size\(env,"MEDICURIA_DB_POOL_SIZE",10\),2\);/);
 assert.match(pool,/new HikariDataSource\(config\(/,"made with its settings, the pool fills itself at once instead of at the first request");
 assert.match(pool,/setMinimumIdle\(Math\.min\(minIdle,size\)\)/);assert.match(pool,/setInitializationFailTimeout\(-1\)/);
});

test("staff sign-in: both databases are opened once the pages are up, in the background, and stay open",()=>{
 const at=f=>read(join(main("staff-signin"),"java/org/medicuria/signin",f)),start=at("SignInMain.java");
 const up=start.indexOf("server.start(");
 assert.ok(up>0&&start.indexOf('wakeDatabase("sign-in"')>up&&start.indexOf('wakeDatabase("identity"')>up);
 assert.match(start,/Thread\.ofVirtual\(\)[^\n]*database-wake-up/);
 assert.match(at("AccountStatusReader.java"),/void wake\(\)[^\n]*JdbcSource\.open\(url, user, password, timeoutSeconds\)\.close\(\)/);
 assert.match(at("JdbcSource.java"),/setMinimumIdle\(1\)/);
});
