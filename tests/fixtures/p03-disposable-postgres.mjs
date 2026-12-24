/**
 * Connection settings and an administrator query for the identity tests that need a real PostgreSQL with TLS. Used by the identity_pg_tls
 * and identity_production tests.
 * Only for the throw-away database container of the continuous integration run: the passwords are fixed test values. It refuses to load
 * anywhere else.
 * Needs MEDICURIA_POSTGRES_TLS_TEST=1, MEDICURIA_TEST_CA_PATH and the running container.
 */
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";

if(process.env.MEDICURIA_POSTGRES_TLS_TEST!=="1")
 throw Error("Requires isolated TLS PostgreSQL 18.6 CI database");
const host="pg-ci.medicuria.org";
const db="medicuria_ci";
const login=[
 "medicuria_oidc_replay_login","medicuria_staff_session_login",
 "medicuria_identity_audit_login"
];
const password=["x","y","z"].map(c=>c.repeat(44));
const ca=readFileSync(process.env.MEDICURIA_TEST_CA_PATH,"utf8");
const dsn=i=>"postgresql://"+login[i]+":"+password[i]+"@"+host+":5432/"+db;
const env={
 MEDICURIA_IDENTITY_DB_CA_PEM:ca,
 MEDICURIA_IDENTITY_REPLAY_DSN:dsn(0),
 MEDICURIA_IDENTITY_SESSION_DSN:dsn(1),
 MEDICURIA_IDENTITY_AUDIT_DSN:dsn(2)
};
const admin=sql=>{
 const output=execFileSync("docker",["exec","medicuria-p03-pg","psql",
 "-X","-A","-t","-v","ON_ERROR_STOP=1","-U","postgres","-d",db,"-c",sql],{
  encoding:"utf8",timeout:15000
 });
 return output.trim();
};

export {env,admin,login,host,db,ca,dsn};
