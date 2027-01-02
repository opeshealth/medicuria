// deploy/release/deploy.sh and rollback.sh against a pretend docker and a small made-up release: the dry run changes nothing, the backup is read back
// before anything is touched, databases and services go in the right order, and a failure goes back by itself. Neither the real docker nor any
// server is ever reached: the pretend tools are put first inside every bash (Git Bash puts its own curl before the PATH it is given), and the sign-in
// address is a closed port of this machine, so a real curl would fail instead of asking a hospital.
import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {chmodSync,cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {delimiter,join} from "node:path";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url)),SHA="a".repeat(40);
const bash=process.platform==="win32"?["C:/Program Files/Git/bin/bash.exe"].find(existsSync)??"bash":"bash";
const posix=p=>p.replaceAll("\\","/").replace(/^([A-Za-z]):/,(_,d)=>process.platform==="win32"?`/${d.toLowerCase()}`:`${d}:`);

// Every call is written to $FAKE/calls in one line; what a service runs is kept in $FAKE/image-<service>.
const DOCKER=String.raw`#!/usr/bin/env bash
RUNS=" staff-signin oidc-issuer operations-core privacy-core clinical-core pharmacy-core hr-payroll-core m07-nutrition-delivery audit-core audit-relay portal-core tls-edge web "
F=$FAKE; all="$*"
note() {
  echo "$*" >> "$F/calls"; echo "$MEDICURIA_BACKUP_HOST_DIR" > "$F/backup-place"
  # A step that takes a moment, and the signal in the middle of it, to the script that was started ($FAKE/started), once.
  if [ -n "$SIGNAL" ] && [ "$*" = "$SIGNAL_AT" ] && [ ! -f "$F/signalled" ] && { [ -z "$SIGNAL_AFTER" ] || grep -qx "$SIGNAL_AFTER" "$F/calls"; }; then
    : > "$F/signalled"; echo "signal sent" >> "$F/calls"; kill -s "$SIGNAL" "$(cat "$F/started")"; command -p sleep 1; echo "step finished" >> "$F/calls"
  fi
}
case "$MEDICURIA_DEPLOY_OFFLINE $all" in "1 login"*|"1 manifest"*|"1 pull"*|"1 compose"*" pull --quiet"*) note REGISTRY ;; esac
case "$1 $2" in
 "tag "*) [ -n "$BUILDING" ] || { [ "$2" != gone ] || exit 1; echo "$2" > "$F/recorded-$(tr -c "a-z0-9\n" _ <<<"$3")"; exit 0; }; case "$BUILDING" in 1) i=\${3#*medicuria-}; note "docker $all"; cat "$F/label-\${2}" 2>/dev/null > "$F/label-\${i%%:*}" || echo "$2" > "$F/label-\${i%%:*}" ;; esac; exit 0 ;;
 "volume inspect") exit 1 ;; "volume ls"|"network ls") case "$all" in *project=medicuria-rehearsal-*) p=$(sed 's/.*project=//' <<<"$all"); [ ! -f "$F/copy" ] || { [ "$1" = network ] && echo "\${p}_backend" || echo "\${p}_secrets"; }; exit 0 ;; *name=*) exit 0 ;; esac; [ "$1" != network ] || echo net1; exit 0 ;;
 "volume create") : > "$F/copy"; exit 0 ;; "volume rm"|"network rm") note "docker $all"; exit 0 ;; "manifest inspect"|"network disconnect") exit 0 ;;
 "image inspect") r=\${@: -1}; case "$all" in *image.revision*) i=\${r#*medicuria-}; i=\${i%%:*}; if [ -f "$F/label-$i" ]; then cat "$F/label-$i"; elif [ "$r" = "$OLD_REV" ]; then echo "$OLD_REV"; else echo "$LABEL"; fi; exit 0 ;; esac
   if [ -n "$BUILDING" ]; then i=\${r#*medicuria-}; [ -f "$F/label-\${i%%:*}" ]; exit $?; fi
   case "$all" in *RepoDigests*) echo "ghcr.io/opeshealth/medicuria-x@sha256:0" ;; *) echo new ;; esac; exit 0 ;;
esac
case "$1" in
 restart) note "restart \${2#c-}"; exit 0 ;;
 info) exit 0 ;;
 rm) note "docker $all"; exit 0 ;;
 ps) [ -z "$NO_CLINICIANS_STEP" ] || case "$all" in *service=job-clinicians-init*) exit 0 ;; esac; case "$all" in *health=unhealthy*) exit 0 ;; *working_dir*) echo "$F/old/deploy/synthetic"; exit 0 ;; esac
     s=$(sed -n 's/.*compose.service=\([a-z0-9-]*\).*/\1/p' <<<"$all"); if [ -n "$ALSO_LOST_AFTER" ] && [ "$s" = "$ALSO" ]; then grep -qx "$ALSO_LOST_AFTER" "$F/calls" || echo "c-$s"; exit 0; fi; [[ "$RUNS" != *" $s "* ]] || echo "c-$s"; exit 0 ;;
 inspect) s=\${@: -1}; s=\${s#c-}; img=$(cat "$F/image-$s" 2>/dev/null || echo old)
   case "$3" in '{{.Image}}') echo "$img" ;; '{{.Config.Image}}@{{.Image}}') echo "medicuria/$s@$img" ;;
     *State.StartedAt*) case "$s" in *-init|*-authority) echo "exited none 0 2026-01-01T00:00:00Z" ;; *) echo "running healthy 0 2026-01-01T00:00:00Z" ;; esac ;; *) echo 0 ;; esac; exit 0 ;;
 run) case "$all" in *TOKEN_CHECK_ONLY*) cat >/dev/null; i=$(cat "$F/image-oidc-issuer" 2>/dev/null || echo old); c=$(cat "$F/image-clinical-core" 2>/dev/null || echo old); note "token check $i $c"
   [ "$i $c" != "new old" ] && [ "$i" != "$TOKEN_REFUSED" ] ;; *"czf -"*) tar czf - -C "$F/secrets" . ;; *) note "docker run rehearsal" ;; esac; exit $? ;;
 exec) cat >/dev/null; case "$all" in *"count(*)"*) echo 1 ;; esac; exit 0 ;;
esac
if [ -n "$BUILDING" ]; then case "$all" in *" build "*|"build "*) i=\${@: -1}; [ "$1" != build ] || i=migrator; note "built $i"; [ "$i" != "$SLOW" ] || { echo "MemAvailable: 1000 kB" > "$F/meminfo"; /bin/sleep 5 2>/dev/null || command -p sleep 5; }; echo "$MEDICURIA_REVISION" > "$F/label-$i"; exit 0 ;; esac; fi
[ "$1" = compose ] || { echo "pretend docker: $all" >&2; exit 9; }
case "$all" in
 *"FROM bed_assignments"*) echo "$BED"; exit 0 ;; *pg_stat_activity*) echo "\${RELAY:-1}"; exit 0 ;; *portal-dispatcher.sh*) note "portal relay login"; exit 0 ;;
 *query_to_xml*) echo "one public.a \${ROWS:-3}"; if grep -q identity "$F/calls"; then echo "one public.b \${ROWS_AFTER:-3}"; else echo "one public.b 3"; fi; exit 0 ;;
 *" exec -T postgres psql"*) cat >/dev/null; exit 0 ;; *" logs "*) echo "payment question: answered"; exit 0 ;;
 *"hospital-mode.sh mode"*) echo "\${KEYS_MODE:-test}"; exit 0 ;; *"hospital-mode.sh refresh"*) note "service list"; exit 0 ;;
 *force-rls-check.sh*) note "forced row security"; exit "\${RLS:-0}" ;;
 *"secrets-init -s before"*|*"secrets-init -s after"*) cat >/dev/null; [ -z "$NO_SETTINGS" ]; exit $? ;;
 *" config operations-core web"*) [ -n "$NO_LINKS" ] || printf "      %s\n" "MEDICURIA_OPERATIONS_INSURANCE_BASE_URL: https://insurance.test:8443" "MEDICURIA_INSURANCE_OIDC_AUDIENCE: a"; exit 0 ;;
 *" config --services"*) echo clinical-core; echo job-clinicians-init; echo audit-links-init; [ -z "$ALSO" ] || echo "$ALSO"; exit 0 ;; *" config"*) echo clinical-core; exit 0 ;; *" pull"*) exit 0 ;;
 *" ps -q"*) s=\${@: -1}; [[ "$RUNS" != *" $s "* ]] || echo "c-$s"; exit 0 ;;
 *" up -d"*) s=\${@: -1}; note "up $s"; [ "$s" != "$UP_FAILS" ] || case "$all" in *release-recorded*) exit 1 ;; esac; rec=$(tr ' ' '\n' <<<"$all" | grep release-recorded | tail -n1)
   if [ -n "$rec" ]; then cat "$F/recorded-$(sed -n "s/^  $s: { image: \"\([^\"]*\)\".*/\1/p" "$rec" | tr -c "a-z0-9\n" _)"; else case "$all" in *compose.images.yaml*) echo new ;; *) echo old ;; esac; fi > "$F/image-$s"; exit 0 ;;
 *"/opt/medicuria/migrate.sh"*) db=$(sed -n 's/.*PGDATABASE=\([a-z_]*\).*/\1/p' <<<"$all"); host=$(sed -n 's/.*PGHOST=\([A-Za-z0-9-]*\).*/\1/p' <<<"$all")
   [ "$host" = postgres ] || host=copy; [[ "$all" != *"-p medicuria-rehearsal-"* ]] || host=copy2
   note "migrate $host $db"; [ "$host $db" != "$FAIL_AT" ] || { echo "ERROR in a migration" >&2; exit 3; }; exit 0 ;;
 *--entrypoint\ sh\ migrator*) case "$all" in *to_regclass*) echo f ;; *) cat >/dev/null; note "ledger" ;; esac; exit 0 ;;
 *role_passwords*) printf '%s\n' "audit_synthetic_test r" "clinical_synthetic_test r" "hr_synthetic_test r" "operations_synthetic_test r" "pharmacy_synthetic_test r" "privacy_synthetic_test r" "portal_synthetic_test r" "specialty_synthetic_test r"; exit 0 ;;
 *pg_dumpall*) note backup; for d in postgres audit_synthetic_test clinical_synthetic_test hr_synthetic_test operations_synthetic_test portal_synthetic_test privacy_synthetic_test specialty_synthetic_test $DUMP_LAST; do echo "\\connect $d"; done
   echo "-- PostgreSQL database cluster dump complete"; exit 0 ;;
 *"DROP TRIGGER IF EXISTS access_request_waits"*) note "access notices off"; exit 0 ;; *"identity_synthetic_test -c SET ROLE"*) cat >/dev/null; note "access notices on"; exit 0 ;; *pg_trigger*) echo 0; exit 0 ;;
 *"clinical_synthetic_test -f -"*|*"_synthetic_test -f -"*) sql=$(cat); case "$sql" in *default_transaction_read_only*) grep -oE "^SELECT [0-9]+,'[^']+'" <<<"$sql" | sed -E "s/SELECT ([0-9]+),'(.*)'/\\1|\\2|ok|/" | { [ -z "$LEFT_OUT" ] || ! grep -qx "audit links" "$F/calls" || NOT_THERE=$LEFT_OUT; [ -z "$NOT_THERE" ] && cat || sed "s#$NOT_THERE|ok|#$NOT_THERE|MISSING|table a#"; }; exit 0 ;; *) note "kitchen feed"; exit 0 ;; esac ;;
 *medicuria_identity.job_access*) awk -F'|' '!/^#/&&$2!=""{print $2}' "$F/new/deploy/synthetic/init/job-access.catalog" | grep -vx "\${JOB_GONE:-none}"; exit 0 ;;
 *to_regclass*) if grep -qE "migrate (copy2|postgres) audit" "$F/calls"; then echo t; else echo f; fi; exit 0 ;;
 *"SELECT file FROM medicuria_migrator.applied"*) s=$(sed -n 's/.*db-init .* sh \([a-z]*\)_synthetic_test .*/\1/p' <<<"$all"); s=$(ls -d "$F"/new/services/$s-*core | head -n1); (cd "$s/db"; ls migration/*.sql runtime-authority/*.sql 2>/dev/null); exit 0 ;; *"FROM signin_migrations"*) ls "$F/new/services/staff-signin/db/migration"; exit 0 ;;
 *"FROM pg_database"*) printf '%s\n' postgres audit_synthetic_test clinical_synthetic_test hr_synthetic_test operations_synthetic_test portal_synthetic_test privacy_synthetic_test specialty_synthetic_test pharmacy_synthetic_test; exit 0 ;;
 *"FROM pg_roles"*) echo 1; exit 0 ;;
 *"GRANT CONNECT"*) cat >/dev/null; note "capture $(sed -n 's/.*DATABASE \([a-z]*\)_.*/\1/p' <<<"$all")"; exit 0 ;;
 *mode=o*) cat >/dev/null; m=$(sed -n 's/.*mode=\([onf]*\).*/\1/p' <<<"$all"); note "payment rules $m"; echo "payment rules switched $m: 0"; exit 0 ;;
 *"secrets-init -s "*) cat >/dev/null; note "rights $(sed -n 's/.*init -s \([a-z]*\) .*/\1/p' <<<"$all")" ;;
 *refresh-personas.sh*) note "roles refreshed" ;; *care-consent-link.sh*) note "consent link"; echo "care consent link: unchanged" ;; *hr-signin-link.sh*) echo "hr sign-in link: unchanged" ;; *portal-signin-link.sh*) echo "portal sign-in link: unchanged" ;; *audit-signin-link.sh*) echo "audit sign-in link: unchanged" ;; *second-jobs-link.sh*) echo "second jobs link: unchanged" ;; *witness-keys.sh*) echo "witness keys: unchanged" ;;
 *" identity-init"*) note "identity"; [ -z "$IDENTITY_SAYS" ] || echo "$IDENTITY_SAYS" >&2 ;; *refresh-ops-grants.sh*) note "operations grants" ;; *audit-links-init*) note "audit links" ;;
esac
exit 0
`.replaceAll("\\${","${");

const FILES={ // service: [files of the release that runs, new files]
 "operations-core":[["migration/V001__a.sql"],["migration/V1325__stay.sql"]],
 "clinical-core":[["migration/V001__a.sql"],["migration/V1231__bed.sql","migration/V1300__x.sql","runtime-authority/R1231__bed.sql"]],
 "pharmacy-core":[["migration/V001__a.sql"],["migration/V568__w.sql"]],"hr-payroll-core":[["migration/V001__a.sql"],[]],
 "privacy-core":[["migration/V001__a.sql"],["migration/V011__a.sql"]],"specialty-core":[["migration/V001__a.sql"],[]],"portal-core":[["migration/V001__a.sql"],["migration/V561__c.sql"]],
 "audit-core":[["migration/V001__a.sql"],["migration/V008__s.sql"]],"staff-signin":[["migration/V001__a.sql"],[]]};
function release({args=[],env={},extra=[],files={},after,live}={}){
 const dir=mkdtempSync(join(tmpdir(),"release-")),put=(p,s)=>{mkdirSync(join(dir,p,".."),{recursive:true});writeFileSync(join(dir,p),s);};
 try{
  for(const d of ["release","synthetic"])cpSync(join(root,"deploy",d),join(dir,"new/deploy",d),{recursive:true});
  for(const f of ["m04_nutrition_context_delivery.sql","m04_nutrition_context_backfill.sql"])put(`new/deploy/production/commissioning/${f}`,"SELECT 1;\n");
  for(const f of ["set-urgent-alert-receivers.sh","check-links.sh"])put(`new/deploy/synthetic/${f}`,"exit 0\n"); // they have tests of their own
  put("new/registers/published-images.json",JSON.stringify({images:["clinical-core","web","migrator"].map(name=>({name}))},null,1));
  cpSync(join(root,"deploy/synthetic/oidc-issuer"),join(dir,"old/deploy/synthetic/oidc-issuer"),{recursive:true}); // unchanged since the old release
  for(const f of ["compose.yaml","readiness.sh"])cpSync(join(root,"deploy/synthetic",f),join(dir,"old/deploy/synthetic",f));
  for(const [s,[had,more]] of Object.entries(FILES)){
   for(const f of had)for(const r of ["old","new"])put(`${r}/services/${s}/db/${f}`,"SELECT 1;\n");
   for(const f of more)put(`new/services/${s}/db/${f}`,f.includes("V1231")?"CREATE FUNCTION bed_release_payment_checked() ...\n":"SELECT 1;\n");
  }
  for(const f of ["clinical__m19_capture.sql","pharmacy__m19_capture.sql"])put(`new/services/operations-core/db/source-authority/${f}`,"SELECT 1;\n");
  for(const f of ["db/postgres_password","db/role_passwords","issuer/personas.txt","clinical-core/roster.txt","staff-signin/service.env"])put(`secrets/${f}`,"x\n");
  if(!env.NO_RELAY)put("secrets/audit-relay/relay.json",JSON.stringify({sources:"x".repeat(200)}));
  put("new/services/clinical-core/db/apply-together.txt","1231\n");
  put("new/registers/release-files.txt","services/clinical-core/db/migration/V1231__bed.sql\r\ndeploy/release/deploy.sh\n"+(env.FORGOTTEN?env.FORGOTTEN+"\n":""));
  if(env.GONE)rmSync(join(dir,"new",env.GONE));
  for(const f of extra)put(`new/services/${f}`,"SELECT 1;\n");
  for(const [f,text] of Object.entries(files))put(f,text);
  mkdirSync(join(dir,"backups"),{recursive:true});mkdirSync(join(dir,"live-root"));put("live.env","A=1\n");put("calls","");
  put("bin/docker",DOCKER);put("bin/curl",'#!/usr/bin/env bash\n[ -z "$PAGE_DOWN" ] || { grep -q "$PAGE_DOWN" "$FAKE/calls" && { printf 502; exit 0; }; }\nprintf 200\n');put("bin/sleep","#!/bin/sh\nexit 0\n");
  put("first.sh",'PATH="$FAKE/bin:$PATH"\n');
  put("start.sh",'echo $$ > "$FAKE/started"; exec bash "$@"\n'); // the process a signal is sent to
  for(const f of ["deploy-release.sh"])cpSync(join(root,"deploy/live",f),join(dir,"new/deploy/live",f));
  for(const b of ["docker","curl","sleep"])chmodSync(join(dir,"bin",b),0o755);
  const run={encoding:"utf8",timeout:900000,env:{...process.env,PATH:join(dir,"bin")+delimiter+process.env.PATH,FAKE:posix(dir),BASH_ENV:posix(join(dir,"first.sh")),
   MEDICURIA_SIGNIN_URL:"http://127.0.0.1:9/staff-signin/",FAIL_AT:"none",DUMP_LAST:"pharmacy_synthetic_test",MEDICURIA_SWAP_MODE:"recreate",MEDICURIA_LIVE_ROOT:posix(join(dir,"live-root")),MEDICURIA_LIVE_ENV:posix(join(dir,"live.env")),
   MEDICURIA_LIVE_BACKUP_DIR:posix(join(dir,"backups")),MEDICURIA_BASELINE_SERVICES:posix(join(dir,"old/services")),MEDICURIA_DEPLOY_MIN_FREE_GB:"0",...env}};
  // Nothing starts unless a bash inside a bash finds the pretend tools.
  put("which.sh","command -v docker curl; bash -c 'command -v docker curl'\n");
  const tools=spawnSync(bash,[join(dir,"which.sh").replaceAll("\\","/")],run).stdout.trim().split("\n");
  assert.deepEqual(tools,["docker","curl","docker","curl"].map(t=>`${posix(dir)}/bin/${t}`),"the pretend tools come first");
  if(args[0]==="--tools-only")return {tools};
  if(after){ // a rollback by hand of a finished release
   put("backups/release-previous-1.env",["clinical_core","oidc_issuer"].map(s=>`IMAGE_${s}=x@old\n`).join("")+`PREVIOUS_MODE=local\nPREVIOUS_STACK=${posix(join(dir,"old/deploy/synthetic"))}\n`+(after.keep?`KEEP_SERVICE=${after.keep}\n`:"")+(env.RULES_NEW?"PAYMENT_RULES_NEW=1\n":"")+(env.NOTICES_NEW?"ACCESS_NOTICES_NEW=1\n":""));
   for(const s of ["clinical-core","oidc-issuer"])put(`image-${s}`,"new\n");
  }
  const r=spawnSync(bash,after?[join(dir,"new/deploy/release/rollback.sh").replaceAll("\\","/"),"--target","live"]:[join(dir,"start.sh").replaceAll("\\","/"),...(live?[join(dir,"new/deploy/live/deploy-release.sh").replaceAll("\\","/"),SHA]:[join(dir,"new/deploy/release/deploy.sh").replaceAll("\\","/"),SHA,"--target","live"]),...(args.includes("--rehearse")?[]:["--baseline-ledger"]),...args],run);
  // What still runs with the paths of this release (Git Bash and Linux both have /proc).
  const left=env.SIGNAL?spawnSync(bash,["-c",'for p in /proc/[0-9]*; do [ "$p" = "/proc/$$" ] || tr "\\0" " " < "$p/cmdline" 2>/dev/null | grep -F "$1/" ; done; true',"x",posix(dir)],{encoding:"utf8"}).stdout.trim():"";
  const images=Object.fromEntries(readdirSync(dir).filter(f=>f.startsWith("image-")).map(f=>[f.slice(6),readFileSync(join(dir,f),"utf8").trim()]));
  return {left,place:existsSync(join(dir,"backup-place"))?readFileSync(join(dir,"backup-place"),"utf8").trim().replace(posix(dir),""):"",link:existsSync(join(dir,"live-root/current")),code:r.status,out:r.stdout+r.stderr,calls:readFileSync(join(dir,"calls"),"utf8").trim().split("\n").filter(Boolean),backups:readdirSync(join(dir,"backups")),states:readdirSync(join(dir,"backups")).filter(f=>f.startsWith("release-previous-2")).map(f=>readFileSync(join(dir,"backups",f),"utf8")),image:s=>images[s]??"old"};
 }finally{rmSync(dir,{recursive:true,force:true});}
}
const inOrder=(calls,...want)=>{let at=-1;for(const w of want){const i=calls.indexOf(w,at+1);assert.ok(i>at,`${w} comes after the step before it\n${calls.join("\n")}`);at=i;}};

test("only the pretend docker and curl can be reached from here",()=>assert.equal(release({args:["--tools-only"]}).tools.length,4));
test("a dry run names exactly the files that are waiting, and changes nothing",()=>{
 const r=release({args:["--dry-run"]});
 assert.equal(r.code,0,r.out);
 for(const f of ["clinical_synthetic_test migration/V1231__bed.sql","clinical_synthetic_test runtime-authority/R1231__bed.sql","operations_synthetic_test migration/V1325__stay.sql","audit_synthetic_test migration/V008__s.sql"])assert.ok(r.out.includes(f),r.out);
 assert.ok(!r.out.split("to apply, each file once:")[1].includes("V001__a.sql"),"a file of the running release is not listed");
 assert.deepEqual(r.calls,["token check old old"]);assert.deepEqual(r.backups,[]);
});
test("a migration that nothing applies is named and the script does not start",()=>{
 for(const f of ["identity/db/new_right_v1.sql","new-core/db/migration/V001__a.sql","operations-core/db/source-authority/hr__m19_capture.sql","clinical-core/db/migration/1400__a.sql"]){
  const r=release({args:["--dry-run"],extra:[f]});
  assert.notEqual(r.code,0);assert.ok(r.out.includes(f),r.out);assert.match(r.out,/nothing applies the files above/);
 }
});
test("a change of a service without a place in the order stops the script, and so does an edited migration",()=>{
 for(const [files,why] of [[{"new/services/new-client/src/main/A.java":"x"},/new-client\/src\/main\/A\.java \(no service in the swap order runs it\)/],
  [{"new/services/clinical-core/db/migration/V001__a.sql":"SELECT 2;\n"},/V001__a\.sql \(applied already; it must stay as it was\)/]]){
  const r=release({args:["--dry-run"],files});
  assert.notEqual(r.code,0,r.out);assert.match(r.out,why);
 }
 const r=release({args:["--dry-run"],files:{"new/services/clinical-core/src/main/A.java":"x"}});
 assert.equal(r.code,0,r.out);assert.match(r.out,/services with changes since .*: clinical-core/);
});
test("without the settings that ask billing the script does not start; the check names them and prints no value",()=>{
 const r=release({args:["--dry-run"],env:{NO_SETTINGS:"1"}});assert.notEqual(r.code,0);assert.match(r.out,/nobody waits for a payment/);
 const dir=mkdtempSync(join(tmpdir(),"settings-")),put=(p,s)=>{mkdirSync(join(dir,p,".."),{recursive:true});writeFileSync(join(dir,p),s);};
 const sh=a=>spawnSync(bash,["-s",a],{encoding:"utf8",input:readFileSync(join(root,"deploy/release/settings-check.sh"),"utf8").replaceAll("\r",""),env:{...process.env,MEDICURIA_SECRETS_DIR:posix(dir)}});
 try{
  put("clinical-core/service.env","ORIGIN ISSUER AUDIENCE SERVICE_ACTOR_ID TOKEN_ENDPOINT CLIENT_ID CLIENT_SECRET_FILE CELL_ID TENANT_ID".split(" ").map(n=>`export MEDICURIA_M03_CLEARANCE_${n}='v'\n`).join(""));
  put("clinical-core/m03_clearance_client_secret","topsecret");put("issuer/service_clients","medicuria-synthetic-m03-clearance|topsecret|a\n");
  put("operations-core/service.env","export "+"CELL TENANT FACILITY FROM DB_PASSWORD".split(" ").map(n=>`MEDICURIA_M19_CAPTURE_${n}='topsecret'`).join(" ")+"\n");
  assert.equal(sh("before").status,0,sh("before").stderr);
  put("operations-core/service.env","export MEDICURIA_M19_CAPTURE_CELL='topsecret' MEDICURIA_M19_CAPTURE_TENANT=''\n");
  const bad=sh("before");assert.equal(bad.status,1);assert.match(bad.stderr,/MEDICURIA_M19_CAPTURE_TENANT in/);assert.match(bad.stderr,/CAPTURE_DB_PASSWORD/);assert.doesNotMatch(bad.stderr,/topsecret|CAPTURE_CELL/);
  const after=sh("after");assert.equal(after.status,1);
  // A clinic session can only wait for its payment when the specialty service reaches billing: the release stops without that link.
  assert.match(after.stderr,/MEDICURIA_SPECIALTY_BILLING_SERVICE_ACTOR_ID in/);assert.match(after.stderr,/specialty-core\/billing_client_secret/);assert.match(after.stderr,/medicuria-synthetic-m17-sessions/);
  put("pharmacy-core/service.env","export MEDICURIA_M13_M19_BASE_URL='v' MEDICURIA_M13_M19_AUDIENCE='v'\n");put("issuer/exchange_clients","medicuria-synthetic-m13-release|medicuria-synthetic-operations\n");
  put("specialty-core/service.env","export MEDICURIA_SPECIALTY_BILLING_SERVICE_ACTOR_ID='v' MEDICURIA_SPECIALTY_BILLING_SCOPES='v:v'\n");put("specialty-core/billing_client_secret","topsecret");
  put("issuer/service_clients","medicuria-synthetic-m17-sessions|topsecret|a|c|f|m19:session_capture|x\n");
  assert.equal(sh("after").status,0,sh("after").stderr);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test("without the address of the insurance service the release stops before anything is changed; demo and live get it from the same compose file",()=>{
 const r=release({args:["--dry-run"],env:{NO_LINKS:"1"}});
 assert.notEqual(r.code,0);assert.match(r.out,/missing: MEDICURIA_OPERATIONS_INSURANCE_BASE_URL/);assert.match(r.out,/insurer's share of a bill is checked by nobody/);assert.deepEqual(r.calls,[]);
 const check=input=>spawnSync(bash,[posix(join(root,"deploy/release/settings-check.sh")),"links"],{encoding:"utf8",input});
 const compose=readFileSync(join(root,"deploy/synthetic/compose.e2e.yaml"),"utf8").replaceAll("\r","");
 assert.equal(check(compose).status,0,check(compose).stderr);
 const bad=check(compose.replace(/(MEDICURIA_OPERATIONS_INSURANCE_BASE_URL:).*/,'$1 ""'));
 assert.equal(bad.status,1);assert.match(bad.stderr,/OPERATIONS_INSURANCE_BASE_URL/);
 assert.doesNotMatch(readFileSync(join(root,"deploy/synthetic/compose.live.yaml"),"utf8"),/INSURANCE_BASE_URL/,"live takes nothing away");
 const code=readFileSync(join(root,"deploy/release/deploy.sh"),"utf8");
 assert.equal(code.split("FILES=(compose.yaml compose.e2e.yaml").length-1,3,"demo, live and the rehearsal all start from it");
});
test("every job that may type an insurer's share may also read what was agreed with the insurer",()=>{
 const read=f=>readFileSync(join(root,"deploy/synthetic/init",f),"utf8").replaceAll("\r","").split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));
 const holds=new Map(),add=(who,service,rights)=>{for(const x of (rights??"").split(","))holds.set(who,(holds.get(who)??new Set()).add(service+" "+x.trim()));};
 for(const [who,service,,rights] of read("pilot-roles.catalog"))add(who,service,rights);
 for(const [,who,,service,rights] of read("personas.catalog"))add(who,service,rights);
 for(const [who,service,rights] of read("retired-grants.catalog"))for(const x of rights.split(","))holds.get(who)?.delete(service+" "+x);
 const jobs=new Map(read("job-accounts.catalog").map(l=>[l[0],l[2].split(/[,;]/).filter(Boolean)]));
 const of=who=>jobs.has(who)?new Set(jobs.get(who).flatMap(m=>[...of(m)])):holds.get(who)??new Set();
 const typing=[...jobs.keys()].filter(j=>of(j).has("operations m19:payer_share"));
 assert.ok(typing.length>=2,typing.join());
 for(const j of typing)assert.ok(of(j).has("insurance m20:read"),j);
});
test("a rehearsal does everything twice on its own copy, swaps nothing, compares the rows and removes only the copy",()=>{
 const backup={"backups/pre-release-1.sql":"x\n"};
 let r=release({args:["--rehearse"],files:backup});
 assert.equal(r.code,0,r.out);assert.match(r.out,/REHEARSAL PASSED/);
 const own=c=>/^(migrate copy2 |ledger|rights save|roles refreshed|operations grants|consent link|identity|capture |kitchen feed|payment rules on|audit links|portal relay login|up postgres|docker (rm -fv|volume rm|network rm) .*|docker run rehearsal)/.test(c);
 assert.deepEqual(r.calls.filter(c=>!own(c)),[],"nothing else is done");
 for(const c of r.calls.filter(c=>/^docker (volume|network) rm/.test(c)))assert.match(c,/ medicuria-rehearsal-\d{8}-\d{6}_(secrets|backend)$/);
 assert.equal(r.calls.filter(c=>c==="migrate copy2 clinical_synthetic_test").length,2);assert.equal(r.calls.filter(c=>c==="identity").length,2);
 assert.deepEqual(r.backups,["pre-release-1.sql"]);
 r=release({args:["--rehearse"],files:backup,env:{ROWS_AFTER:"2"}});
 assert.notEqual(r.code,0);assert.match(r.out,/FEWER\s+one public\.b: 3 -> 2/);assert.ok(r.calls.some(c=>c.startsWith("docker volume rm medicuria-rehearsal-")));
});
test("images made on the machine: no registry is asked, and an image without this commit in its label is refused",()=>{
 let r=release({args:["--images-local"],env:{LABEL:SHA,RELAY:"0",BED:"bed1"}});
 assert.equal(r.code,0,r.out);assert.match(r.out,/on this machine, made from this release/);assert.match(r.out,/WARNING: the relay of the portal choices does not run/);assert.match(r.out,/WARNING: 1 patient\(s\) in a bed are not known to billing/);assert.ok(!r.calls.includes("REGISTRY"),r.calls.join("\n"));
 for(const LABEL of ["unknown","b".repeat(40)]){
  r=release({args:["--images-local","--dry-run"],env:{LABEL}});
  assert.notEqual(r.code,0);assert.match(r.out,/were not made from a{40}: clinical-core/);
 }
});
test("the build script: unchanged images get the tag, changed ones are built one at a time, it stops on little memory and goes on later",()=>{
 const dir=mkdtempSync(join(tmpdir(),"build-")),put=(p,s)=>{mkdirSync(join(dir,p,".."),{recursive:true});writeFileSync(join(dir,p),s);},OLD="b".repeat(40);
 try{
  for(const f of ["release/image-source.sh","live/build-images.sh"]){mkdirSync(join(dir,"new/deploy",f,".."),{recursive:true});cpSync(join(root,"deploy",f),join(dir,"new/deploy",f));}
  mkdirSync(join(dir,"new/deploy/synthetic"),{recursive:true});cpSync(join(root,"deploy/release/release-files.sh"),join(dir,"new/deploy/release/release-files.sh"));put("new/services/clinical-core/db/apply-together.txt","1231\n");put("new/registers/release-files.txt","deploy/live/build-images.sh\n");put("new/.release-sha",SHA+"\n");put("live.env","A=1\n");put("calls","");put("meminfo","MemAvailable: 8000000 kB\n");
  const names=["clinical-core","web","pg-ha","migrator"];
  put("new/registers/published-images.json",JSON.stringify({images:names.map(n=>({service:n,image:`ghcr.io/opeshealth/medicuria-${n}`,paths:[`src/${n}/`,"registers/published-images.json"]}))},null,1));
  for(const n of names)for(const r of ["new",`releases/${OLD.slice(0,9)}`])put(`${r}/src/${n}/a`,n==="web"&&r==="new"?"2":"1");
  put("image-clinical-core",OLD+"\n");put("image-web",OLD+"\n");put("bin/docker",DOCKER);put("first.sh",'PATH="$FAKE/bin:$PATH"\n');chmodSync(join(dir,"bin/docker"),0o755);
  const run=(args,env={})=>{const r=spawnSync(bash,[join(dir,"new/deploy/live/build-images.sh").replaceAll("\\","/"),...args],{encoding:"utf8",timeout:300000,env:{...process.env,PATH:join(dir,"bin")+delimiter+process.env.PATH,FAKE:posix(dir),
   BASH_ENV:posix(join(dir,"first.sh")),BUILDING:"1",OLD_REV:OLD,LABEL:"",SLOW:"",MEDICURIA_LIVE_ENV:posix(join(dir,"live.env")),MEDICURIA_RELEASES_DIR:posix(join(dir,"releases")),MEDICURIA_BUILD_MIN_FREE_GB:"0",MEDICURIA_BUILD_WATCH_SECONDS:"1",
   MEDICURIA_MEMINFO:posix(join(dir,"meminfo")),...env}});return {code:r.status,out:r.stdout+r.stderr,calls:readFileSync(join(dir,"calls"),"utf8").trim().split("\n").filter(Boolean)};};
  assert.equal(run(["c".repeat(40)]).code,1);assert.match(run([SHA,"nothing"]).out,/no image nothing/);
  let r=run([SHA],{SLOW:"web"});
  assert.equal(r.code,1,r.out);assert.match(r.out,/clinical-core: unchanged/);assert.match(r.out,/web: STOPPED, only 0 MB of memory free/);assert.ok(!r.calls.includes("built migrator"));
  assert.deepEqual(r.calls,[`docker tag ${OLD} ghcr.io/opeshealth/medicuria-clinical-core:${SHA}`,"built web"]);
  rmSync(join(dir,"label-web"),{force:true});put("meminfo","MemAvailable: 8000000 kB\n");
  r=run([SHA]);
  assert.equal(r.code,0,r.out);assert.match(r.out,/clinical-core: already there/);assert.match(r.out,/web: built in/);assert.match(r.out,/migrator: built in/);assert.doesNotMatch(r.out,/pg-ha/);
  assert.deepEqual(r.calls.slice(2),["built web","built migrator"]);
 }finally{rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:1000});}
});
test("a file that was forgotten in the commit is named and nothing starts; so is a missing apply-together.txt",()=>{
 for(const [env,name] of [[{FORGOTTEN:"services/clinical-core/db/migration/V9__x.sql"},"V9__x.sql"],[{GONE:"services/clinical-core/db/apply-together.txt"},"apply-together.txt"]]){
  const r=release({args:["--dry-run"],env});
  assert.notEqual(r.code,0);assert.ok(r.out.includes("MISSING: ")&&r.out.includes(name),r.out);assert.deepEqual(r.calls,[]);
 }
});
test("the list of release files names every file on the disk; when this fails: bash deploy/release/release-files.sh write",()=>{
 const r=spawnSync(bash,["-c",`cd "$1" && eval "$(sed -n '/^present()/,/^}/p' deploy/release/release-files.sh | tr -d '\\r')" && present`,"x",posix(root)],{encoding:"utf8"});
 assert.equal(r.status,0,r.stderr);
 assert.deepEqual(r.stdout.split("\n").filter(Boolean),readFileSync(join(root,"registers/release-files.txt"),"utf8").split(/\r?\n/).filter(Boolean));
});
test("the last check: a step that needs no container does not take a good release back, any other missing service does",()=>{
 let r=release({env:{NO_CLINICIANS_STEP:"1"}});assert.equal(r.code,0,r.out);assert.match(r.out,/job-clinicians-init\s+ready\s+no container needed/);
 assert.match(r.states[0],/^ATTEMPT=done$/m);
 // Missing already at the start: nothing is touched, not even a backup is made; a dry run says the same.
 for(const args of [[],["--dry-run"]]){
  r=release({args,env:{ALSO:"scheduling-core"}});
  assert.notEqual(r.code,0);assert.match(r.out,/scheduling-core\s+NOT-READY missing[^]*FAILED: the running stack is not ready/);assert.deepEqual(r.calls,[]);assert.deepEqual(r.backups,[]);
 }
 // Lost during the release: the check at the end takes it back.
 r=release({env:{ALSO:"scheduling-core",ALSO_LOST_AFTER:"up web"}});
 assert.notEqual(r.code,0);assert.match(r.out,/scheduling-core\s+NOT-READY missing[^]*the whole stack is not ready/);assert.equal(r.image("web"),"old");
});
// The signal comes while a step runs that takes a moment and notes its own end: the step is finished, then the way back runs once, then nothing is left.
for(const [signal,code] of [["HUP",129],["INT",130],["TERM",143]])test(`${signal} at three moments: the step at hand is finished, the way back runs exactly once, the exit code is ${code}`,()=>{
 for(const [at,moment] of [["backup","before"],["up operations-core","between"],["token check new new","last"]]){
  const live=moment==="between"; // once through deploy-release.sh, the way it is started on the server, with the signal to that script
  const r=release({live,env:{SIGNAL:signal,SIGNAL_AT:at,SIGNAL_AFTER:moment==="last"?"up web":""}}),why=`${signal} ${moment}\n${r.out}\n${r.calls.join("\n")}`;
  assert.equal(r.code,code,why);assert.equal(r.calls.filter(c=>c==="signal sent").length,1,why);assert.equal(r.calls.filter(c=>c==="step finished").length,1,why);
  assert.equal(r.calls[r.calls.indexOf("signal sent")+1],"step finished",why);
  assert.equal(r.left,"",why);assert.equal(r.out.split("STOPPED from outside").length,2,why);assert.equal(r.link,false,why);
  assert.ok(r.backups.some(f=>f.startsWith("release-back-")),why);
  const once=c=>assert.equal(r.calls.filter(x=>x===c).length,1,`${c}: ${why}`);
  if(moment==="before"){
   assert.match(r.out,/FAILED before any service was swapped/,why);assert.ok(!r.calls.some(c=>/^(up |migrate|rights)/.test(c)),why);
   for(const s of r.states)assert.match(s,/^ATTEMPT=nothing changed$/m,why);
  }else{
   assert.equal(r.out.split("going back to the earlier services").length,2,why);once("rights restore");assert.match(r.states[0],/^ATTEMPT=open$/m,why);
   for(const s of ["staff-signin","oidc-issuer","web"])assert.equal(r.image(s),"old",`${s}: ${why}`);
   if(live){assert.ok(!r.calls.includes("migrate postgres clinical_synthetic_test"),why);assert.equal(r.image("operations-core"),"old",why);}
   else assert.equal(r.image("clinical-core"),"new",why);
  }
 }
});
test("a second attempt after an unfinished one goes back to the state before the first, and starts the recorded image, not a tag",()=>{
 const files={"backups/release-previous-1.env":"IMAGE_clinical_core=x@before\nIMAGE_operations_core=x@before\nIMAGE_staff_signin=x@before\nPREVIOUS_MODE=local\nRIGHTS_BEFORE=1\nKEEP_SERVICE=operations-core\nKEEP_SERVICE=clinical-core\nPAYMENT_RULES_NEW=1\nATTEMPT=open\n",
  "image-clinical-core":"first\n","image-operations-core":"first\n"};
 let r=release({files,env:{FAIL_AT:"postgres operations_synthetic_test"}});
 assert.notEqual(r.code,0);assert.match(r.out,/an earlier attempt did not finish/);
 const s=r.states[0];assert.match(s,/^IMAGE_clinical_core=x@before$/m);assert.equal(s.match(/^IMAGE_clinical_core=/gm).length,1);assert.match(s,/^IMAGE_web=/m);assert.match(s,/^RIGHTS_BEFORE=1$/m);assert.match(s,/^ATTEMPT=open$/m);
 assert.ok(!r.calls.includes("rights save"));assert.ok(!r.calls.includes("payment rules off"));
 assert.equal(r.image("clinical-core"),"first","kept by the first attempt");assert.equal(r.image("staff-signin"),"before","the recorded image");
});
test("what is taken as applied is printed and proved; the first file that left nothing stops the script before the backup",()=>{
 assert.match(release({args:["--dry-run"]}).out,/clinical-core\):\n  migration\/V001__a\.sql: found/);
 const r=release({env:{NOT_THERE:"migration/V001__a.sql"}});
 assert.notEqual(r.code,0);assert.match(r.out,/V001__a\.sql: MISSING table a/);assert.deepEqual(r.calls,[]);assert.deepEqual(r.backups,[]);
});
test("a backup that misses a database, or has no relay.json, stops the release before anything is touched",()=>{
 for(const [env,why] of [[{DUMP_LAST:""},/does not hold pharmacy_synthetic_test/],[{NO_RELAY:"1"},/does not hold audit-relay\/relay\.json/]]){
  const r=release({env});
  assert.notEqual(r.code,0);assert.match(r.out,why);assert.deepEqual(r.calls,["token check old old","backup"]);
 }
});
test("the order: rehearsal, sign-in, billing before care, pharmacy, the log engine, the screens last",()=>{
 const r=release();
 assert.equal(r.code,0,r.out);
 inOrder(r.calls,"backup","docker run rehearsal","migrate copy operations_synthetic_test","migrate copy clinical_synthetic_test","migrate copy audit_synthetic_test","rights save","roles refreshed","operations grants","consent link","up staff-signin",
  "migrate postgres operations_synthetic_test","up operations-core","migrate postgres privacy_synthetic_test","up privacy-core","identity","migrate postgres hr_synthetic_test","up hr-payroll-core","migrate postgres portal_synthetic_test","portal relay login","up portal-core","migrate postgres clinical_synthetic_test","capture clinical","kitchen feed","up clinical-core","payment rules on","token check old new","up oidc-issuer","token check new new",
  "migrate postgres pharmacy_synthetic_test","capture pharmacy","up pharmacy-core","migrate postgres specialty_synthetic_test","audit links","migrate postgres audit_synthetic_test","up audit-core","up audit-relay","up web");
 inOrder(r.calls,"migrate postgres clinical_synthetic_test","up m07-nutrition-delivery","up clinical-core","audit links");   // an earlier kitchen worker refuses allergies in words
 assert.equal(r.calls.filter(c=>c==="migrate postgres clinical_synthetic_test").length,1);assert.equal(r.calls.filter(c=>c==="migrate postgres portal_synthetic_test").length,1);
 assert.match(r.out,/clinical_synthetic_test: 4 files found/);assert.match(r.out,/signin_synthetic_test: 1 files found/);
 assert.deepEqual(r.calls.slice(-2),["up web","token check new new"]);
 assert.match(r.out,/beds and billing: every patient/);assert.match(r.out,/portal choices: the relay is running/);assert.match(r.out,/merged patient records: the relay is switched on/);
});
test("a feature that identity-init could not install fails the rehearsal and the release",()=>{
 const env={IDENTITY_SAYS:"WARNING: the list of jobs was not installed; new staff cannot be added until job-access.sh succeeds"};
 let r=release({args:["--rehearse"],files:{"backups/pre-release-1.sql":"x\n"},env});
 assert.notEqual(r.code,0);assert.match(r.out,/NOT-READY identity: the list of jobs was not installed/);assert.match(r.out,/REHEARSAL FAILED/);assert.doesNotMatch(r.out,/REHEARSAL PASSED/);
 r=release({env});
 assert.notEqual(r.code,0);assert.match(r.out,/NOT-READY identity: the list of jobs/);assert.doesNotMatch(r.out,/8\/8 done/);
 assert.ok(!r.calls.includes("migrate postgres clinical_synthetic_test"),"it stops there, before the care services");assert.equal(r.image("staff-signin"),"old");
});
test("the last check finds a job that is not installed and a file of this release that left nothing; one of an earlier release is only named",()=>{
 let r=release({env:{JOB_GONE:"JOB_CASHIER"}});
 assert.notEqual(r.code,0);assert.match(r.out,/NOT-READY identity: these jobs cannot be given to new staff: JOB_CASHIER/);assert.equal(r.image("web"),"old");
 r=release({env:{LEFT_OUT:"V1300__x.sql"}});
 assert.notEqual(r.code,0);assert.match(r.out,/NOT-READY clinical_synthetic_test migration\/V1300__x\.sql: table a/);assert.equal(r.image("web"),"old");
 r=release({env:{LEFT_OUT:"V001__a.sql"}});
 assert.equal(r.code,0,r.out);assert.match(r.out,/CHECK BY HAND clinical_synthetic_test migration\/V001__a\.sql/);
});
test("after the first release the sign-in service comes last: an earlier web app does not send it the token of the person",()=>{
 const route='@PostMapping("/internal/session-start")\n',at="services/staff-signin/src/main/java/org/medicuria/signin/SessionController.java";
 const r=release({files:{[`old/${at}`]:route,[`new/${at}`]:route}});
 assert.equal(r.code,0,r.out);inOrder(r.calls,"up operations-core","up web","up staff-signin");assert.equal(r.calls.filter(c=>c==="up staff-signin").length,1);
});
test("an undo file is accepted when its migration is there, and every new migration of the second release has one",()=>{
 let r=release({args:["--dry-run"],extra:["clinical-core/db/undo/U1300__x.sql"]});
 assert.equal(r.code,0,r.out);assert.ok(!r.out.includes("U1300"),"it is not in the plan");
 r=release({args:["--dry-run"],extra:["clinical-core/db/undo/U1301__x.sql"]});assert.notEqual(r.code,0);assert.match(r.out,/undo\/U1301__x\.sql/);
 // From these numbers on (release 1 ends just below them).
 for(const [s,from] of Object.entries({"clinical-core":1393,"operations-core":1392,"portal-core":562,"specialty-core":111,"staff-signin":441})){
  const list=d=>readdirSync(join(root,"services",s,"db",d)).filter(f=>f.endsWith(".sql")),undo=list("undo");
  const last=list("migration").filter(f=>Number(f.match(/^V(\d+)__/)[1])>=from);assert.ok(last.length,s);
  for(const f of last)assert.ok(undo.includes(f.replace(/^V/,"U")),`${s} ${f} has no undo file`);
 }
});
test("the wider limit on rights: operations first, then the identity file, before the files that add rights; the job buttons are left as the hospital set them",()=>{
 const init=readFileSync(join(root,"deploy/synthetic/init/identity-init.sh"),"utf8"),at=f=>{const i=init.indexOf(` ${f}_v1`);assert.ok(i>0,f);return i;};
 assert.ok(at("job_roles")<at("rights_ceiling")&&at("rights_ceiling")<at("job_roles_activity_log")&&at("rights_ceiling")<at("job_roles_added_rights"));
 const code=readFileSync(join(root,"deploy/release/deploy.sh"),"utf8").replaceAll("\r","");
 inOrder(code.split("\n").map(l=>l.trim()),"migrate operations_synthetic_test","swap operations-core","identity_step","swap m33-grant-sync",'swap "${G_CARE[@]}"');
 for(const f of ["release/deploy.sh","release/rollback.sh","release/settings-check.sh","live/deploy-release.sh","live/rollback-release.sh"])assert.doesNotMatch(readFileSync(join(root,"deploy",f),"utf8"),/DEMO_LOGIN_FOR/,f);
 assert.match(readFileSync(join(root,"deploy/synthetic/compose.live.yaml"),"utf8"),/MEDICURIA_DEMO_LOGIN_FOR: \$\{MEDICURIA_DEMO_LOGIN_FOR:-/);
});
test("a migration that the hospital's own data refuses is found on the copy: nothing on the running stack is touched",()=>{
 const r=release({env:{FAIL_AT:"copy clinical_synthetic_test"}});
 assert.notEqual(r.code,0);
 assert.ok(!r.calls.some(c=>/^(up |migrate postgres|roles)/.test(c)),r.calls.join("\n"));
 assert.ok(r.calls.some(c=>c.startsWith("docker rm -fv medicuria-rehearsal-")),"the copy is removed");
});
const NOTICES={files:{"new/services/identity/db/access_request_notice_v1.sql":"SELECT 1;\n"},env:{PAGE_DOWN:"access notices on"}};
test("the notices of access requests follow the new sign-in service, and go again when the release that brought them goes back",()=>{
 const r=release(NOTICES);
 assert.notEqual(r.code,0);inOrder(r.calls,"up staff-signin","up web","access notices on","access notices off","up staff-signin");
});
test("notices of access requests that an earlier release brought stay when this one goes back",()=>{
 assert.ok(release({after:{},env:{NOTICES_NEW:"1"}}).calls.includes("access notices off"));
 assert.ok(!release({after:{}}).calls.includes("access notices off"));
});
test("a failure half-way goes back by itself, names what stays in the database, puts the earlier rights back and keeps the services the database needs",()=>{
 const r=release({env:{FAIL_AT:"postgres pharmacy_synthetic_test"}});
 assert.notEqual(r.code,0);
 for(const s of ["staff-signin","oidc-issuer","privacy-core"])assert.equal(r.image(s),"old",s);
 assert.ok(!r.calls.includes("up pharmacy-core")&&!r.calls.includes("up web"));
 for(const s of ["operations-core","portal-core","clinical-core"])assert.equal(r.image(s),"new",s);
 inOrder(r.calls,"migrate postgres pharmacy_synthetic_test","rights restore","up oidc-issuer","operations grants");
 assert.ok(!r.calls.includes("payment rules off"),"the new clinical service writes the payment checks itself");
 assert.match(r.out,/no script undoes them/);assert.match(r.out,/clinical_synthetic_test migration\/V1231__bed\.sql/);assert.match(r.out,/controlled medicine cannot be handed over/);
});
test("a service that refuses the tokens of the new issuer takes the issuer back; the new clinical service, which accepts both, stays",()=>{
 const r=release({env:{TOKEN_REFUSED:"new"}});
 assert.notEqual(r.code,0);assert.match(r.out,/refuses the sign-in tokens/);
 assert.equal(r.image("oidc-issuer"),"old");assert.equal(r.image("clinical-core"),"new");assert.ok(!r.calls.includes("migrate postgres pharmacy_synthetic_test"));
});
test("going back never leaves the new issuer with the earlier clinical service",()=>{
 const back=(keep,env={})=>release({after:{keep},env});
 let r=back("");inOrder(r.calls,"up oidc-issuer","up clinical-core");
 r=back("oidc-issuer");assert.match(r.out,/REFUSED: KEEP_SERVICE=oidc-issuer without/);assert.equal(r.image("oidc-issuer"),"old");
 r=back("",{UP_FAILS:"oidc-issuer",RULES_NEW:"1"});assert.ok(!r.calls.includes("payment rules off"),"the new clinical service stays, so its payment rules stay on");
 assert.match(r.out,/REFUSED: clinical-core stays/);assert.equal(r.image("clinical-core"),"new");assert.notEqual(r.code,0);
});
test("before the new clinical service runs well: the payment rules go off for the earlier one",()=>{
 const r=release({env:{FAIL_AT:"postgres clinical_synthetic_test"}});
 assert.notEqual(r.code,0);assert.equal(r.image("clinical-core"),"old");
 inOrder(r.calls,"migrate postgres clinical_synthetic_test","rights restore","payment rules off");
});
test("going back: earlier rights return, what was added since stays",()=>{
 const dir=mkdtempSync(join(tmpdir(),"rights-")),put=(p,s)=>{mkdirSync(join(dir,p,".."),{recursive:true});writeFileSync(join(dir,p),s);};
 const sh=(...a)=>spawnSync(bash,["-s",...a],{encoding:"utf8",input:readFileSync(join(root,"deploy/release/rights-before.sh"),"utf8").replaceAll("\r",""),env:{...process.env,MEDICURIA_SECRETS_DIR:posix(dir)}});
 try{
  put("issuer/personas.txt","# head\njobit|IT|1|hr=a\n");put("clinical-core/roster.txt","grant.1.actor=1\ngrant.1.capabilities=a\n");put("seed/ops_grants.txt","1|a\n");
  assert.equal(sh("save","s1").status,0);
  put("issuer/personas.txt","# head\njobit|IT|1|hr=a,new\njobnew|New|2|hr=b\n");put("clinical-core/roster.txt","grant.1.actor=1\ngrant.1.capabilities=a,new\ngrant.2.actor=2\n");put("seed/ops_grants.txt","1|a,new\n9|service\n");
  assert.notEqual(sh("restore","other").status,0);assert.match(readFileSync(join(dir,"issuer/personas.txt"),"utf8"),/a,new/);
  assert.equal(sh("restore","s1").status,0);
  assert.equal(readFileSync(join(dir,"issuer/personas.txt"),"utf8"),"# head\njobit|IT|1|hr=a\njobnew|New|2|hr=b\n");
  assert.equal(readFileSync(join(dir,"clinical-core/roster.txt"),"utf8"),"grant.1.actor=1\ngrant.1.capabilities=a\ngrant.2.actor=2\n");
  assert.equal(readFileSync(join(dir,"seed/ops_grants.txt"),"utf8"),"1|a\n9|service\n");
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test("a sign-in page that stops answering after a group goes back too",()=>{
 const r=release({env:{PAGE_DOWN:"up operations-core",MEDICURIA_BACKUP_HOST_DIR:""}});
 assert.equal(r.place,"/backups","the way back, too, names the folder of the nightly backup");
 assert.notEqual(r.code,0);assert.match(r.out,/sign-in page .* answered 502/);
 assert.ok(!r.calls.includes("migrate postgres clinical_synthetic_test"));assert.equal(r.calls.filter(c=>c==="up operations-core").length,2);
});
test("no script of the release removes a volume of the hospital or takes the stack down, and live refuses the failover files",()=>{
 for(const f of ["release/deploy.sh","release/rollback.sh","release/image-source.sh","release/shielded.sh","live/deploy-release.sh","live/rollback-release.sh","live/build-images.sh"]){
  const code=readFileSync(join(root,"deploy",f),"utf8").split("\n").filter(l=>!l.trim().startsWith("#")).join("\n");
  // The one exception: the volumes of a rehearsal, whose name is checked twice.
  const guarded=code.replace(/\[\[ "\$PROJECT" =~ \^medicuria-rehearsal-[^\n]+\|\| return 0([\s\S]*?)case "\$v" in "\$PROJECT"_\*\) docker volume rm "\$v"/,"$1");
  assert.doesNotMatch(guarded,/\bdown\s+(-v|--volumes)|compose down|volume\s+rm|system\s+prune/,f);
 }
 const r=release({args:["--dry-run"],env:{MEDICURIA_SYNTHETIC_EXTRA_COMPOSE:"compose.ha.yaml"}});
 assert.notEqual(r.code,0);assert.match(r.out,/never used on live/);
});
// Hospital mode (deploy/synthetic/hospital-guard.sh; the switch itself is in hospital_mode_deploy.test.mjs).
const HOSPITAL={MEDICURIA_PROFILE:"hospital",KEYS_MODE:"hospital",MEDICURIA_HOSPITAL_AUTHORIZATION_REF:"HPP/DG/2026/0417",MEDICURIA_HOSPITAL_AUTHORIZATION_DATE:"2026-12-20",MEDICURIA_HOSPITAL_AUTHORIZATION_JOB:"Director",
 MEDICURIA_SYNTHETIC_ISSUER:"https://hospital.medicuria.com/oidc",MEDICURIA_SYNTHETIC_DEMO_TITLES:"",...Object.fromEntries(["M07","M08","M09","M10","M11","M12","M13","M14","M15","M17","M18","M19","M20","M36"].flatMap(m=>[[`MEDICURIA_${m}_ENABLED`,"true"],[`MEDICURIA_${m}_AUTHORIZATION_REF`,"HPP/DG/2026/0417"]]))};
test("hospital mode: a test switch, other keys, or a table without forced row security stops a release before anything",()=>{
 for(const [more,why] of [[{MEDICURIA_DEMO_LOGIN:"1"},/MEDICURIA_DEMO_LOGIN belongs to a test installation/],[{KEYS_MODE:"test"},/keys of this installation do not/],[{RLS:"1"},/without forced row-level security/]]){
  const r=release({args:["--dry-run"],env:{...HOSPITAL,...more}});assert.notEqual(r.code,0,r.out);assert.match(r.out,why);assert.deepEqual(r.backups,[]);assert.ok(!r.calls.some(c=>/^(migrate|up|backup)/.test(c)));
 }
 const r=release({args:["--dry-run"],env:{KEYS_MODE:"hospital"}});assert.notEqual(r.code,0);assert.match(r.out,/do not say MEDICURIA_PROFILE=hospital/);
});
test("hospital mode: no unencrypted backup is written",()=>{
 const r=release({env:{...HOSPITAL,MEDICURIA_BACKUP_PASSPHRASE_FILE:""}});assert.notEqual(r.code,0);assert.match(r.out,/no unencrypted backup/);assert.ok(!r.calls.some(c=>/^(migrate|up) /.test(c)));
});
test("hospital mode: a release goes through, and a release of test mode is never put back",()=>{
 const pass=join(mkdtempSync(join(tmpdir(),"release-pass-")),"pass");writeFileSync(pass,"a made-up passphrase of a test\n",{mode:0o600});
 try{const r=release({env:{...HOSPITAL,MEDICURIA_BACKUP_PASSPHRASE_FILE:posix(pass)}});assert.equal(r.code,0,r.out);assert.ok(r.calls.includes("service list"));}finally{rmSync(join(pass,".."),{recursive:true,force:true});}
 const back=release({after:{},env:HOSPITAL});assert.equal(back.code,2,back.out);assert.match(back.out,/ran in test mode/);assert.ok(!back.calls.some(c=>c.startsWith("up ")));
});
