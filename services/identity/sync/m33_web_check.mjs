/**
 * Read-only preflight of the two database logins of the M33 screens in the web pod. Exit 0 means both can be used.
 *   node services/identity/sync/m33_web_check.mjs
 * It reads the same variables as the routes, reads no staff record and prints only codes.
 */
import {pathToFileURL} from "node:url";
import pg from "pg";

const LANES={
 ADMIN:{url:"MEDICURIA_IDENTITY_ADMIN_DATABASE_URL",ca:"MEDICURIA_IDENTITY_ADMIN_DATABASE_CA",
  roles:{medicuria_identity_admin_runtime:["submit_grant_request","decide_grant_request","revoke_workforce_grant"]}},
 SCREENS:{url:"MEDICURIA_IDENTITY_M33_SCREENS_DATABASE_URL",ca:"MEDICURIA_IDENTITY_M33_SCREENS_DATABASE_CA",
  roles:{medicuria_identity_m33_screens_runtime:["submit_workforce_account","decide_clinical_privilege","revoke_staff_session"],medicuria_identity_break_glass_runtime:["request_break_glass","review_break_glass"]}},
};
// A restricted login whose only memberships are the lane's NOLOGIN roles, on a primary.
const SAFE=`SELECT r.rolcanlogin AND NOT (r.rolinherit OR r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication)
  AND (SELECT array_agg(g.rolname::text ORDER BY g.rolname)=$1::text[] AND bool_and(m.set_option AND NOT m.inherit_option AND NOT m.admin_option
        AND NOT (g.rolcanlogin OR g.rolsuper OR g.rolbypassrls OR g.rolcreaterole))
       FROM pg_auth_members m JOIN pg_roles g ON g.oid=m.roleid WHERE m.member=r.oid)
  AND NOT EXISTS(SELECT 1 FROM pg_auth_members x JOIN pg_roles g ON g.oid=x.member WHERE g.rolname=ANY($1::text[]))
  AND NOT pg_is_in_recovery() AS ok FROM pg_roles r WHERE r.rolname=session_user`;
const FUNCTIONS=`SELECT count(DISTINCT proname)::int=cardinality($1::text[]) AND bool_and(has_function_privilege(current_user,oid,'EXECUTE')) AS ok
  FROM pg_proc WHERE pronamespace='medicuria_identity'::regnamespace AND proname=ANY($1::text[])`;
const TABLES=`SELECT NOT bool_or(has_table_privilege(current_user,oid,'INSERT,UPDATE,DELETE,TRUNCATE')) AND bool_and(relrowsecurity AND relforcerowsecurity) AS ok
  FROM pg_class WHERE relnamespace='medicuria_identity'::regnamespace AND relname IN('admin_authorities','m33_authorities','bg_authorities','workforce_grants')`;

/** ssl is only replaced by the disposable database tests. */
export async function main(env=process.env,{ssl,log=m=>console.log(JSON.stringify(m))}={}){
 let ok=true;
 const users=[];
 for(const [name,lane] of Object.entries(LANES)){
  let code="";
  const url=env[lane.url];
  if(!url||!/^postgres(ql)?:\/\/[^?#]+$/.test(url))code="not_configured";
  else{
   let client;
   try{
    client=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,query_timeout:10000,ssl:ssl===undefined?{rejectUnauthorized:true,ca:env[lane.ca]||undefined}:ssl});
    client.on("error",()=>{});
    users.push(client.user);
    code="unavailable";
    await client.connect();
    code="login_not_restricted";
    if((await client.query(SAFE,[Object.keys(lane.roles).sort()])).rows[0]?.ok===true){
     code="grants";
     await client.query("BEGIN READ ONLY");
     let good=true;
     for(const [role,functions] of Object.entries(lane.roles)){
      await client.query("SET LOCAL ROLE "+role);
      good=(await client.query(FUNCTIONS,[functions])).rows[0]?.ok===true&&(await client.query(TABLES)).rows[0]?.ok===true&&good;
     }
     await client.query("ROLLBACK");
     if(good)code="";
    }
   }catch{code||="not_configured";}
   finally{await client?.end().catch(()=>{});}
  }
  if(code)ok=false;
  log({event:"m33_web_check",connection:name.toLowerCase(),ok:!code,...(code&&{code})});
 }
 if(users.length===2&&users[0]===users[1]){ok=false;log({event:"m33_web_check",ok:false,code:"distinct_logins_required"});}
 return ok?0:1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)process.exit(await main());
