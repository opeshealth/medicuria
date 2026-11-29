import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";

if(process.env.SYNQORIA_POSTGRES_TLS_TEST!=="1")
 throw Error("Requires isolated TLS PostgreSQL 18.6 CI database");
const host="pg-ci.synqoria.org";
const db="synqoria_ci";
const login=[
 "synqoria_oidc_replay_login","synqoria_staff_session_login",
 "synqoria_identity_audit_login"
];
const password=["x","y","z"].map(c=>c.repeat(44));
const ca=readFileSync(process.env.SYNQORIA_TEST_CA_PATH,"utf8");
const dsn=i=>"postgresql://"+login[i]+":"+password[i]+"@"+host+":5432/"+db;
const env={
 SYNQORIA_IDENTITY_DB_CA_PEM:ca,
 SYNQORIA_IDENTITY_REPLAY_DSN:dsn(0),
 SYNQORIA_IDENTITY_SESSION_DSN:dsn(1),
 SYNQORIA_IDENTITY_AUDIT_DSN:dsn(2)
};
const admin=sql=>{
 const output=execFileSync("docker",["exec","synqoria-p03-pg","psql",
 "-X","-A","-t","-v","ON_ERROR_STOP=1","-U","postgres","-d",db,"-c",sql],{
  encoding:"utf8",timeout:15000
 });
 return output.trim();
};

export {env,admin,login,host,db,ca,dsn};
